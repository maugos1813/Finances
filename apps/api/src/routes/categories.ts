import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { CATEGORIES, DEFICIT_CATEGORY, TITHE_CATEGORY } from "../lib/months.js";

export const categoriesRouter = Router();

/**
 * Categorías del usuario, en orden. La primera vez se crean las predeterminadas
 * junto con las que ya aparecían en sus gastos, fijos o presupuestos.
 */
export async function userCategories(userId: string) {
  const find = () => prisma.category.findMany({ where: { userId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const rows = await find();
  if (rows.length) return rows;
  const [e, r, b] = await Promise.all([
    prisma.expense.findMany({ where: { userId }, distinct: ["category"], select: { category: true } }),
    prisma.recurring.findMany({ where: { userId }, distinct: ["category"], select: { category: true } }),
    prisma.budget.findMany({ where: { userId }, distinct: ["category"], select: { category: true } }),
  ]);
  const used = [...e, ...r, ...b].map((x) => x.category);
  const names = [...new Set([...CATEGORIES, ...used])].filter((n) => n !== DEFICIT_CATEGORY);
  await prisma.category.createMany({ data: names.map((name, position) => ({ userId, name, position })), skipDuplicates: true });
  return find();
}

const nameField = z
  .string()
  .trim()
  .min(1, "Escribe un nombre")
  .max(40, "Máximo 40 caracteres")
  .refine((n) => n.toLowerCase() !== DEFICIT_CATEGORY.toLowerCase(), "Ese nombre lo usa la app para el cierre de mes");

async function assertFreeName(userId: string, name: string, exceptId?: string) {
  const clash = await prisma.category.findFirst({
    where: { userId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
  if (clash) throw new HttpError(409, `Ya tienes la categoría «${clash.name}»`);
}

async function findOwn(userId: string, id: string) {
  const cat = await prisma.category.findFirst({ where: { id, userId } });
  if (!cat) throw new HttpError(404, "Categoría no encontrada");
  return cat;
}

/** Lista con cuántos gastos y gastos fijos usan cada categoría (para avisar antes de borrar). */
categoriesRouter.get("/", async (req, res) => {
  const userId = req.userId;
  const [rows, expenses, recurring] = await Promise.all([
    userCategories(userId),
    prisma.expense.groupBy({ by: ["category"], where: { userId }, _count: true }),
    prisma.recurring.groupBy({ by: ["category"], where: { userId }, _count: true }),
  ]);
  const exp = new Map(expenses.map((x) => [x.category, x._count]));
  const rec = new Map(recurring.map((x) => [x.category, x._count]));
  res.json({
    items: rows.map((c) => ({
      id: c.id,
      name: c.name,
      expenses: exp.get(c.name) ?? 0,
      recurring: rec.get(c.name) ?? 0,
      locked: c.name === TITHE_CATEGORY,
    })),
  });
});

categoriesRouter.post("/", async (req, res) => {
  const { name } = parse(z.object({ name: nameField }), req.body);
  const rows = await userCategories(req.userId);
  await assertFreeName(req.userId, name);
  const position = Math.max(-1, ...rows.map((c) => c.position)) + 1;
  const item = await prisma.category.create({ data: { userId: req.userId, name, position } });
  res.status(201).json({ item });
});

/** Renombrar actualiza también los gastos, gastos fijos y presupuestos que la usan. */
categoriesRouter.patch("/:id", async (req, res) => {
  const { name } = parse(z.object({ name: nameField }), req.body);
  const userId = req.userId;
  const cat = await findOwn(userId, String(req.params.id));
  if (cat.name === TITHE_CATEGORY) throw new HttpError(400, "La categoría Diezmo no se puede renombrar: la app la usa para el diezmo");
  if (cat.name === name) return void res.json({ item: cat });
  await assertFreeName(userId, name, cat.id);
  const [item] = await prisma.$transaction([
    prisma.category.update({ where: { id: cat.id }, data: { name } }),
    prisma.expense.updateMany({ where: { userId, category: cat.name }, data: { category: name } }),
    prisma.recurring.updateMany({ where: { userId, category: cat.name }, data: { category: name } }),
    prisma.budget.updateMany({ where: { userId, category: cat.name }, data: { category: name } }),
  ]);
  res.json({ item });
});

/**
 * Borrar. Si tiene gastos o gastos fijos hay que indicar a qué categoría pasarlos (?moveTo=id);
 * su presupuesto se suma al de esa categoría.
 */
categoriesRouter.delete("/:id", async (req, res) => {
  const userId = req.userId;
  const cat = await findOwn(userId, String(req.params.id));
  if (cat.name === TITHE_CATEGORY) throw new HttpError(400, "La categoría Diezmo no se puede eliminar: la app la usa para el diezmo");

  const moveToId = typeof req.query.moveTo === "string" && req.query.moveTo ? req.query.moveTo : null;
  const target = moveToId ? await findOwn(userId, moveToId) : null;
  if (target?.id === cat.id) throw new HttpError(400, "Elige otra categoría para mover los gastos");

  if (!target) {
    const [expenses, recurring] = await Promise.all([
      prisma.expense.count({ where: { userId, category: cat.name } }),
      prisma.recurring.count({ where: { userId, category: cat.name } }),
    ]);
    if (expenses || recurring) throw new HttpError(409, "Elige a qué categoría pasar sus gastos antes de eliminarla");
    await prisma.$transaction([
      prisma.budget.deleteMany({ where: { userId, category: cat.name } }),
      prisma.category.delete({ where: { id: cat.id } }),
    ]);
    return void res.status(204).end();
  }

  await prisma.$transaction(async (tx) => {
    await tx.expense.updateMany({ where: { userId, category: cat.name }, data: { category: target.name } });
    await tx.recurring.updateMany({ where: { userId, category: cat.name }, data: { category: target.name } });
    const budgets = await tx.budget.findMany({ where: { userId, category: cat.name } });
    for (const b of budgets) {
      await tx.budget.upsert({
        where: { userId_month_category: { userId, month: b.month, category: target.name } },
        create: { userId, month: b.month, category: target.name, amount: b.amount },
        update: { amount: { increment: b.amount } },
      });
    }
    await tx.budget.deleteMany({ where: { userId, category: cat.name } });
    await tx.shoppingGroup.updateMany({ where: { userId, categoryId: cat.id }, data: { categoryId: target.id } });
    await tx.category.delete({ where: { id: cat.id } });
  });
  res.status(204).end();
});
