import { Router } from "express";
import { prisma } from "../db.js";
import { TITHE_CATEGORY, capitalize, ensureBudgets, ensureRecurring, monthName, monthOf, monthTotals, parseMonth, shiftMonth, spentByCategory, today } from "../lib/months.js";

export const alertsRouter = Router();

type Alert = {
  id: string;
  level: "danger" | "warning" | "info";
  title: string;
  text: string;
  amount?: number;
  link?: string;
  action?: { type: "close"; month: string };
};

const DAY = 24 * 3600 * 1000;

/** Avisos útiles y pocos, calculados al momento (sin notificaciones push por ahora). */
alertsRouter.get("/", async (req, res) => {
  const month = parseMonth(req.query.month);
  const t = today();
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
            id: `close-${m}`, level: "info", title: `Cierra ${monthName(m)}`,
            text: "Revisa el resumen y decide qué hacer con lo que sobró.", action: { type: "close", month: m },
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
    alerts.push({ id: "tithe", level: "warning", title: "Diezmo pendiente", text: `${pending.length} diezmo(s) por pagar; el más antiguo hace ${days} días.`, link: "/ingresos", amount: total });
  }

  // 2b) Gastos fijos (como el diezmo) que ya vencieron hace 3+ días y siguen sin pagar
  const unpaid = await prisma.expense.findMany({
    where: { userId, paid: false, date: { lt: new Date(Date.now() - 3 * DAY) } },
    orderBy: { date: "asc" },
  });
  if (unpaid.length) {
    const total = unpaid.reduce((s, e) => s + e.amount, 0);
    const onlyTithe = unpaid.every((e) => e.category === TITHE_CATEGORY);
    alerts.push({
      id: "unpaid", level: "warning",
      title: onlyTithe ? "Diezmo sin pagar" : "Gastos fijos sin pagar",
      text: unpaid.length === 1 ? `${unpaid[0].note || unpaid[0].category} venció hace ${Math.floor((Date.now() - unpaid[0].date.getTime()) / DAY)} días.` : `${unpaid.length} gastos fijos por pagar.`,
      link: "/gastos", amount: total,
    });
  }

  const totals = await monthTotals(userId, month);

  // 3) Sin ingresos en el mes actual
  if (month === t.month && totals.incomeCount === 0) {
    alerts.push({ id: "income", level: "info", title: `Registra tu estipendio de ${monthName(month).split(" ")[0]}`, text: "Así ves cuánto tienes disponible este mes.", link: "/ingresos" });
  }

  // 4) Gastaste más de lo disponible
  if (totals.available < 0) {
    alerts.push({ id: "overspent", level: "danger", title: "Gastaste más de lo disponible", text: "Revisa tus gastos de este mes.", link: "/gastos", amount: -totals.available });
  }

  // 5) Presupuesto por categoría al 80% o excedido
  const budgets = await prisma.budget.findMany({ where: { userId, month, amount: { gt: 0 } } });
  const { paid } = await spentByCategory(userId, month); // solo lo pagado: lo agendado no es gasto todavía
  for (const b of budgets) {
    const spent = paid.get(b.category) ?? 0;
    const pct = spent / b.amount;
    if (pct > 1) alerts.push({ id: `budget-${b.category}`, level: "danger", title: `${b.category}: presupuesto excedido`, text: `Llevas ${Math.round(pct * 100)}% de lo presupuestado.`, link: "/presupuesto" });
    else if (pct >= 0.8) alerts.push({ id: `budget-${b.category}`, level: "warning", title: `${b.category}: ${Math.round(pct * 100)}% usado`, text: "Te queda poco en esta categoría.", link: "/presupuesto" });
  }

  // 6) Gastos fijos que se registran en los próximos 3 días
  if (month === t.month) {
    const upcoming = await prisma.recurring.findMany({
      where: { userId, active: true, startMonth: { lte: month }, dayOfMonth: { gt: t.day, lte: t.day + 3 }, runs: { none: { month } } },
      orderBy: { dayOfMonth: "asc" },
    });
    for (const r of upcoming) {
      const inDays = r.dayOfMonth - t.day;
      alerts.push({ id: `rec-${r.id}`, level: "info", title: `${r.note} ${inDays === 1 ? "mañana" : `en ${inDays} días`}`, text: "Gasto fijo programado.", link: "/presupuesto", amount: r.amount });
    }
  }

  const order = { danger: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => order[a.level] - order[b.level]);
  res.json({ alerts: alerts.map((a) => ({ ...a, title: capitalize(a.title) })) });
});
