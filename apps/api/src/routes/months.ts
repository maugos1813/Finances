import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { capitalize, ensureRecurring, isClosed, monthDate, monthName, monthTotals, parseMonth, shiftMonth, spentByCategory, today, DEFICIT_CATEGORY, TITHE_CATEGORY } from "../lib/months.js";

export const monthsRouter = Router();

/**
 * Cerrar un mes: congela sus ingresos y gastos y decide qué hacer con lo que sobró.
 *  - CARRY: pasa el saldo al mes siguiente (como ingreso sin diezmo, o como gasto si fue déficit)
 *  - SAVE:  lo envía a ahorro
 *  - NONE:  solo cierra
 */
monthsRouter.post("/:month/close", async (req, res) => {
  const month = parseMonth(req.params.month);
  const { action } = parse(z.object({ action: z.enum(["CARRY", "SAVE", "NONE"]) }), req.body);
  if (month > today().month) throw new HttpError(400, "No puedes cerrar un mes que aún no empieza");
  if (await isClosed(req.userId, month)) throw new HttpError(409, "Este mes ya está cerrado");
  const next = shiftMonth(month, 1);
  if (action === "CARRY" && (await isClosed(req.userId, next)))
    throw new HttpError(409, `No se puede pasar el saldo: ${monthName(next)} ya está cerrado`);

  await ensureRecurring(req.userId, month);
  const { available } = await monthTotals(req.userId, month);
  if (action === "SAVE" && available <= 0) throw new HttpError(400, "No hay saldo positivo para enviar a ahorro");
  const label = capitalize(monthName(month));

  const close = await prisma.$transaction(async (tx) => {
    const c = await tx.monthClose.create({ data: { userId: req.userId, month, available, action } });
    if (action === "CARRY" && available > 0) {
      await tx.income.create({
        data: { userId: req.userId, amount: available, source: `Saldo de ${label}`, date: monthDate(next), titheRate: 0, closeId: c.id,
          note: "Traspaso automático (el diezmo ya se separó el mes anterior)" },
      });
    }
    if (action === "CARRY" && available < 0) {
      await tx.expense.create({
        data: { userId: req.userId, amount: -available, category: DEFICIT_CATEGORY, date: monthDate(next), closeId: c.id, note: `Déficit de ${label}` },
      });
    }
    if (action === "SAVE") {
      await tx.savingsEntry.create({ data: { userId: req.userId, amount: available, note: `Sobrante de ${label}`, closeId: c.id } });
    }
    return c;
  });
  res.status(201).json({ close });
});

/** Reabrir: deshace el traspaso o el ahorro de ese cierre. */
monthsRouter.delete("/:month/close", async (req, res) => {
  const month = parseMonth(req.params.month);
  const close = await prisma.monthClose.findUnique({ where: { userId_month: { userId: req.userId, month } } });
  if (!close) throw new HttpError(404, "Este mes no está cerrado");
  const next = shiftMonth(month, 1);
  if (close.action === "CARRY" && (await isClosed(req.userId, next)))
    throw new HttpError(409, `Primero reabre ${monthName(next)}, que recibió el saldo de este mes`);
  if (close.action === "SAVE") {
    const free = await prisma.savingsEntry.aggregate({ where: { userId: req.userId, goalId: null }, _sum: { amount: true } });
    if ((free._sum.amount ?? 0) < close.available)
      throw new HttpError(409, "El ahorro de este cierre ya se movió a una meta. Devuélvelo al ahorro libre para poder reabrir.");
  }
  await prisma.monthClose.delete({ where: { id: close.id } }); // borra en cascada el traspaso/ahorro
  res.status(204).end();
});

/**
 * Repaso del mes al cerrarlo: lo que diste, lo que ahorraste, los presupuestos cumplidos
 * y la racha de meses seguidos cerrados sin déficit.
 */
monthsRouter.get("/:month/recap", async (req, res) => {
  const month = parseMonth(req.params.month);
  const [totals, close, budgets, spent, closes] = await Promise.all([
    monthTotals(req.userId, month),
    prisma.monthClose.findUnique({ where: { userId_month: { userId: req.userId, month } } }),
    prisma.budget.findMany({ where: { userId: req.userId, month, amount: { gt: 0 } } }),
    spentByCategory(req.userId, month),
    prisma.monthClose.findMany({ where: { userId: req.userId, month: { lte: month } }, orderBy: { month: "desc" }, select: { month: true, available: true } }),
  ]);
  const offerings = [...spent.paid].filter(([c]) => /ofrenda|donativ|donaci/i.test(c)).reduce((s, [, v]) => s + v, 0);
  const saved = totals.saved + (close?.action === "SAVE" ? close.available : 0);
  const tracked = budgets.filter((b) => b.category !== TITHE_CATEGORY && b.category !== DEFICIT_CATEGORY);
  const results = tracked.map((b) => ({ category: b.category, budget: b.amount, spent: spent.paid.get(b.category) ?? 0 }));
  const kept = results.filter((r) => r.spent <= r.budget);
  // Donde más margen dejaste (en proporción), si gastaste algo ahí
  const best = kept
    .filter((r) => r.spent > 0)
    .map((r) => ({ category: r.category, left: Math.round(((r.budget - r.spent) / r.budget) * 100) }))
    .sort((a, b) => b.left - a.left)[0];

  let streak = 0;
  let expected = month;
  for (const c of closes) {
    if (c.month !== expected || c.available < 0) break;
    streak++;
    expected = shiftMonth(expected, -1);
  }
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const c of [...closes].reverse()) {
    run = c.available >= 0 && previous && shiftMonth(previous, 1) === c.month ? run + 1 : c.available >= 0 ? 1 : 0;
    longest = Math.max(longest, run);
    previous = c.month;
  }

  res.json({
    month,
    closed: Boolean(close),
    income: totals.income,
    available: close?.available ?? totals.available,
    gave: { tithe: totals.diezmo.total, offerings },
    saved,
    budgets: { kept: kept.length, total: results.length },
    best: best && best.left >= 5 ? best : null,
    streak,
    longest,
  });
});
