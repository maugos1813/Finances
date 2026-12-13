import { Link, useParams } from "react-router";
import { api, errorMessage } from "../lib/api";
import { currentMonth, isoDay, monthLabel, shiftMonth, shortDate } from "../lib/dates";
import { remainingDays } from "../lib/dailyBudget";
import type { Budgets, Expense, SummaryV2 } from "../lib/types";
import { ErrorText, Icon, Money, Progress, useAsync } from "../components/ui";
import { MonthRecap } from "../components/MonthRecap";

/** Resumen del mes estilo "tu mes en una mirada": lo que entró, en qué se fue y cómo te fue frente al anterior. */
export function MonthSummary() {
  const { month = currentMonth() } = useParams();
  const prev = shiftMonth(month, -1);
  const { data, error } = useAsync(
    () =>
      Promise.all([
        api.get<SummaryV2>("/summary", { params: { month } }),
        api.get<SummaryV2>("/summary", { params: { month: prev } }),
        api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }),
        api.get<{ expenses: Expense[] }>("/expenses", { params: { month: prev } }),
        api.get<Budgets>("/budgets", { params: { month } }),
      ]).then(([s, ps, e, pe, b]) => ({ summary: s.data, prevSummary: ps.data, expenses: e.data.expenses.filter((x) => x.paid), prevExpenses: pe.data.expenses.filter((x) => x.paid), budgets: b.data })),
    [month],
  );
  const name = monthLabel(month).split(" ")[0];

  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between px-1 pt-2">
        <Link to={`/resumen/${prev}`} className="rounded-full p-2 text-zinc-500" aria-label="Mes anterior"><Icon name="left" /></Link>
        <div className="text-center">
          <p className="text-xs font-medium tracking-wide text-zinc-400 uppercase">Resumen</p>
          <h1 className="text-2xl font-semibold tracking-tight capitalize">{monthLabel(month)}</h1>
        </div>
        {month < currentMonth() ? (
          <Link to={`/resumen/${shiftMonth(month, 1)}`} className="rounded-full p-2 text-zinc-500" aria-label="Mes siguiente"><Icon name="right" /></Link>
        ) : (
          <span className="w-10" />
        )}
      </div>
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>
      {!data && !error && <p className="py-10 text-center text-sm text-zinc-500">Preparando tu resumen…</p>}
      {data?.summary.closed && <MonthRecap month={month} />}
      {data && <Body month={month} name={name} {...data} />}
    </div>
  );
}

