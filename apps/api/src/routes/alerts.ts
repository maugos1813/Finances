import { Router } from "express";
import { prisma } from "../db.js";
import {
  DEFICIT_CATEGORY, TITHE_CATEGORY, capitalize, ensureBudgets, ensureRecurring, monthDate, monthName, monthOf, monthTotals, parseMonth, rangeOf, shiftMonth, today,
} from "../lib/months.js";

export const alertsRouter = Router();

/**
 * kind "action": algo que tienes que hacer o vigilar (cuenta en la campanita).
 * kind "info": para saber; no cuenta.
 * En text, {clave} se reemplaza en la app por money[clave] con formato de moneda.
 */
type Alert = {
  id: string;
  kind: "action" | "info";
  level: "danger" | "warning" | "info";
  title: string;
  text: string;
  amount?: number;
  money?: Record<string, number>;
  cta?: string;
  link?: string;
  /** Estado para la pantalla de destino (p. ej. abrir una categoría en Presupuesto) */
  state?: { category: string };
  action?: { type: "close"; month: string };
};

const DAY = 24 * 3600 * 1000;
const monthWord = (m: string) => monthName(m).split(" ")[0];
const daysInMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
};

/**
 * Avisos que no se ven en otras pantallas o que piden hacer algo.
 * No repite el % usado de cada categoría (eso ya está en Presupuesto) y no avisa de categorías
 * que llegan justo al 100% porque ya pagaste sus gastos fijos.
 */
