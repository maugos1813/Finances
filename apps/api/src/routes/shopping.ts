import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { userCategories } from "./categories.js";
import { assertOpen, isClosed, monthDate, parseMonth, today } from "../lib/months.js";

/**
 * Lista de compras por categoría (p. ej. Comida): grupos con monto semanal y productos con casilla.
 * Marcar un producto como comprado registra el gasto en la categoría (con su precio); desmarcarlo lo borra.
 */
export const shoppingRouter = Router();

const nameField = z.string().trim().min(1, "Escribe un nombre").max(60, "Máximo 60 caracteres");
const weeklyField = z.number().int("El monto debe ser entero").min(0).max(2_000_000_000);

async function categoryByName(userId: string, name: unknown) {
  if (typeof name !== "string" || !name) throw new HttpError(400, "Falta la categoría");
  const cat = (await userCategories(userId)).find((c) => c.name === name);
  if (!cat) throw new HttpError(404, "Categoría no encontrada");
  return cat;
}

async function ownGroup(userId: string, id: string) {
  const group = await prisma.shoppingGroup.findFirst({ where: { id, userId } });
  if (!group) throw new HttpError(404, "Grupo no encontrado");
  return group;
}

async function ownItem(userId: string, id: string) {
  const item = await prisma.shoppingItem.findFirst({ where: { id, group: { userId } } });
  if (!item) throw new HttpError(404, "Producto no encontrado");
  return item;
}

const order = [{ position: "asc" as const }, { createdAt: "asc" as const }];

/** GET /shopping/overview?month=2026-12 · por categoría con lista: lo comprado en cada semana del mes (para Inicio). */
shoppingRouter.get("/overview", async (req, res) => {
  const month = parseMonth(typeof req.query.month === "string" ? req.query.month : today().month);
  const groups = await prisma.shoppingGroup.findMany({
    where: { userId: req.userId },
    select: {
      category: { select: { name: true } },
      items: { select: { checks: { where: { week: { startsWith: `${month}-` } }, select: { week: true, price: true, expense: { select: { amount: true } } } } } },
    },
  });
  const byCategory = new Map<string, Record<string, number>>();
  for (const g of groups) {
    const weeks = byCategory.get(g.category.name) ?? {};
    for (const i of g.items) for (const c of i.checks) weeks[c.week] = (weeks[c.week] ?? 0) + (c.expense?.amount ?? c.price);
    byCategory.set(g.category.name, weeks);
  }
  res.json({ lists: [...byCategory].map(([category, weeks]) => ({ category, weeks })) });
});

/** GET /shopping?category=Comida&month=2026-12 · "bought" = semanas del mes en que se marcó (con su precio). */
shoppingRouter.get("/", async (req, res) => {
  const cat = await categoryByName(req.userId, req.query.category);
  const month = parseMonth(typeof req.query.month === "string" ? req.query.month : today().month);
  const groups = await prisma.shoppingGroup.findMany({
    where: { userId: req.userId, categoryId: cat.id },
    orderBy: order,
    include: { items: { orderBy: order, include: { checks: { where: { week: { startsWith: `${month}-` } }, include: { expense: { select: { amount: true } } } } } } },
  });
  res.json({
    groups: groups.map((g) => ({
      id: g.id, name: g.name, weekly: g.weekly,
      items: g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, bought: i.checks.map((c) => ({ week: c.week, price: c.expense?.amount ?? c.price })) })),
    })),
  });
});

/** Crear uno o varios grupos (varios = plantilla). */
shoppingRouter.post("/groups", async (req, res) => {
  const { category, groups } = parse(
    z.object({ category: z.string(), groups: z.array(z.object({ name: nameField, weekly: weeklyField.default(0) })).min(1).max(30) }),
    req.body,
  );
  const cat = await categoryByName(req.userId, category);
  const last = await prisma.shoppingGroup.aggregate({ where: { userId: req.userId, categoryId: cat.id }, _max: { position: true } });
  const start = (last._max.position ?? -1) + 1;
  await prisma.shoppingGroup.createMany({
    data: groups.map((g, i) => ({ userId: req.userId, categoryId: cat.id, name: g.name, weekly: g.weekly, position: start + i })),
  });
  res.status(201).json({ ok: true });
});

shoppingRouter.patch("/groups/:id", async (req, res) => {
  const data = parse(z.object({ name: nameField.optional(), weekly: weeklyField.optional() }), req.body);
  const group = await ownGroup(req.userId, String(req.params.id));
  res.json({ group: await prisma.shoppingGroup.update({ where: { id: group.id }, data }) });
});

