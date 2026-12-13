import { Link } from "react-router";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { dailyBudget, remainingDays } from "../lib/dailyBudget";
import { currentMonth, isoDay, todayISO } from "../lib/dates";
import type { Budgets, Expense, Recurring, SummaryV2 } from "../lib/types";
import { accruedBudgets, defaultWeekIndex, monthWeeks } from "../lib/weeks";
import { Icon, Money, Progress, useAsync } from "./ui";

type Lists = { lists: { category: string; weeks: Record<string, number> }[] };

const daysInMonth = (month: string) => remainingDays(month, 1);

/** Datos que comparten los bloques de Inicio (se cargan una vez por mes). */
export function useHomeData(month: string) {
  return useAsync(
    () =>
      Promise.all([
        api.get<Budgets>("/budgets", { params: { month } }),
        api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }),
        api.get<{ items: Recurring[] }>("/recurring"),
        // Si la lista de compras falla, Inicio se muestra igual sin ese bloque
        api.get<Lists>("/shopping/overview", { params: { month } }).catch(() => ({ data: { lists: [] } as Lists })),
      ]).then(([b, e, r, s]) => ({ budgets: b.data, expenses: e.data.expenses, recurring: r.data.items, lists: s.data.lists })),
    [month],
  );
}
export type HomeData = NonNullable<ReturnType<typeof useHomeData>["data"]>;

/** 1) Cuánto puedes gastar hoy sin pasarte de lo disponible del mes. */
export function TodayAllowance({ summary, data }: { summary: SummaryV2; data: HomeData }) {
  const { month } = useApp();
  if (month !== currentMonth() || summary.income === 0) return null;
  const today = todayISO();
  const spentToday = data.expenses.filter((e) => isoDay(e.date) === today && e.paid).reduce((s, e) => s + e.amount, 0);
  const left = remainingDays(month, Number(today.slice(8, 10)));
  const d = dailyBudget(summary.available + summary.spent, summary.spent, spentToday, left);
  return (
    <p className="mt-2 text-sm text-zinc-500">
      {d.excess > 0 ? (
        <span className="text-amber-600">Hoy te pasaste <Money value={d.excess} /> de tu ritmo diario</span>
      ) : (
        <>Hoy puedes gastar <Money value={d.today} className="font-semibold text-zinc-900 dark:text-white" /></>
      )}
      {d.tomorrow !== null && <span className="text-zinc-400"> · mañana <Money value={d.tomorrow} /></span>}
    </p>
  );
}

