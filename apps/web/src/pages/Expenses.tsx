import { useLocation, useNavigate } from "react-router";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { defaultDateFor, isoDay, shortDate } from "../lib/dates";
import type { Budgets, Expense } from "../lib/types";
import { useMonthClosed } from "../lib/useMonthClosed";
import { AmountInput, ClosedBanner, Empty, ErrorText, Fab, Icon, Money, Sheet, useAsync } from "../components/ui";
import { PaidCheck, ReceiptButtons } from "../components/Receipt";
import { CategoryPicker } from "../components/Categories";
import { useCategories } from "../lib/categories";

export const TITHE_CATEGORY = "Diezmo";

export function Expenses() {
  const { month } = useApp();
  const { version } = useCategories();
  const { data, error, reload } = useAsync(() => api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }).then((r) => r.data.expenses), [month, version]);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const closed = useMonthClosed();
  const location = useLocation();
  const navigate = useNavigate();
  const [preset, setPreset] = useState("");
  const [presetAmount, setPresetAmount] = useState(0);
  useEffect(() => {
    const category = location.state?.widgetCategory;
    if (typeof category !== "string") return;
    setPreset(category);
    const amount = location.state?.widgetAmount;
    setPresetAmount(typeof amount === "number" && amount > 0 ? amount : 0);
    setEditing("new");
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const groups = new Map<string, Expense[]>();
  data?.forEach((e) => groups.set(isoDay(e.date), [...(groups.get(isoDay(e.date)) ?? []), e]));
  const total = data?.reduce((s, e) => s + e.amount, 0) ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between px-1 pt-2">
        <h1 className="text-2xl font-semibold tracking-tight">Gastos</h1>
        {total > 0 && <Money value={total} className="text-sm text-zinc-500" />}
      </div>
      {closed && <ClosedBanner />}
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>
      {data?.length === 0 && <Empty title="Sin gastos este mes" text="Registra cada gasto en segundos con el botón +." />}

      {[...groups].map(([day, items]) => (
        <section key={day}>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">{shortDate(day)}</p>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((e) => (
              <ExpenseRow key={e.id} expense={e} locked={closed} onEdit={() => setEditing(e)} onChange={reload} />
            ))}
          </ul>
        </section>
      ))}

      {!closed && <Fab label="Gasto" onClick={() => { setPreset(""); setPresetAmount(0); setEditing("new"); }} />}
      <Sheet open={!closed && editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Editar gasto" : "Nuevo gasto"}>
        {editing !== null && (
          <ExpenseForm
            key={editing === "new" ? preset : editing.id}
            preset={preset}
            presetAmount={presetAmount}
            editing={editing === "new" ? null : editing}
            defaultDate={defaultDateFor(month)}
            month={month}
            onSaved={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** Los gastos fijos y el diezmo llevan casilla de pagado y comprobante. */
const isTracked = (e: Expense) => Boolean(e.recurringId) || e.category === TITHE_CATEGORY;

function ExpenseRow({ expense: e, locked, onEdit, onChange }: { expense: Expense; locked: boolean; onEdit: () => void; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const tracked = isTracked(e) && !e.closeId;
  async function togglePaid() {
    setBusy(true);
    try {
      await api.patch(`/expenses/${e.id}/paid`, { paid: !e.paid });
      onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        {tracked && <PaidCheck paid={e.paid} busy={busy} onToggle={togglePaid} />}
        <button onClick={onEdit} disabled={locked || Boolean(e.closeId)} className="flex flex-1 items-center justify-between text-left">
          <div>
            <p className="text-sm font-medium">
              {e.category}
              {e.recurringId && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 align-middle text-[11px] font-normal text-zinc-500 dark:bg-zinc-800">Fijo</span>}
            </p>
            <p className="text-xs text-zinc-500">
              {[e.note, tracked ? (e.paid ? `Pagado${e.paidAt ? ` el ${shortDate(e.paidAt)}` : ""}` : "Por pagar") : null].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Money value={-e.amount} className={`text-sm font-medium ${tracked && e.paid ? "text-zinc-400" : ""}`} />
        </button>
      </div>
      {(tracked || e.receiptKey) && (
        <div className={`mt-2 ${tracked ? "pl-9" : ""}`}>
          <ReceiptButtons path={`/expenses/${e.id}`} hasReceipt={Boolean(e.receiptKey)} onChange={onChange} />
        </div>
      )}
    </li>
  );
}

function ExpenseForm({ preset, presetAmount = 0, editing, defaultDate, month, onSaved }: { preset: string; presetAmount?: number; editing: Expense | null; defaultDate: string; month: string; onSaved: () => void }) {
  const { version } = useCategories();
  const budgets = useAsync(() => api.get<Budgets>("/budgets", { params: { month } }).then((r) => r.data), [month, version]);
  const [amount, setAmount] = useState(editing?.amount ?? presetAmount);
  const [category, setCategory] = useState(editing?.category ?? preset);
  const [note, setNote] = useState(editing?.note ?? "");
  const [date, setDate] = useState(editing ? isoDay(editing.date) : defaultDate);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
    if (!category) return setError("Elige una categoría");
    setBusy(true);
    setError("");
    try {
      const body = { amount, category, note: note || null, date };
      if (editing) await api.patch(`/expenses/${editing.id}`, body);
      else await api.post("/expenses", body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || !confirm("¿Eliminar este gasto?")) return;
    setBusy(true);
    try {
      await api.delete(`/expenses/${editing.id}`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus={!editing} />
      <div>
        <CategoryPicker value={category} onChange={setCategory} />
        <BudgetHint budgets={budgets.data} category={category} adding={amount - (editing?.category === category ? editing.amount : 0)} />
      </div>
      <input className="field" placeholder="Nota (opcional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <label className="block">
        <span className="label">Fecha</span>
        <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {editing && (
        <button type="button" onClick={remove} disabled={busy} className="btn w-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
          <Icon name="trash" className="size-4" /> Eliminar gasto
        </button>
      )}
    </form>
  );
}

/** "Te quedan $X en Comida" mientras registras el gasto. */
function BudgetHint({ budgets, category, adding }: { budgets: Budgets | null; category: string; adding: number }) {
  const item = budgets?.items.find((i) => i.category === category);
  if (!item || item.budget === 0) return null;
  const left = item.budget - item.spent - Math.max(0, adding);
  return (
    <p className={`mt-2 text-xs ${left < 0 ? "text-red-600" : "text-zinc-500"}`}>
      {left < 0 ? <>Con este gasto te pasas por <Money value={-left} /> en {category}</> : <>Te quedarán <Money value={left} /> en {category}</>}
    </p>
  );
}
