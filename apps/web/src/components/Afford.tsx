import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api";
import { currentMonth, todayISO } from "../lib/dates";
import { remainingDays } from "../lib/dailyBudget";
import type { Budgets, Expense, SummaryV2 } from "../lib/types";
import { CategoryPicker } from "./Categories";
import { AmountInput, Icon, Money, Sheet, useAsync } from "./ui";

/** Categorías que no se planifican como un gasto más. */
const SKIP = new Set(["Diezmo", "Déficit"]);

type Tone = "ok" | "tight" | "no";
type Verdict = { tone: Tone; title: string; lines: ReactNode[] };

/** «¿Me lo puedo permitir?»: escribe un importe y mira cómo queda el mes antes de gastarlo. */
export function AffordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="¿Me lo puedo permitir?">
      {open && <AffordBody onClose={onClose} />}
    </Sheet>
  );
}

function AffordBody({ onClose }: { onClose: () => void }) {
  const month = currentMonth();
  const navigate = useNavigate();
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState("");
  const { data } = useAsync(
    () =>
      Promise.all([
        api.get<Budgets>("/budgets", { params: { month } }),
        api.get<SummaryV2>("/summary", { params: { month } }),
        api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }),
      ]).then(([b, s, e]) => ({ budgets: b.data, summary: s.data, expenses: e.data.expenses })),
    [month],
  );
  const verdict = data && amount > 0 ? judge(amount, category, data) : null;

  return (
    <div className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      <CategoryPicker value={category} onChange={setCategory} />
      {!data && <p className="text-center text-sm text-zinc-500">Cargando tu mes…</p>}
      {data && amount === 0 && <p className="text-center text-sm text-zinc-500">Escribe cuánto cuesta y elige la categoría: verás cómo quedaría tu mes antes de gastarlo.</p>}
      {verdict && <VerdictCard verdict={verdict} />}
      {verdict && category && verdict.tone !== "no" && (
        <button
          className="btn btn-primary w-full py-3.5"
          onClick={() => {
            onClose();
            navigate("/gastos", { state: { widgetCategory: category, widgetAmount: amount } });
          }}
        >
          Lo compro: registrar gasto
        </button>
      )}
    </div>
  );
}

function VerdictCard({ verdict }: { verdict: Verdict }) {
  const style = {
    ok: "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
    tight: "bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
    no: "bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200",
  }[verdict.tone];
  const icon = { ok: "check", tight: "bell", no: "x" }[verdict.tone];
  return (
    <div className={`animate-fade-in rounded-2xl p-4 ${style}`}>
      <p className="flex items-center gap-2 text-base font-semibold"><Icon name={icon} className="size-5" /> {verdict.title}</p>
      <ul className="mt-2 space-y-1.5 text-sm opacity-90">
        {verdict.lines.map((line, i) => <li key={i}>{line}</li>)}
      </ul>
    </div>
  );
}

type Data = { budgets: Budgets; summary: SummaryV2; expenses: Expense[] };

function judge(amount: number, category: string, { budgets, summary, expenses }: Data): Verdict {
  const month = budgets.month;
  const days = remainingDays(month, 1);
  const daysLeft = remainingDays(month, Number(todayISO().slice(8, 10)));
  const perDay = (n: number) => Math.max(0, Math.round(n / daysLeft));
  const available = summary.available;
  const monthLine = (
    <>Disponible del mes: <Money value={available} /> → <Money value={available - amount} className="font-semibold" /></>
  );
  // Lo que no tiene sobre: por asignar menos lo ya gastado (o agendado) en categorías sin presupuesto
  const unbudgeted = budgets.items.filter((i) => i.budget === 0).reduce((s, i) => s + i.spent + i.pending, 0);
  const free = budgets.toAssign - unbudgeted;
  const item = budgets.items.find((i) => i.category === category);

  if (item && item.budget > 0 && !SKIP.has(category)) {
    const left = item.budget - item.spent - item.pending;
    const after = left - amount;
    // Ritmo previsto solo con la parte flexible (sin los gastos fijos de la categoría)
    const fixed = expenses.filter((e) => e.category === category && e.recurringId).reduce((s, e) => s + e.amount, 0);
    const planned = Math.max(0, item.budget - fixed) / days;
    if (after < 0) {
      const short = -after;
      const lines: ReactNode[] = [<>Te pasarías por <Money value={short} className="font-semibold" /> en {category} (te quedan <Money value={Math.max(0, left)} />).</>];
      if (free >= short) lines.push(<>Puedes cubrirlo con lo que tienes por asignar (<Money value={free} />): súbele el presupuesto a {category}.</>);
      else {
        const donors = budgets.items
          .filter((i) => i.category !== category && i.budget > 0 && !SKIP.has(i.category) && i.budget - i.spent - i.pending >= short)
          .map((i) => ({ name: i.category, left: i.budget - i.spent - i.pending }))
          .sort((a, b) => b.left - a.left)
          .slice(0, 2);
        if (donors.length)
          lines.push(<>Podrías moverlo desde {donors.map((d, i) => <span key={d.name}>{i ? " o " : ""}{d.name} (te quedan <Money value={d.left} />)</span>)}.</>);
        else lines.push(<>Ninguna otra categoría tiene margen para cubrirlo este mes.</>);
      }
      lines.push(monthLine);
      return { tone: "no", title: `No cabe en ${category}`, lines };
    }
    const nowDaily = perDay(left);
    const afterDaily = perDay(after);
    const tight = planned > 0 && afterDaily < planned * 0.5;
    return {
      tone: tight ? "tight" : "ok",
      title: tight ? "Cabe, pero quedarías justo" : "Sí, te lo puedes permitir",
      lines: [
        <>Te quedarían <Money value={after} className="font-semibold" /> en {category} hasta fin de mes.</>,
        daysLeft > 1 ? <>Eso es <Money value={afterDaily} /> al día (ahora <Money value={nowDaily} />){tight ? <>, menos de la mitad de tu ritmo previsto (<Money value={Math.round(planned)} />).</> : "."}</> : <>Es el último día del mes.</>,
        monthLine,
      ],
    };
  }

  // Sin categoría, o una sin presupuesto: se mira lo disponible del mes
  const after = available - amount;
  const planned = Math.max(0, summary.income - summary.diezmo.total - summary.saved) / days;
  const afterDaily = perDay(after);
  const lines: ReactNode[] = [monthLine];
  if (category && !SKIP.has(category)) {
    lines.unshift(free >= amount
      ? <>{category} no tiene presupuesto: saldría de lo que tienes por asignar (<Money value={free} />).</>
      : <>{category} no tiene presupuesto y lo que tienes por asignar no alcanza (<Money value={Math.max(0, free)} />).</>);
  }
  if (after < 0) return { tone: "no", title: "No te alcanza este mes", lines: [...lines, <>Te faltarían <Money value={-after} className="font-semibold" />.</>] };
  if (daysLeft > 1) lines.push(<>Te quedarían <Money value={afterDaily} /> al día para todo lo demás.</>);
  const tight = (category && !SKIP.has(category) && free < amount) || (planned > 0 && afterDaily < planned * 0.5);
  return { tone: tight ? "tight" : "ok", title: tight ? "Puedes, pero quedarías justo" : "Sí, te lo puedes permitir", lines };
}
