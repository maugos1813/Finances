import { prisma } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "./http.js";

/** Categoría de gasto con la que se registra el diezmo. */
export const TITHE_CATEGORY = "Diezmo";
/** Categoría que crea el cierre de mes cuando el saldo queda negativo. */
export const DEFICIT_CATEGORY = "Déficit";
/** Categorías predeterminadas de un usuario nuevo (luego las administra él). */
export const CATEGORIES = [TITHE_CATEGORY, "Comida", "Transporte", "Hogar", "Servicios", "Salud", "Educación", "Ocio", "Compras", "Ofrendas", "Otros"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Hoy en la zona horaria de la app: { month: "2026-12", day: 11, iso: "2026-12-11" } */
export function today() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: env.APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date()); // "2026-12-11"
  return { iso: parts, month: parts.slice(0, 7), day: Number(parts.slice(8, 10)) };
}

export function parseMonth(m: unknown): string {
  if (typeof m !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new HttpError(400, "Mes inválido (formato AAAA-MM)");
  return m;
}

export function shiftMonth(m: string, delta: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export const monthOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
export const monthDate = (m: string, day = 1) => new Date(`${m}-${pad(day)}T00:00:00.000Z`);
export const rangeOf = (m: string) => ({ gte: monthDate(m), lt: monthDate(shiftMonth(m, 1)) });

export function monthName(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("es", { month: "long", year: "numeric", timeZone: "UTC" });
}

export async function isClosed(userId: string, month: string) {
  return Boolean(await prisma.monthClose.findUnique({ where: { userId_month: { userId, month } }, select: { id: true } }));
}

/** Los meses cerrados no aceptan cambios en ingresos ni gastos (sí marcar diezmos y subir comprobantes). */
export async function assertOpen(userId: string, ...dates: (Date | undefined)[]) {
  for (const d of dates) {
    if (!d) continue;
    const m = monthOf(d);
    if (await isClosed(userId, m)) throw new HttpError(409, `${capitalize(monthName(m))} está cerrado. Reábrelo desde Inicio para hacer cambios.`);
  }
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Registra los gastos fijos que ya vencieron en ese mes (solo hasta hoy, nunca a futuro).
 * Cada gasto fijo se genera una sola vez por mes, aunque después borres el gasto creado.
 */
export async function ensureRecurring(userId: string, month: string) {
  const t = today();
  if (month > t.month) return;
  if (await isClosed(userId, month)) return;
  const items = await prisma.recurring.findMany({
    where: { userId, active: true, startMonth: { lte: month }, runs: { none: { month } } },
  });
  for (const r of items) {
    if (month === t.month && t.day < r.dayOfMonth) continue;
    try {
      await prisma.$transaction([
        prisma.recurringRun.create({ data: { recurringId: r.id, month } }),
        prisma.expense.create({
          data: { userId, amount: r.amount, category: r.category, note: r.note, date: monthDate(month, r.dayOfMonth), recurringId: r.id, paid: false },
        }),
      ]);
    } catch {
      // Otro request lo generó al mismo tiempo: no pasa nada.
    }
  }
}

/** Si el mes no tiene presupuesto, copia el último mes que sí tenga. */
export async function ensureBudgets(userId: string, month: string) {
  const count = await prisma.budget.count({ where: { userId, month } });
  if (count) return;
  const last = await prisma.budget.findFirst({ where: { userId, month: { lt: month } }, orderBy: { month: "desc" }, select: { month: true } });
  if (!last) return;
  const rows = await prisma.budget.findMany({ where: { userId, month: last.month } });
  await prisma.budget.createMany({
    data: rows.map((b) => ({ userId, month, category: b.category, amount: b.amount })),
    skipDuplicates: true,
  });
}

/**
 * Gastado por categoría para los presupuestos: solo lo pagado (gastos registrados y productos marcados).
 * Los gastos fijos aún sin pagar van aparte como "pendiente": están agendados, no gastados.
 */
export async function spentByCategory(userId: string, month: string) {
  const rows = await prisma.expense.groupBy({ by: ["category", "paid"], where: { userId, date: rangeOf(month) }, _sum: { amount: true } });
  const paid = new Map<string, number>();
  const pending = new Map<string, number>();
  for (const r of rows) {
    const map = r.paid ? paid : pending;
    map.set(r.category, (map.get(r.category) ?? 0) + (r._sum.amount ?? 0));
  }
  return { paid, pending };
}

/** Totales del mes. Disponible = ingresos − diezmo separado (antiguo) − gastos − ahorrado en el mes. */
export async function monthTotals(userId: string, month: string) {
  const range = rangeOf(month);
  const [incomes, tithes, expenses, byCategory, savings, diezmos] = await Promise.all([
    prisma.income.aggregate({ where: { userId, date: range }, _sum: { amount: true }, _count: true }),
    prisma.tithe.findMany({ where: { userId, income: { date: range } }, select: { amount: true, paid: true } }),
    prisma.expense.aggregate({ where: { userId, date: range }, _sum: { amount: true }, _count: true }),
    prisma.expense.groupBy({ by: ["category"], where: { userId, date: range }, _sum: { amount: true }, orderBy: { _sum: { amount: "desc" } } }),
    prisma.savingsEntry.aggregate({ where: { userId, month }, _sum: { amount: true } }),
    prisma.expense.findMany({ where: { userId, date: range, category: TITHE_CATEGORY }, select: { amount: true, paid: true } }),
  ]);
  const saved = savings._sum.amount ?? 0;
  const income = incomes._sum.amount ?? 0;
  const spent = expenses._sum.amount ?? 0;
  const titheTotal = tithes.reduce((s, t) => s + t.amount, 0);
  return {
    income,
    incomeCount: incomes._count,
    spent,
    expenseCount: expenses._count,
    tithe: {
      total: titheTotal,
      paid: tithes.filter((t) => t.paid).reduce((s, t) => s + t.amount, 0),
      pending: tithes.filter((t) => !t.paid && t.amount > 0).reduce((s, t) => s + t.amount, 0),
    },
    /// Todo el diezmo del mes: el registrado como gasto ("Diezmo") más el separado solo antes del cambio
    diezmo: {
      total: titheTotal + diezmos.reduce((s, d) => s + d.amount, 0),
      paid: tithes.filter((t) => t.paid).reduce((s, t) => s + t.amount, 0) + diezmos.filter((d) => d.paid).reduce((s, d) => s + d.amount, 0),
      pending:
        tithes.filter((t) => !t.paid && t.amount > 0).reduce((s, t) => s + t.amount, 0) +
        diezmos.filter((d) => !d.paid).reduce((s, d) => s + d.amount, 0),
    },
    /// Aportes menos retiros de ahorro hechos durante este mes
    saved,
    available: income - titheTotal - spent - saved,
    byCategory: byCategory.map((c) => ({ category: c.category, amount: c._sum.amount ?? 0 })),
  };
}
