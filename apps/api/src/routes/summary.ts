import { Router } from "express";
import { prisma } from "../db.js";
import { monthRange } from "../lib/dates.js";

export const summaryRouter = Router();

/** Resumen del mes: Disponible = ingresos − diezmo separado − gastos. */
summaryRouter.get("/", async (req, res) => {
  const range = monthRange(req.query.month);
  const [incomes, tithes, expenses, byCategory] = await Promise.all([
    prisma.income.aggregate({ where: { userId: req.userId, date: range }, _sum: { amount: true }, _count: true }),
    prisma.tithe.findMany({ where: { userId: req.userId, income: { date: range } }, select: { amount: true, paid: true } }),
    prisma.expense.aggregate({ where: { userId: req.userId, date: range }, _sum: { amount: true }, _count: true }),
    prisma.expense.groupBy({ by: ["category"], where: { userId: req.userId, date: range }, _sum: { amount: true },
      orderBy: { _sum: { amount: "desc" } } }),
  ]);

  const income = incomes._sum.amount ?? 0;
  const spent = expenses._sum.amount ?? 0;
  const titheTotal = tithes.reduce((s, t) => s + t.amount, 0);
  const tithePaid = tithes.filter((t) => t.paid).reduce((s, t) => s + t.amount, 0);
  const tithePending = tithes.filter((t) => !t.paid && t.amount > 0).reduce((s, t) => s + t.amount, 0);

  res.json({
    income,
    incomeCount: incomes._count,
    tithe: { total: titheTotal, paid: tithePaid, pending: tithePending },
    spent,
    expenseCount: expenses._count,
    available: income - titheTotal - spent,
    byCategory: byCategory.map((c) => ({ category: c.category, amount: c._sum.amount ?? 0 })),
  });
});