/** 2) Gráfico del mes: gasto acumulado frente al ritmo ideal del presupuesto. */
export function MonthChart({ data }: { data: HomeData }) {
  const { month } = useApp();
  const plan = data.budgets.budgetTotal;
  const n = daysInMonth(month);
  const isCurrent = month === currentMonth();
  const upTo = isCurrent ? Number(todayISO().slice(8, 10)) : month < currentMonth() ? n : 0;
  if (plan <= 0 || upTo === 0) return null;

  const perDay = Array<number>(n).fill(0);
  for (const e of data.expenses) if (e.paid) perDay[Number(isoDay(e.date).slice(8, 10)) - 1] += e.amount;
  const cumulative: number[] = [];
  perDay.reduce((s, x, i) => ((cumulative[i] = s + x), s + x), 0);
  const spent = cumulative[upTo - 1];
  const ideal = Math.round((plan * upTo) / n);
  const max = Math.max(plan, spent) * 1.05;

  const W = 320, H = 120;
  const x = (day: number) => (day / n) * W;
  const y = (v: number) => H - (v / max) * H;
  const path = cumulative.slice(0, upTo).map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const over = spent > ideal;
  const color = over ? "#f59e0b" : "#10b981";

  return (
    <Link to="/gastos" className="card block p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Ritmo del mes</p>
        <p className={`text-xs ${over ? "text-amber-600" : "text-emerald-600"}`}>
          {over ? <>Vas <Money value={spent - ideal} /> adelantado</> : <>Vas <Money value={ideal - spent} /> por debajo</>}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 4}`} className="mt-3 h-28 w-full overflow-visible" preserveAspectRatio="none" aria-hidden>
        <line x1={0} y1={y(0)} x2={W} y2={y(plan)} className="stroke-zinc-300 dark:stroke-zinc-700" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <line x1={0} y1={y(plan)} x2={W} y2={y(plan)} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={`${path} L${x(upTo)},${H} L${x(1)},${H} Z`} fill={color} opacity={0.12} />
        <path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-xs text-zinc-500">
        <span>Llevas <Money value={spent} className="font-medium text-zinc-900 dark:text-white" /></span>
        <span>Lo ideal a hoy <Money value={ideal} /></span>
        <span>Plan <Money value={plan} /></span>
      </div>
    </Link>
  );
}

/** 3) Las categorías más cerca de su límite. */
export function TopCategories({ data }: { data: HomeData }) {
  const top = data.budgets.items
    .filter((i) => i.budget > 0)
    .sort((a, b) => b.spent / b.budget - a.spent / a.budget)
    .slice(0, 3);
  if (!top.length) return null;
  return (
    <Link to="/presupuesto" className="card block p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Más cerca del límite</p>
        <Icon name="right" className="size-4 text-zinc-400" />
      </div>
      <ul className="mt-3 space-y-3">
        {top.map((i) => (
          <li key={i.category}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span>{i.category}</span>
              <span className={`text-xs ${i.spent > i.budget ? "text-red-600" : "text-zinc-500"}`}>
                {i.spent > i.budget ? <>Excedido <Money value={i.spent - i.budget} /></> : <>Quedan <Money value={i.budget - i.spent} /></>}
              </span>
            </div>
            <Progress value={i.spent} max={i.budget} />
          </li>
        ))}
      </ul>
    </Link>
  );
}

/** 4) Compra de esta semana para cada categoría con lista. */
export function WeeklyShopping({ data }: { data: HomeData }) {
  const { month } = useApp();
  if (month !== currentMonth()) return null;
  const weeks = monthWeeks(month);
  const index = defaultWeekIndex(month, weeks);
  const rows = data.lists
    .map((l) => {
      const monthly = data.budgets.items.find((i) => i.category === l.category)?.budget ?? 0;
      const accrued = accruedBudgets(monthly, weeks);
      const before = weeks.slice(0, index).reduce((s, w) => s + (l.weeks[w.key] ?? 0), 0);
      const bought = l.weeks[weeks[index].key] ?? 0;
      return { category: l.category, monthly, bought, left: accrued[index] - before - bought };
    })
    .filter((r) => r.monthly > 0);
  if (!rows.length) return null;
  const w = weeks[index];
  return (
    <>
      {rows.map((r) => (
        <Link key={r.category} to="/presupuesto" state={{ category: r.category, tab: "list" }} className="card flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-sm font-medium">Compra de la semana {index + 1}</p>
            <p className="text-xs text-zinc-500">
              {r.category} · {w.from}–{w.to} · comprado <Money value={r.bought} />
            </p>
          </div>
          <div className="text-right">
            <Money value={Math.abs(r.left)} className={`block font-semibold ${r.left < 0 ? "text-red-600" : "text-emerald-600"}`} />
            <span className="text-xs text-zinc-500">{r.left < 0 ? "te pasaste" : "quedan"}</span>
          </div>
        </Link>
      ))}
    </>
  );
}

/** 5) Gastos fijos de los próximos 7 días y los que siguen sin pagar. */
export function Upcoming({ data }: { data: HomeData }) {
  const { month } = useApp();
  if (month !== currentMonth()) return null;
  const day = Number(todayISO().slice(8, 10));
  const n = daysInMonth(month);
  const unpaid = data.expenses
    .filter((e) => !e.paid)
    .map((e) => ({ id: e.id, name: e.note || e.category, amount: e.amount, when: "Por pagar", late: true }));
  const next = data.recurring
    .filter((r) => r.active && r.startMonth <= month && r.dayOfMonth > day && r.dayOfMonth <= Math.min(n, day + 7))
    .map((r) => {
      const inDays = r.dayOfMonth - day;
      return { id: r.id, name: r.note || r.category, amount: r.amount, when: inDays === 1 ? "Mañana" : `En ${inDays} días · día ${r.dayOfMonth}`, late: false };
    });
  const rows = [...unpaid, ...next];
  if (!rows.length) return null;
  return (
    <Link to="/gastos" className="card block p-4">
      <p className="text-sm font-medium">Próximos gastos fijos</p>
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows.slice(0, 5).map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div>
              <p>{r.name}</p>
              <p className={`text-xs ${r.late ? "text-amber-600" : "text-zinc-500"}`}>{r.when}</p>
            </div>
            <Money value={r.amount} className="font-medium" />
          </li>
        ))}
      </ul>
    </Link>
  );
}
