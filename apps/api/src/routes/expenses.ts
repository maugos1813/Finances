import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { amountField, dateField, monthRange } from "../lib/dates.js";
import { assertOpen, ensureRecurring, parseMonth } from "../lib/months.js";

export const expensesRouter = Router();

async function findExpense(userId: string, id: string) {
  const e = await prisma.expense.findFirst({ where: { id, userId } });
  if (!e) throw new HttpError(404, "Gasto no encontrado");
  if (e.closeId) throw new HttpError(409, "Este déficit viene del cierre del mes anterior. Reabre ese mes para cambiarlo.");
  return e;
}

const body = z.object({
  amount: amountField,
  category: z.string().trim().min(1, "Elige una categoría").max(40),
  note: z.string().trim().max(300).nullable().optional(),
  date: dateField,
});

expensesRouter.get("/", async (req, res) => {
  await ensureRecurring(req.userId, parseMonth(req.query.month));
  const expenses = await prisma.expense.findMany({
    where: { userId: req.userId, date: monthRange(req.query.month) },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  res.json({ expenses });
});

expensesRouter.post("/", async (req, res) => {
  const data = parse(body, req.body);
  await assertOpen(req.userId, data.date);
  const expense = await prisma.expense.create({ data: { ...data, userId: req.userId } });
  res.status(201).json({ expense });
});

expensesRouter.patch("/:id", async (req, res) => {
  const data = parse(body.partial(), req.body);
  const current = await findExpense(req.userId, String(req.params.id));
  await assertOpen(req.userId, current.date, data.date);
  await prisma.expense.update({ where: { id: current.id }, data });
  res.json({ expense: await prisma.expense.findUnique({ where: { id: String(req.params.id) } }) });
});

expensesRouter.delete("/:id", async (req, res) => {
  const current = await findExpense(req.userId, String(req.params.id));
  await assertOpen(req.userId, current.date);
  await prisma.expense.delete({ where: { id: current.id } });
  res.status(204).end();
});
