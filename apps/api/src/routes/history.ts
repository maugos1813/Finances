import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { TITHE_CATEGORY, monthDate, monthTotals } from "../lib/months.js";

const pad = (n: number) => String(n).padStart(2, "0");

function parseYear(v: unknown) {
  const y = z.coerce.number().int().min(2000).max(2100).safeParse(v);
  if (!y.success) throw new HttpError(400, "Año inválido");
  return y.data;
}

const yearRange = (y: number) => ({ gte: monthDate(`${y}-01`), lt: monthDate(`${y + 1}-01`) });

export const historyRouter = Router();

/** Resumen de un año: totales por mes y todos los diezmos (respaldo con comprobantes). */
historyRouter.get("/", async (req, res) => {
  const year = parseYear(req.query.year);
  const userId = req.userId;
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const [totals, closes, legacy, diezmos] = await Promise.all([
    Promise.all(months.map((m) => monthTotals(userId, m))),
    prisma.monthClose.findMany({ where: { userId, month: { startsWith: `${year}-` } } }),
    prisma.tithe.findMany({
      where: { userId, income: { date: yearRange(year) } },
      include: { income: { select: { date: true, source: true } } },
      orderBy: [{ income: { date: "asc" } }, { createdAt: "asc" }],
    }),
    prisma.expense.findMany({ where: { userId, category: TITHE_CATEGORY, date: yearRange(year) }, orderBy: { date: "asc" } }),
  ]);
  // Diezmos del año: los registrados como gasto "Diezmo" y los que se separaban solos antes
  const tithes = [
    ...legacy.map((t) => ({
      id: t.id, type: "tithe" as const, amount: t.amount, kind: t.kind, paid: t.paid, paidAt: t.paidAt,
      hasReceipt: Boolean(t.receiptKey), date: t.income.date, source: t.income.source,
    })),
    ...diezmos.map((e) => ({
      id: e.id, type: "expense" as const, amount: e.amount, kind: "GASTO" as const, paid: e.paid, paidAt: e.paidAt,
      hasReceipt: Boolean(e.receiptKey), date: e.date, source: e.note || "Diezmo",
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  const closeBy = new Map(closes.map((c) => [c.month, c.action]));
  const rows = months
    .map((m, i) => ({ month: m, ...totals[i], closed: closeBy.get(m) ?? null }))
    .filter((r) => r.incomeCount || r.expenseCount || r.saved);
  const sum = (k: "income" | "spent" | "saved" | "available") => rows.reduce((s, r) => s + r[k], 0);

  res.json({
    year,
    months: rows.map(({ byCategory: _b, ...r }) => r),
    totals: {
      income: sum("income"),
      spent: sum("spent"),
      saved: sum("saved"),
      available: sum("available"),
      tithe: {
        total: tithes.reduce((s, t) => s + t.amount, 0),
        paid: tithes.filter((t) => t.paid).reduce((s, t) => s + t.amount, 0),
        pending: tithes.filter((t) => !t.paid && t.amount > 0).reduce((s, t) => s + t.amount, 0),
      },
    },
    // Gastos del año por categoría
    byCategory: Object.entries(
      totals.flatMap((t) => t.byCategory).reduce<Record<string, number>>((acc, c) => ((acc[c.category] = (acc[c.category] ?? 0) + c.amount), acc), {}),
    )
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    tithes,
  });
});

export const exportRouter = Router();

/**
 * Exporta un año a CSV listo para Excel (separador ";" y decimales con coma,
 * como lo espera Excel en español; con BOM para que respete las tildes).
 */
exportRouter.get("/", async (req, res) => {
  const year = parseYear(req.query.year);
  const userId = req.userId;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const digits = new Intl.NumberFormat("es", { style: "currency", currency: user.currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const money = (minor: number) => (minor / 10 ** digits).toFixed(digits).replace(".", ",");
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const cell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

  const [incomes, expenses, savings] = await Promise.all([
    prisma.income.findMany({ where: { userId, date: yearRange(year) }, include: { tithes: true }, orderBy: { date: "asc" } }),
    prisma.expense.findMany({ where: { userId, date: yearRange(year) }, orderBy: { date: "asc" } }),
    prisma.savingsEntry.findMany({ where: { userId, month: { startsWith: `${year}-` } }, include: { goal: true }, orderBy: { createdAt: "asc" } }),
  ]);

  type Row = [string, string, string, string, string, string, string];
  const rows: Row[] = [];
  for (const i of incomes) {
    rows.push([day(i.date), "Ingreso", i.source, i.note ?? "", money(i.amount), "", ""]);
    for (const t of i.tithes) {
      rows.push([day(i.date), t.kind === "AJUSTE" ? "Diezmo (ajuste)" : "Diezmo", i.source, "", money(-t.amount), t.paid ? "Sí" : "No", t.receiptKey ? "Sí" : "No"]);
    }
  }
  for (const e of expenses) {
    const fixed = e.recurringId !== null || e.category === TITHE_CATEGORY;
    rows.push([day(e.date), e.category === TITHE_CATEGORY ? "Diezmo" : "Gasto", e.category, e.note ?? "", money(-e.amount), fixed ? (e.paid ? "Sí" : "No") : "", e.receiptKey ? "Sí" : fixed ? "No" : ""]);
  }
  for (const s of savings) rows.push([`${s.month}-01`, s.amount > 0 ? "Ahorro" : "Retiro de ahorro", s.goal?.name ?? "Ahorro libre", s.note, money(-s.amount), "", ""]);
  rows.sort((a, b) => a[0].localeCompare(b[0]));

  const header = ["Fecha", "Tipo", "Categoría / origen", "Nota", `Monto (${user.currency})`, "Pagado", "Comprobante"];
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="finanzas-${year}.csv"`);
  res.send(csv);
});
