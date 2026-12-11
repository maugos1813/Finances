import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { amountField, dateField, monthRange } from "../lib/dates.js";

export const expensesRouter = Router();

const body = z.object({
  amount: amountField,
  category: z.string().trim().min(1, "Elige una categoría").max(40),
  note: z.string().trim().max(300).nullable().optional(),
  date: dateField,
});

expensesRouter.get("/", async (req, res) => {
  const expenses = await prisma.expense.findMany({
    where: { userId: req.userId, date: monthRange(req.query.month) },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  res.json({ expenses });
});

expensesRouter.post("/", async (req, res) => {
  const data = parse(body, req.body);
  const expense = await prisma.expense.create({ data: { ...data, userId: req.userId } });
  res.status(201).json({ expense });
});

expensesRouter.patch("/:id", async (req, res) => {
  const data = parse(body.partial(), req.body);
  const { count } = await prisma.expense.updateMany({ where: { id: String(req.params.id), userId: req.userId }, data });
  if (!count) throw new HttpError(404, "Gasto no encontrado");
  res.json({ expense: await prisma.expense.findUnique({ where: { id: String(req.params.id) } }) });
});

expensesRouter.delete("/:id", async (req, res) => {
  const { count } = await prisma.expense.deleteMany({ where: { id: String(req.params.id), userId: req.userId } });
  if (!count) throw new HttpError(404, "Gasto no encontrado");
  res.status(204).end();
});
