import { Router } from "express";
import { prisma } from "../db.js";
import { ensureRecurring, monthTotals, parseMonth } from "../lib/months.js";

export const summaryRouter = Router();

summaryRouter.get("/", async (req, res) => {
  const month = parseMonth(req.query.month);
  await ensureRecurring(req.userId, month);
  const [totals, close, budget, savings] = await Promise.all([
    monthTotals(req.userId, month),
    prisma.monthClose.findUnique({ where: { userId_month: { userId: req.userId, month } } }),
    prisma.budget.aggregate({ where: { userId: req.userId, month }, _sum: { amount: true } }),
    prisma.savingsEntry.aggregate({ where: { userId: req.userId }, _sum: { amount: true } }),
  ]);
  res.json({
    ...totals,
    budgetTotal: budget._sum.amount ?? 0,
    savingsTotal: savings._sum.amount ?? 0,
    closed: close ? { action: close.action, available: close.available, closedAt: close.closedAt } : null,
  });
});
