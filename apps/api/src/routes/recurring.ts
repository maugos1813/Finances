import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { amountField } from "../lib/dates.js";
import { shiftMonth, today } from "../lib/months.js";

export const recurringRouter = Router();

const body = z.object({
  amount: amountField,
  category: z.string().trim().min(1).max(40),
  note: z.string().trim().min(1, "Ponle un nombre (p. ej. Arriendo)").max(80),
  dayOfMonth: z.number().int().min(1).max(28, "Usa un día entre 1 y 28 (así existe en todos los meses)"),
  active: z.boolean().optional(),
});

recurringRouter.get("/", async (req, res) => {
  const items = await prisma.recurring.findMany({ where: { userId: req.userId }, orderBy: [{ active: "desc" }, { dayOfMonth: "asc" }] });
  res.json({ items });
});

recurringRouter.post("/", async (req, res) => {
  const data = parse(body.extend({ includeThisMonth: z.boolean().default(true) }), req.body);
  const { includeThisMonth, ...rest } = data;
  const t = today();
  const item = await prisma.recurring.create({
    data: { ...rest, userId: req.userId, startMonth: includeThisMonth ? t.month : shiftMonth(t.month, 1) },
  });
  res.status(201).json({ item });
});

/** Editar solo afecta los meses que aún no se registran; los gastos ya creados no cambian. */
recurringRouter.patch("/:id", async (req, res) => {
  const data = parse(body.partial(), req.body);
  const { count } = await prisma.recurring.updateMany({ where: { id: String(req.params.id), userId: req.userId }, data });
  if (!count) throw new HttpError(404, "Gasto fijo no encontrado");
  res.json({ item: await prisma.recurring.findUnique({ where: { id: String(req.params.id) } }) });
});

/** Borrar no elimina los gastos que ya se registraron. */
recurringRouter.delete("/:id", async (req, res) => {
  const { count } = await prisma.recurring.deleteMany({ where: { id: String(req.params.id), userId: req.userId } });
  if (!count) throw new HttpError(404, "Gasto fijo no encontrado");
  res.status(204).end();
});