function Body({ month, name, summary, prevSummary, expenses, prevExpenses, budgets }: { month: string; name: string; summary: SummaryV2; prevSummary: SummaryV2; expenses: Expense[]; prevExpenses: Expense[]; budgets: Budgets }) {
  const spent = expenses.reduce((s, e) => s + e.amount, 0);
  const prevSpent = prevExpenses.reduce((s, e) => s + e.amount, 0);
  if (!summary.income && !spent) return <p className="py-10 text-center text-sm text-zinc-500">Sin movimientos en {name}.</p>;

  const isCurrent = month === currentMonth();
  const days = isCurrent ? remainingDays(month, 1) - remainingDays(month, Number(new Date().getDate())) + 1 : remainingDays(month, 1);
  const byCategory = [...expenses.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const prevBy = prevExpenses.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount), new Map<string, number>());
  const biggest = [...expenses].sort((a, b) => b.amount - a.amount)[0];
  const byDay = [...expenses.reduce((m, e) => m.set(isoDay(e.date), (m.get(isoDay(e.date)) ?? 0) + e.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0];
  const withBudget = budgets.items.filter((i) => i.budget > 0);
  const kept = withBudget.filter((i) => i.spent <= i.budget);
  const change = prevSpent > 0 ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null;
  const leftover = summary.available;

  return (
    <>
      {/* Lo principal */}
      <section className="card overflow-hidden p-5 animate-fade-in">
        <p className="flex items-center gap-1.5 text-sm text-zinc-500"><Icon name="sparkle" className="size-4 text-amber-500" /> {isCurrent ? `Así va tu ${name}` : `Así te fue en ${name}`}</p>
        <p className="mt-3 text-sm text-zinc-500">{leftover >= 0 ? (isCurrent ? "Te queda" : "Te sobró") : "Te faltó"}</p>
        <Money value={Math.abs(leftover)} className={`block text-4xl font-semibold tracking-tight ${leftover < 0 ? "text-red-600" : "text-emerald-600"}`} />
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
          <div><p className="text-xs text-zinc-500">Entró</p><Money value={summary.income} className="font-medium" /></div>
          <div><p className="text-xs text-zinc-500">Gastaste</p><Money value={spent} className="font-medium" /></div>
          <div><p className="text-xs text-zinc-500">Ahorraste</p><Money value={summary.saved} className="font-medium text-emerald-600" /></div>
        </div>
      </section>

      {/* Frente al mes anterior */}
      {change !== null && (
        <section className="card p-4">
          <p className="text-sm font-medium">Frente a {monthLabel(shiftMonth(month, -1)).split(" ")[0]}</p>
          <p className={`mt-1 text-2xl font-semibold ${change > 0 ? "text-amber-600" : "text-emerald-600"}`}>
            {change > 0 ? "+" : ""}{change}% {change > 0 ? "más gasto" : change < 0 ? "menos gasto" : "igual"}
          </p>
          <p className="text-xs text-zinc-500">
            <Money value={spent} /> ahora · <Money value={prevSpent} /> antes{isCurrent ? " (mes en curso)" : ""}
          </p>
        </section>
      )}

      {/* En qué se fue */}
      {byCategory.length > 0 && (
        <section className="card p-4">
          <p className="text-sm font-medium">En qué se fue</p>
          <ul className="mt-3 space-y-3">
            {byCategory.slice(0, 5).map(([category, amount]) => {
              const before = prevBy.get(category) ?? 0;
              return (
                <li key={category}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span>{category} <span className="text-xs text-zinc-400">{Math.round((amount / spent) * 100)}%</span></span>
                    <span className="flex items-baseline gap-2">
                      {before > 0 && <span className={`text-[11px] ${amount > before ? "text-amber-600" : "text-emerald-600"}`}>{amount > before ? "▲" : "▼"} {Math.abs(Math.round(((amount - before) / before) * 100))}%</span>}
                      <Money value={amount} className="font-medium" />
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-full rounded-full bg-zinc-900 dark:bg-white" style={{ width: `${(amount / byCategory[0][1]) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Presupuestos */}
      {withBudget.length > 0 && (
        <section className="card p-4">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-medium">Presupuestos cumplidos</p>
            <p className={`text-sm font-semibold ${kept.length === withBudget.length ? "text-emerald-600" : "text-amber-600"}`}>{kept.length} de {withBudget.length}</p>
          </div>
          <ul className="mt-3 space-y-2.5">
            {withBudget.map((i) => (
              <li key={i.category}>
                <div className="mb-1 flex justify-between text-xs">
                  <span>{i.category}</span>
                  <span className={i.spent > i.budget ? "text-red-600" : "text-zinc-500"}><Money value={i.spent} /> de <Money value={i.budget} /></span>
                </div>
                <Progress value={i.spent} max={i.budget} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Datos curiosos */}
      <section className="grid grid-cols-2 gap-3">
        <div className="card p-4">
          <p className="text-xs text-zinc-500">Promedio diario</p>
          <Money value={Math.round(spent / Math.max(1, days))} className="mt-1 block text-lg font-semibold" />
          <p className="text-xs text-zinc-400">{expenses.length} gastos en {days} días</p>
        </div>
        {byDay && (
          <div className="card p-4">
            <p className="text-xs text-zinc-500">Día de más gasto</p>
            <Money value={byDay[1]} className="mt-1 block text-lg font-semibold" />
            <p className="text-xs text-zinc-400">{shortDate(byDay[0])}</p>
          </div>
        )}
        {biggest && (
          <div className="card col-span-2 p-4">
            <p className="text-xs text-zinc-500">Tu gasto más grande</p>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <p className="truncate text-sm font-medium">{biggest.note || biggest.category} <span className="text-xs font-normal text-zinc-400">· {biggest.category} · {shortDate(biggest.date)}</span></p>
              <Money value={biggest.amount} className="shrink-0 text-lg font-semibold" />
            </div>
          </div>
        )}
      </section>
    </>
  );
}
