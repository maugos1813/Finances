import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { parse } from "../lib/http.js";
import { userCategories } from "./categories.js";
import { ensureBudgets, ensureRecurring, monthTotals, parseMonth, spentByCategory } from "../lib/months.js";

export const budgetsRouter = Router();

/**
 * Presupuesto del mes por categoría, con lo gastado.
 * "Por asignar" = (ingresos − diezmo) − total presupuestado: la meta es que quede en 0
 * (cada peso con un destino).
 */
budgetsRouter.get("/", async (req, res) => {
  const month = parseMonth(req.query.month);
  await Promise.all([ensureBudgets(req.userId, month), ensureRecurring(req.userId, month)]);
  const [budgets, totals, own, spent] = await Promise.all([
    prisma.budget.findMany({ where: { userId: req.userId, month } }),
    monthTotals(req.userId, month),
    userCategories(req.userId),
    spentByCategory(req.userId, month),
  ]);
  const budgetBy = new Map(budgets.map((b) => [b.category, b.amount]));
  const categories = [...new Set([...own.map((c) => c.name), ...budgetBy.keys(), ...spent.paid.keys(), ...spent.pending.keys()])];

  // spent = lo pagado; pending = gastos fijos agendados sin pagar (no cuentan como gastado)
  const items = categories.map((category) => ({
    category,
    budget: budgetBy.get(category) ?? 0,
    spent: spent.paid.get(category) ?? 0,
    pending: spent.pending.get(category) ?? 0,
  }));
  const budgetTotal = items.reduce((s, i) => s + i.budget, 0);
  const afterTithe = totals.income - totals.tithe.total;
  const saved = totals.saved;

  res.json({
    month,
    items,
    budgetTotal,
    afterTithe,
    saved,
    toAssign: afterTithe - saved - budgetTotal,
    // Gasto en categorías sin presupuesto (no está cubierto por ningún sobre)
    unbudgetedSpent: items.filter((i) => i.budget === 0).reduce((s, i) => s + i.spent, 0),
  });
});

/** Fijar el presupuesto de una categoría (0 = sin presupuesto). */
budgetsRouter.put("/", async (req, res) => {
  const data = parse(
    z.object({
      month: z.string(),
      category: z.string().trim().min(1).max(40),
      amount: z.number().int().min(0).max(2_000_000_000),
    }),
    req.body,
  );
  const month = parseMonth(data.month);
  await ensureBudgets(req.userId, month);
  const budget = await prisma.budget.upsert({
    where: { userId_month_category: { userId: req.userId, month, category: data.category } },
    create: { userId: req.userId, month, category: data.category, amount: data.amount },
    update: { amount: data.amount },
  });
  res.json({ budget });
});

/** Copiar el presupuesto del mes anterior (reemplaza el actual). */
budgetsRouter.post("/copy-previous", async (req, res) => {
  const { month } = parse(z.object({ month: z.string() }), req.body);
  const m = parseMonth(month);
  const last = await prisma.budget.findFirst({ where: { userId: req.userId, month: { lt: m } }, orderBy: { month: "desc" }, select: { month: true } });
  if (!last) return res.json({ copied: 0 });
  const rows = await prisma.budget.findMany({ where: { userId: req.userId, month: last.month } });
  await prisma.$transaction([
    prisma.budget.deleteMany({ where: { userId: req.userId, month: m } }),
    prisma.budget.createMany({ data: rows.map((b) => ({ userId: req.userId, month: m, category: b.category, amount: b.amount })) }),
  ]);
  res.json({ copied: rows.length });
});