shoppingRouter.delete("/groups/:id", async (req, res) => {
  const group = await ownGroup(req.userId, String(req.params.id));
  await prisma.shoppingGroup.delete({ where: { id: group.id } });
  res.status(204).end();
});

shoppingRouter.post("/groups/:id/items", async (req, res) => {
  const { name, price } = parse(z.object({ name: nameField, price: weeklyField.default(0) }), req.body);
  const group = await ownGroup(req.userId, String(req.params.id));
  const last = await prisma.shoppingItem.aggregate({ where: { groupId: group.id }, _max: { position: true } });
  const item = await prisma.shoppingItem.create({ data: { groupId: group.id, name, price, position: (last._max.position ?? -1) + 1 } });
  res.status(201).json({ item });
});

shoppingRouter.patch("/items/:id", async (req, res) => {
  const data = parse(z.object({ name: nameField.optional(), price: weeklyField.optional() }), req.body);
  const item = await ownItem(req.userId, String(req.params.id));
  const updated = await prisma.shoppingItem.update({ where: { id: item.id }, data });
  // Corregir el precio o el nombre también corrige lo ya marcado este mes (y su gasto, si el mes está abierto)
  const month = today().month;
  if ((data.price || data.name) && !(await isClosed(req.userId, month))) {
    const checks = await prisma.shoppingCheck.findMany({ where: { itemId: item.id, week: { startsWith: `${month}-` } } });
    for (const c of checks) {
      if (data.price) await prisma.shoppingCheck.update({ where: { id: c.id }, data: { price: data.price } });
      if (c.expenseId) await prisma.expense.update({ where: { id: c.expenseId }, data: { ...(data.price ? { amount: data.price } : {}), ...(data.name ? { note: data.name } : {}) } });
    }
  }
  res.json({ item: updated });
});

shoppingRouter.delete("/items/:id", async (req, res) => {
  const item = await ownItem(req.userId, String(req.params.id));
  await prisma.shoppingItem.delete({ where: { id: item.id } });
  res.status(204).end();
});

/** Último día de la semana que empieza en `week`: el domingo siguiente o el fin de mes. */
function weekEnd(week: string) {
  const d = new Date(`${week}T00:00:00.000Z`);
  const month = d.getUTCMonth();
  while (d.getUTCDay() !== 0) {
    const next = new Date(d.getTime() + 86_400_000);
    if (next.getUTCMonth() !== month) break;
    d.setTime(next.getTime());
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Marcar / desmarcar un producto como comprado en una semana (week = YYYY-MM-DD, inicio de la semana en el mes).
 * Marcar registra el gasto en la categoría (hoy, o el último día de esa semana si ya pasó); desmarcar lo borra.
 */
shoppingRouter.put("/items/:id/check", async (req, res) => {
  const { week, checked } = parse(z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Semana no válida"), checked: z.boolean() }), req.body);
  const userId = req.userId;
  const item = await prisma.shoppingItem.findFirst({ where: { id: String(req.params.id), group: { userId } }, include: { group: { include: { category: true } } } });
  if (!item) throw new HttpError(404, "Producto no encontrado");
  const existing = await prisma.shoppingCheck.findUnique({ where: { itemId_week: { itemId: item.id, week } }, include: { expense: true } });

  if (!checked) {
    if (!existing) return void res.json({ ok: true });
    if (existing.expense) {
      await assertOpen(userId, existing.expense.date);
      await prisma.expense.delete({ where: { id: existing.expense.id } }); // borra también la marca
    } else await prisma.shoppingCheck.delete({ where: { id: existing.id } });
    return void res.json({ ok: true });
  }

  if (existing) return void res.json({ ok: true });
  if (item.price <= 0) throw new HttpError(400, `Ponle un precio a «${item.name}» (lápiz) para marcarlo: así se registra el gasto.`);
  const now = today().iso;
  if (now < week) throw new HttpError(400, "Esa semana aún no llega");
  const end = weekEnd(week);
  const date = monthDate(week.slice(0, 7), Number((now <= end ? now : end).slice(8, 10)));
  await assertOpen(userId, date);
  await prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({ data: { userId, amount: item.price, category: item.group.category.name, note: item.name, date } });
    await tx.shoppingCheck.create({ data: { itemId: item.id, week, price: item.price, expenseId: expense.id } });
  });
  res.json({ ok: true });
});