alertsRouter.get("/", async (req, res) => {
  const month = parseMonth(req.query.month);
  const t = today();
  const isCurrent = month === t.month;
  const userId = req.userId;
  await Promise.all([ensureRecurring(userId, month), ensureBudgets(userId, month)]);
  const alerts: Alert[] = [];

  // 1) Mes anterior sin cerrar (el más antiguo con movimientos)
  const closes = await prisma.monthClose.findMany({ where: { userId }, select: { month: true } });
  const closed = new Set(closes.map((c) => c.month));
  const [firstIncome, firstExpense] = await Promise.all([
    prisma.income.findFirst({ where: { userId }, orderBy: { date: "asc" }, select: { date: true } }),
    prisma.expense.findFirst({ where: { userId }, orderBy: { date: "asc" }, select: { date: true } }),
  ]);
  const firstDates = [firstIncome?.date, firstExpense?.date].filter(Boolean) as Date[];
  if (firstDates.length) {
    let m = monthOf(new Date(Math.min(...firstDates.map((d) => d.getTime()))));
    while (m < t.month) {
      if (!closed.has(m)) {
        const totals = await monthTotals(userId, m);
        if (totals.incomeCount || totals.expenseCount) {
          alerts.push({
            id: `close-${m}`, kind: "action", level: "info", title: `Cierra ${monthName(m)}`,
            text: "Revisa el resumen y decide qué hacer con lo que sobró.", cta: "Cerrar", action: { type: "close", month: m },
          });
          break;
        }
      }
      m = shiftMonth(m, 1);
    }
  }

  // 2) Diezmos pendientes hace más de 7 días (de cualquier mes)
  const pending = await prisma.tithe.findMany({
    where: { userId, paid: false, amount: { gt: 0 }, income: { date: { lt: new Date(Date.now() - 7 * DAY) } } },
    include: { income: { select: { date: true } } },
    orderBy: { income: { date: "asc" } },
  });
  if (pending.length) {
    const total = pending.reduce((s, p) => s + p.amount, 0);
    const days = Math.floor((Date.now() - pending[0].income.date.getTime()) / DAY);
    alerts.push({
      id: "tithe", kind: "action", level: "warning", title: "Diezmo pendiente",
      text: `${pending.length} diezmo(s) por pagar; el más antiguo hace ${days} días.`, link: "/ingresos", amount: total, cta: "Pagar",
    });
  }

  // 3) Gastos fijos (como el diezmo) que ya vencieron hace 3+ días y siguen sin pagar
  const unpaid = await prisma.expense.findMany({
    where: { userId, paid: false, date: { lt: new Date(Date.now() - 3 * DAY) } },
    orderBy: { date: "asc" },
  });
  if (unpaid.length) {
    const total = unpaid.reduce((s, e) => s + e.amount, 0);
    const onlyTithe = unpaid.every((e) => e.category === TITHE_CATEGORY);
    alerts.push({
      id: "unpaid", kind: "action", level: "warning",
      title: onlyTithe ? "Diezmo sin pagar" : "Gastos fijos sin pagar",
      text: unpaid.length === 1 ? `${unpaid[0].note || unpaid[0].category} venció hace ${Math.floor((Date.now() - unpaid[0].date.getTime()) / DAY)} días.` : `${unpaid.length} gastos fijos por pagar.`,
      link: "/gastos", amount: total, cta: "Pagar",
    });
  }

  const totals = await monthTotals(userId, month);

  // 4) Sin ingresos en el mes actual
  if (isCurrent && totals.incomeCount === 0) {
    alerts.push({
      id: "income", kind: "action", level: "info", title: `Registra tu estipendio de ${monthWord(month)}`,
      text: "Así ves cuánto tienes disponible este mes.", link: "/ingresos", cta: "Registrar",
    });
  }

  // 5) Gastaste más de lo disponible
  if (totals.available < 0) {
    alerts.push({
      id: "overspent", kind: "action", level: "danger", title: "Gastaste más de lo disponible",
      text: "Revisa tus gastos de este mes.", link: "/gastos", amount: -totals.available, cta: "Revisar",
    });
  }

  // 6) Dinero sin destino: "Por asignar" de Presupuesto
  const [budgets, expenses] = await Promise.all([
    prisma.budget.findMany({ where: { userId, month, amount: { gt: 0 } } }),
    prisma.expense.findMany({ where: { userId, date: rangeOf(month) }, select: { category: true, amount: true, paid: true, recurringId: true, closeId: true } }),
  ]);
  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);
  const toAssign = totals.income - totals.tithe.total - totals.saved - budgetTotal;
  if (totals.incomeCount > 0 && toAssign < 0) {
    alerts.push({
      id: "assign-over", kind: "action", level: "danger", title: "Asignaste más de lo que tienes",
      text: "Tus presupuestos suman más que tus ingresos. Baja alguno.", link: "/presupuesto", amount: -toAssign, cta: "Ajustar",
    });
  } else if (isCurrent && totals.incomeCount > 0 && toAssign > 0 && t.day >= 7) {
    alerts.push({
      id: "assign", kind: "action", level: "info", title: "Tienes dinero sin asignar",
      text: "Dale un destino: súmalo a una categoría o mándalo a ahorro.", link: "/presupuesto", amount: toAssign, cta: "Asignar",
    });
  }

  // 7) Por categoría: excedida (con solución) o con un ritmo que no llega a fin de mes
  const days = daysInMonth(month);
  for (const b of budgets) {
    if (b.category === TITHE_CATEGORY || b.category === DEFICIT_CATEGORY) continue;
    const mine = expenses.filter((e) => e.category === b.category);
    const paid = mine.filter((e) => e.paid).reduce((s, e) => s + e.amount, 0);
    const state = { category: b.category };

    if (paid > b.amount) {
      const over = paid - b.amount;
      alerts.push({
        id: `over-${b.category}`, kind: "action", level: "danger", title: `${b.category}: te pasaste`,
        text: toAssign >= over ? "Tienes {toAssign} sin asignar: súbele el presupuesto." : "Quita de otra categoría o frena el gasto aquí.",
        money: { toAssign }, amount: over, link: "/presupuesto", state, cta: "Ajustar",
      });
      continue;
    }
    if (!isCurrent) continue;

    // Ritmo: solo la parte flexible (lo fijo es fijo, no se "gasta más rápido")
    const fixed = mine.filter((e) => e.recurringId || e.closeId).reduce((s, e) => s + e.amount, 0);
    const flexBudget = b.amount - fixed;
    const flexSpent = mine.filter((e) => e.paid && !e.recurringId && !e.closeId).reduce((s, e) => s + e.amount, 0);
    if (flexBudget <= 0 || flexSpent <= 0) continue;
    // Los primeros días una sola compra grande distorsiona el ritmo
    if (t.day < 5 && flexSpent < flexBudget / 2) continue;
    const left = flexBudget - flexSpent;
    const daysLeft = days - t.day + 1; // hoy incluido
    if (left <= 0) {
      // Llegar justo al 100% es una categoría completada, no un problema. Solo avisa si aún queda
      // un gasto fijo por pagar que la va a pasar.
      const unpaidFixed = mine.filter((e) => !e.paid).reduce((s, e) => s + e.amount, 0);
      const willOver = paid + unpaidFixed - b.amount;
      if (unpaidFixed > 0 && willOver > 0) {
        alerts.push({
          id: `pace-${b.category}`, kind: "action", level: "warning", title: `${b.category}: te vas a pasar`,
          text: "Con el gasto fijo que falta pagar quedarás por encima del presupuesto.", amount: willOver, link: "/presupuesto", state, cta: "Ajustar",
        });
      }
      continue;
    }
    const runout = Math.floor(flexBudget / (flexSpent / t.day));
    if (runout <= days - 3) {
      alerts.push({
        id: `pace-${b.category}`, kind: "action", level: "warning",
        title: `${b.category}: a este ritmo se acaba el ${runout} de ${monthWord(month)}`,
        text: "Para llegar a fin de mes, gasta como máximo {perDay} al día.",
        money: { perDay: Math.floor(left / daysLeft) }, amount: left, link: "/presupuesto", state, cta: "Ver",
      });
    }
  }

  // 8) Gastos fijos que se registran en los próximos 3 días
  if (isCurrent) {
    const upcoming = await prisma.recurring.findMany({
      where: { userId, active: true, startMonth: { lte: month }, dayOfMonth: { gt: t.day, lte: t.day + 3 }, runs: { none: { month } } },
      orderBy: { dayOfMonth: "asc" },
    });
    for (const r of upcoming) {
      const inDays = r.dayOfMonth - t.day;
      alerts.push({ id: `rec-${r.id}`, kind: "info", level: "info", title: `${r.note} ${inDays === 1 ? "mañana" : `en ${inDays} días`}`, text: `Gasto fijo de ${r.category}.`, link: "/presupuesto", amount: r.amount });
    }
  }

  // 9) Metas de ahorro: cuándo llegas al ritmo de los últimos 3 meses
  if (isCurrent) {
    const since = monthDate(shiftMonth(t.month, -2));
    const goals = await prisma.savingsGoal.findMany({ where: { userId }, include: { entries: { select: { amount: true, createdAt: true } } } });
    for (const g of goals) {
      const balance = g.entries.reduce((s, e) => s + e.amount, 0);
      const left = g.target - balance;
      if (left <= 0) continue;
      const recent = g.entries.filter((e) => e.createdAt >= since).reduce((s, e) => s + e.amount, 0);
      const monthsTracked = Math.min(3, Math.max(1, monthsBetween(monthOf(g.createdAt), t.month) + 1));
      const perMonth = Math.round(recent / monthsTracked);
      const base = { kind: "info" as const, link: "/ahorro", amount: left };

      if (g.deadline) {
        const end = monthOf(g.deadline);
        const monthsLeft = Math.max(1, monthsBetween(t.month, end) + 1);
        const need = Math.ceil(left / monthsLeft);
        if (perMonth < need) {
          alerts.push({
            ...base, id: `goal-${g.id}`, level: "warning", title: `${g.name}: a este ritmo no llegas a ${monthName(end)}`,
            text: "Necesitas apartar {need} al mes.", money: { need }, cta: "Ahorrar",
          });
          continue;
        }
      }
      if (perMonth > 0) {
        const eta = shiftMonth(t.month, Math.ceil(left / perMonth));
        alerts.push({ ...base, id: `goal-${g.id}`, level: "info", title: `${g.name}: llegas en ${monthName(eta)}`, text: "Ahorrando como ahora, unos {perMonth} al mes.", money: { perMonth } });
      } else {
        alerts.push({ ...base, id: `goal-${g.id}`, level: "info", title: `${g.name}: sin aportes recientes`, text: "No has apartado nada para esta meta en los últimos meses.", cta: "Ahorrar" });
      }
    }
  }

  const levels = { danger: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "action" ? -1 : 1) || levels[a.level] - levels[b.level]);
  res.json({ alerts: alerts.map((a) => ({ ...a, title: capitalize(a.title) })) });
});

function monthsBetween(from: string, to: string) {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
}
