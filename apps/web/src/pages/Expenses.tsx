import { useLocation, useNavigate } from "react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { defaultDateFor, isoDay, monthLabel, shortDate } from "../lib/dates";
import { fractionDigits } from "../lib/money";
import type { Budgets, Expense } from "../lib/types";
import { useMonthClosed } from "../lib/useMonthClosed";
import { AmountInput, ClosedBanner, Empty, ErrorText, Fab, Icon, Money, Sheet, useAsync } from "../components/ui";
import { PaidCheck, ReceiptButtons } from "../components/Receipt";
import { CategoryPicker } from "../components/Categories";
import { useCategories } from "../lib/categories";
import { haptic, toast } from "../lib/feedback";
import { formatMoney } from "../lib/money";
import { quickLink, suggestCategory } from "../lib/quickAdd";
import { isNative } from "../lib/native";
import { TicketScanSheet } from "../components/TicketScan";

export const TITHE_CATEGORY = "Diezmo";

export function Expenses() {
  const { month, setMonth } = useApp();
  const [searching, setSearching] = useState(false);
  const { version } = useCategories();
  const { data, error, reload } = useAsync(() => api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }).then((r) => r.data.expenses), [month, version]);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const closed = useMonthClosed();
  const location = useLocation();
  const navigate = useNavigate();
  const [preset, setPreset] = useState("");
  const [presetAmount, setPresetAmount] = useState(0);
  const [presetNote, setPresetNote] = useState("");
  const [presetDate, setPresetDate] = useState("");
  const [presetPayment, setPresetPayment] = useState("");
  const [scanning, setScanning] = useState(false);
  useEffect(() => {
    const category = location.state?.widgetCategory;
    if (typeof category !== "string") return;
    setPreset(category);
    const amount = location.state?.widgetAmount;
    setPresetAmount(typeof amount === "number" && amount > 0 ? amount : 0);
    const note = location.state?.widgetNote;
    setPresetNote(typeof note === "string" ? note.slice(0, 300) : "");
    const date = location.state?.widgetDate;
    setPresetDate(typeof date === "string" ? date : "");
    const payment = location.state?.widgetPayment;
    setPresetPayment(typeof payment === "string" ? payment : "");
    if (typeof date === "string" && date) setMonth(date.slice(0, 7));
    setEditing("new");
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const groups = new Map<string, Expense[]>();
  data?.forEach((e) => groups.set(isoDay(e.date), [...(groups.get(isoDay(e.date)) ?? []), e]));
  const total = data?.reduce((s, e) => s + e.amount, 0) ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1 pt-2">
        <h1 className="text-2xl font-semibold tracking-tight">Gastos</h1>
        <div className="flex items-center gap-1">
          {total > 0 && !searching && <Money value={total} className="text-sm text-zinc-500" />}
          {isNative && !closed && !searching && (
            <button className="rounded-full p-2 text-zinc-500" onClick={() => setScanning(true)} aria-label="Escanear ticket">
              <Icon name="scan" className="size-5" />
            </button>
          )}
          <button className={`rounded-full p-2 ${searching ? "bg-zinc-200 dark:bg-zinc-800" : "text-zinc-500"}`} onClick={() => setSearching((s) => !s)} aria-label={searching ? "Cerrar búsqueda" : "Buscar gastos"}>
            <Icon name={searching ? "x" : "search"} className="size-5" />
          </button>
        </div>
      </div>
      {searching && (
        <ExpenseSearch
          onPick={(e) => {
            setSearching(false);
            setMonth(e.date.slice(0, 7));
            setPreset("");
            setEditing(e);
          }}
        />
      )}
      {closed && <ClosedBanner />}
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>
      {!searching && data?.length === 0 && <Empty title="Sin gastos este mes" text="Registra cada gasto en segundos con el botón +." />}

      {!searching && [...groups].map(([day, items]) => (
        <section key={day}>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">{shortDate(day)}</p>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((e) => (
              <ExpenseRow key={e.id} expense={e} fresh={e.id === fresh} locked={closed} onEdit={() => setEditing(e)} onChange={reload} />
            ))}
          </ul>
        </section>
      ))}

      {!closed && <Fab label="Gasto" onClick={() => { setPreset(""); setPresetAmount(0); setPresetNote(""); setPresetDate(""); setPresetPayment(""); setEditing("new"); }} />}
      <TicketScanSheet open={scanning} month={month} onClose={() => setScanning(false)} onSaved={() => { setScanning(false); reload(); }} />
      <Sheet open={!closed && editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Editar gasto" : "Nuevo gasto"}>
        {editing !== null && (
          <ExpenseForm
            key={editing === "new" ? `${preset}|${presetAmount}|${presetNote}|${presetDate}|${presetPayment}` : editing.id}
            preset={preset}
            presetAmount={presetAmount}
            presetNote={presetNote}
            editing={editing === "new" ? null : editing}
            defaultDate={presetDate || defaultDateFor(month)}
            month={month}
            onSaved={(id) => {
              // El pago guardado desde la automatización ya es un gasto: sale de «Pagos por anotar»
              if (editing === "new" && id && presetPayment) {
                void quickLink.dismissPayment({ id: presetPayment }).catch(() => {});
                setPresetPayment("");
              }
              setEditing(null);
              setFresh(id ?? null);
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

function ExpenseRow({ expense: e, fresh, locked, onEdit, onChange }: { expense: Expense; fresh: boolean; locked: boolean; onEdit: () => void; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const tracked = isTracked(e) && !e.closeId;
  async function togglePaid() {
    setBusy(true);
    try {
      await api.patch(`/expenses/${e.id}/paid`, { paid: !e.paid });
      if (!e.paid) toast("success", "Marcado como pagado", e.note || e.category);
      else haptic("light");
      onChange();
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className={`px-4 py-3 ${fresh ? "animate-row-in" : ""}`}>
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

function ExpenseForm({ preset, presetAmount = 0, presetNote = "", editing, defaultDate, month, onSaved }: { preset: string; presetAmount?: number; presetNote?: string; editing: Expense | null; defaultDate: string; month: string; onSaved: (id?: string) => void }) {
  const { version } = useCategories();
  const { user } = useApp();
  const budgets = useAsync(() => api.get<Budgets>("/budgets", { params: { month } }).then((r) => r.data), [month, version]);
  const [amount, setAmount] = useState(editing?.amount ?? presetAmount);
  const [category, setCategory] = useState(editing?.category ?? preset);
  const [note, setNote] = useState(editing?.note ?? presetNote);
  const [date, setDate] = useState(editing ? isoDay(editing.date) : defaultDate);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const touched = useRef(false);

  // Gasto que llega de Apple Pay / Siri con el comercio: sugiere la categoría que usaste antes ahí.
  useEffect(() => {
    if (editing || preset || !presetNote) return;
    let alive = true;
    suggestCategory(presetNote, fractionDigits(user?.currency ?? "EUR"))
      .then((c) => {
        if (!alive || !c || touched.current) return;
        setCategory(c);
        setSuggested(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [editing, preset, presetNote, user?.currency]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
    if (!category) return setError("Elige una categoría");
    setBusy(true);
    setError("");
    try {
      const body = { amount, category, note: note || null, date };
      const saved = editing
        ? (await api.patch<{ expense: Expense }>(`/expenses/${editing.id}`, body)).data.expense
        : (await api.post<{ expense: Expense }>("/expenses", body)).data.expense;
      // Confirmación con vibración; si con este gasto te pasas del presupuesto, el aviso es ámbar
      const item = budgets.data?.items.find((i) => i.category === category);
      const left = item && item.budget > 0 ? item.budget - item.spent - Math.max(0, amount - (editing?.category === category ? editing.amount : 0)) : null;
      const money = formatMoney(amount, user?.currency ?? "EUR");
      if (left !== null && left < 0) toast("warning", `Te pasaste en ${category}`, `${money} registrado · excedido por ${formatMoney(-left, user?.currency ?? "EUR")}`);
      else toast("success", editing ? "Gasto actualizado" : "Gasto registrado", `${category} · ${money}${left !== null ? ` · te quedan ${formatMoney(left, user?.currency ?? "EUR")}` : ""}`);
      onSaved(saved.id);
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
      haptic("medium");
      toast("info", "Gasto eliminado");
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
        <CategoryPicker value={category} onChange={(c) => { touched.current = true; setCategory(c); setSuggested(false); }} />
        {suggested && category && <p className="mt-2 text-xs text-zinc-500">Sugerida porque antes anotaste «{presetNote}» en {category}.</p>}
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

/** Buscador en todos los meses: por nota, categoría o monto. Tocar un resultado abre su mes y el gasto. */
function ExpenseSearch({ onPick }: { onPick: (e: Expense) => void }) {
  const { user } = useApp();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Expense[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) return setResults(null);
    let alive = true;
    const timer = setTimeout(() => {
      api
        .get<{ expenses: Expense[] }>("/expenses/search", { params: { q: q.trim(), digits: fractionDigits(user?.currency ?? "EUR") } })
        .then((r) => alive && (setResults(r.data.expenses), setError("")))
        .catch((e) => alive && setError(errorMessage(e)));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q, user]);

  const byMonth = new Map<string, Expense[]>();
  results?.forEach((e) => byMonth.set(e.date.slice(0, 7), [...(byMonth.get(e.date.slice(0, 7)) ?? []), e]));
  const total = results?.reduce((s, e) => s + e.amount, 0) ?? 0;

  return (
    <div className="space-y-3 animate-fade-in">
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400" />
        <input className="field pl-10" placeholder="Buscar por nota, categoría o monto" value={q} onChange={(e) => setQ(e.target.value)} autoFocus enterKeyHint="search" />
      </div>
      <ErrorText>{error}</ErrorText>
      {q.trim().length < 2 && <p className="px-1 text-sm text-zinc-500">Busca en todos tus meses: «pollo», «Transporte», «12,50»…</p>}
      {results?.length === 0 && <p className="px-1 text-sm text-zinc-500">Nada coincide con «{q.trim()}».</p>}
      {results && results.length > 0 && (
        <p className="px-1 text-xs text-zinc-500">
          {results.length === 60 ? "Los 60 más recientes" : `${results.length} ${results.length === 1 ? "gasto" : "gastos"}`} · <Money value={total} />
        </p>
      )}
      {[...byMonth].map(([m, items]) => (
        <section key={m}>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">{monthLabel(m)}</p>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((e) => (
              <li key={e.id}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => onPick(e)} disabled={Boolean(e.closeId)}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{e.category}</p>
                    <p className="truncate text-xs text-zinc-500">{[shortDate(e.date), e.note].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Money value={-e.amount} className="shrink-0 text-sm font-medium" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
