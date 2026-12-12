import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { userCategories } from "./categories.js";
import { parseMonth, today } from "../lib/months.js";

/**
 * Lista de compras por categoría (p. ej. Comida): grupos con monto semanal y productos con casilla.
 * Marcar un producto no crea gastos; el ticket se registra aparte como gasto de la categoría.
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

/** GET /shopping?category=Comida&month=2026-12 · "bought" = semanas del mes en que se marcó (con su precio). */
shoppingRouter.get("/", async (req, res) => {
  const cat = await categoryByName(req.userId, req.query.category);
  const month = parseMonth(typeof req.query.month === "string" ? req.query.month : today().month);
  const groups = await prisma.shoppingGroup.findMany({
    where: { userId: req.userId, categoryId: cat.id },
    orderBy: order,
    include: { items: { orderBy: order, include: { checks: { where: { week: { startsWith: `${month}-` } } } } } },
  });
  res.json({
    groups: groups.map((g) => ({
      id: g.id, name: g.name, weekly: g.weekly,
      items: g.items.map((i) => ({ id: i.id, name: i.name, price: i.price, bought: i.checks.map((c) => ({ week: c.week, price: c.price })) })),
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
  // Corregir el precio también corrige lo ya marcado este mes
  if (data.price !== undefined)
    await prisma.shoppingCheck.updateMany({ where: { itemId: item.id, week: { startsWith: `${today().month}-` } }, data: { price: data.price } });
  res.json({ item: updated });
});

shoppingRouter.delete("/items/:id", async (req, res) => {
  const item = await ownItem(req.userId, String(req.params.id));
  await prisma.shoppingItem.delete({ where: { id: item.id } });
  res.status(204).end();
});

/** Marcar / desmarcar un producto como comprado en una semana (week = YYYY-MM-DD, inicio de la semana en el mes). */
shoppingRouter.put("/items/:id/check", async (req, res) => {
  const { week, checked } = parse(z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Semana no válida"), checked: z.boolean() }), req.body);
  const item = await ownItem(req.userId, String(req.params.id));
  if (checked)
    await prisma.shoppingCheck.upsert({
      where: { itemId_week: { itemId: item.id, week } },
      create: { itemId: item.id, week, price: item.price },
      update: { price: item.price },
    });
  else await prisma.shoppingCheck.deleteMany({ where: { itemId: item.id, week } });
  res.json({ ok: true });
});
