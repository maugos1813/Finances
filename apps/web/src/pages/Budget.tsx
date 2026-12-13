import { dailyBudget, remainingDays } from "../lib/dailyBudget";
import { shortDate, todayISO } from "../lib/dates";
import type { Expense } from "../lib/types";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import type { BudgetItem, Budgets, Recurring } from "../lib/types";
import { AmountInput, ErrorText, Icon, Money, Progress, Sheet, Toggle, useAsync } from "../components/ui";
import { TITHE_CATEGORY } from "./Expenses";
import { CategoryPicker } from "../components/Categories";
import { useCategories } from "../lib/categories";
import { ShoppingList } from "../components/ShoppingList";

export function Budget() {
  const { month } = useApp();
  const { version } = useCategories();
  const budgets = useAsync(() => api.get<Budgets>("/budgets", { params: { month } }).then((r) => r.data), [month, version]);
  const recurring = useAsync(() => api.get<{ items: Recurring[] }>("/recurring").then((r) => r.data.items), [version]);
  const [editing, setEditing] = useState<BudgetItem | null>(null);
  const [editingRec, setEditingRec] = useState<Recurring | "new" | "tithe" | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);
  const [tab, setTab] = useState<"budget" | "list">(() => (localStorage.getItem("finanzas.categoryTab") === "list" ? "list" : "budget"));
  const chooseTab = (t: "budget" | "list") => {
    setTab(t);
    localStorage.setItem("finanzas.categoryTab", t);
  };

  const data = budgets.data;
  // Desde Inicio se puede abrir una categoría directamente (p. ej. su lista de compras)
  const location = useLocation();
  const navigate = useNavigate();
  const wanted = (location.state as { category?: string; tab?: "budget" | "list" } | null) ?? null;
  useEffect(() => {
    if (!wanted?.category || !data) return;
    const item = data.items.find((i) => i.category === wanted.category);
    if (item) {
      if (wanted.tab) chooseTab(wanted.tab);
      setEditing(item);
    }
    navigate(".", { replace: true, state: null });
  }, [wanted, data, navigate]);
  const withBudget = data?.items.filter((i) => i.budget > 0) ?? [];
  const empty = data?.items.filter((i) => i.budget === 0) ?? [];

  return (
    <div className="space-y-4">
      <h1 className="px-1 pt-2 text-2xl font-semibold tracking-tight">Presupuesto</h1>
      <ErrorText>{budgets.error ? errorMessage(budgets.error) : null}</ErrorText>

      {data && (
        <section className="card p-4">
          <p className="text-xs text-zinc-500">Por asignar</p>
          <Money
            value={data.toAssign}
            className={`mt-0.5 block text-3xl font-semibold tracking-tight ${data.toAssign < 0 ? "text-red-600" : data.toAssign === 0 && data.afterTithe > 0 ? "text-emerald-600" : ""}`}
          />
          <p className="mt-1 text-sm text-zinc-500">
            {data.afterTithe === 0
              ? "Registra tus ingresos para empezar a repartir."
              : data.toAssign > 0
                ? "Reparte este dinero en tus categorías para que todo tenga un destino."
                : data.toAssign === 0
                  ? "¡Todo tu dinero tiene un destino!"
                  : "Presupuestaste más de lo que tienes. Ajusta alguna categoría."}
          </p>
          <div className={`mt-3 grid gap-2 text-sm ${data.saved ? "grid-cols-3" : "grid-cols-2"}`}>
            <div><p className="text-xs text-zinc-500">Ingresos − diezmo</p><Money value={data.afterTithe} className="font-medium" /></div>
            {data.saved !== 0 && <div><p className="text-xs text-zinc-500">Ahorrado</p><Money value={data.saved} className="font-medium" /></div>}
            <div><p className="text-xs text-zinc-500">Presupuestado</p><Money value={data.budgetTotal} className="font-medium" /></div>
          </div>
        </section>
      )}

      <section>
        <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Categorías</p>
        <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
          {withBudget.length === 0 && data && <li className="px-4 py-4 text-sm text-zinc-500">Aún no tienes presupuesto. Toca una categoría abajo para asignarle un monto.</li>}
          {withBudget.map((i) => (
            <li key={i.category}>
              <button className="block w-full px-4 py-3 text-left" onClick={() => setEditing(i)}>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium">{i.category}</span>
                  <span className="text-sm text-zinc-500">
                    <Money value={i.spent} /> de <Money value={i.budget} />
                  </span>
                </div>
                <div className="mt-2">
                  <Progress value={i.spent} max={i.budget} />
                </div>
                <p className={`mt-1 text-xs ${i.spent > i.budget ? "text-red-600" : "text-zinc-500"}`}>
                  {i.spent > i.budget ? <>Excedido por <Money value={i.spent - i.budget} /></> : <>Quedan <Money value={i.budget - i.spent} /></>}
                  {i.pending > 0 && <span className="text-zinc-400"> · <Money value={i.pending} /> agendado sin pagar</span>}
                </p>
              </button>
            </li>
          ))}
        </ul>
        {empty.length > 0 && (
          <div className="mt-2">
            <button className="px-1 text-sm text-zinc-500" onClick={() => setShowEmpty(!showEmpty)}>
              {showEmpty ? "Ocultar" : `+ Asignar a otra categoría (${empty.length})`}
            </button>
            {showEmpty && (
              <div className="mt-2 flex flex-wrap gap-2">
                {empty.map((i) => (
                  <button key={i.category} className="rounded-full bg-zinc-100 px-3.5 py-1.5 text-sm dark:bg-zinc-800" onClick={() => setEditing(i)}>
                    {i.category}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between px-1">
          <p className="text-xs font-medium tracking-wide text-zinc-400 uppercase">Gastos fijos</p>
          <button className="text-sm font-medium" onClick={() => setEditingRec("new")}>+ Agregar</button>
        </div>
        <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
          {recurring.data?.length === 0 && (
            <li className="px-4 py-4 text-sm text-zinc-500">Arriendo, suscripciones, cuotas… se registran solos cada mes el día que elijas.</li>
          )}
          {recurring.data && !recurring.data.some((r) => r.category === TITHE_CATEGORY) && (
            <li>
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setEditingRec("tithe")}>
                <Icon name="plus" className="size-5 text-zinc-500" />
                <div>
                  <p className="text-sm font-medium">Agregar mi diezmo</p>
                  <p className="text-xs text-zinc-500">Se registra cada mes; lo marcas como pagado y adjuntas el comprobante.</p>
                </div>
              </button>
            </li>
          )}
          {recurring.data?.map((r) => (
            <li key={r.id}>
              <button className={`flex w-full items-center justify-between px-4 py-3 text-left ${r.active ? "" : "opacity-50"}`} onClick={() => setEditingRec(r)}>
                <div>
                  <p className="text-sm font-medium">{r.note}</p>
                  <p className="text-xs text-zinc-500">
                    Día {r.dayOfMonth} · {r.category}
                    {!r.active && " · pausado"}
                  </p>
                </div>
                <Money value={r.amount} className="text-sm font-medium" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing?.category ?? ""}>
        {editing && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
            {(["budget", "list"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => chooseTab(t)}
                className={`rounded-lg py-1.5 font-medium transition ${tab === t ? "bg-white shadow-sm dark:bg-zinc-950" : "text-zinc-500"}`}
              >
                {t === "budget" ? "Presupuesto" : "Lista de compras"}
              </button>
            ))}
          </div>
        )}
        {editing && tab === "list" && (
          <ShoppingList
            category={editing.category}
            monthly={editing.budget}
            onChange={() => budgets.reload()}
          />
        )}
        {editing && tab === "budget" && (
          <BudgetForm
            key={editing.category}
            item={editing}
            month={month}
            toAssign={data?.toAssign ?? 0}
            onSaved={() => {
              setEditing(null);
              budgets.reload();
            }}
          />
        )}
      </Sheet>
      <Sheet open={editingRec !== null} onClose={() => setEditingRec(null)} title={editingRec === "tithe" ? "Mi diezmo" : editingRec && editingRec !== "new" ? "Editar gasto fijo" : "Nuevo gasto fijo"}>
        {editingRec !== null && (
          <RecurringForm
            key={typeof editingRec === "string" ? editingRec : editingRec.id}
            item={typeof editingRec === "string" ? null : editingRec}
            preset={editingRec === "tithe" ? { note: "Diezmo", category: TITHE_CATEGORY } : undefined}
            onSaved={() => {
              setEditingRec(null);
              recurring.reload();
              budgets.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function BudgetForm({ item, month, toAssign, onSaved }: { item: BudgetItem; month: string; toAssign: number; onSaved: () => void }) {
  const [amount, setAmount] = useState(item.budget);
  const day = todayISO();
  const expenses = useAsync(() => api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }).then(r => r.data.expenses), [month]);
  const all = expenses.data?.filter(e => e.category === item.category) ?? [];
  // Solo lo pagado cuenta como gastado; los gastos fijos sin pagar se listan aparte
  const categoryExpenses = all.filter(e => e.paid);
  const scheduled = all.filter(e => !e.paid);
  const sum = (rows: Expense[]) => rows.reduce((total, e) => total + e.amount, 0);
  const days = remainingDays(month, day.startsWith(month) ? Number(day.slice(-2)) : 1);
  const preview = dailyBudget(amount, sum(categoryExpenses), sum(categoryExpenses.filter(e => e.date.startsWith(day))), days);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (value: number) => {
    setBusy(true);
    try {
      await api.put("/budgets", { month, category: item.category, amount: value });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  const available = toAssign + item.budget; // lo que podrías asignar aquí sin pasarte
  return (
    <form onSubmit={(e: FormEvent) => (e.preventDefault(), save(amount))} className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      {day.startsWith(month) && expenses.data && <p className="text-sm text-zinc-500">Disponible hoy: <Money value={preview.today} /> · {days} {days === 1 ? "día restante" : "días restantes"} contando hoy.</p>}
      <p className="text-center text-sm text-zinc-500">
        Gastado este mes: <Money value={item.spent} className="text-zinc-900 dark:text-white" />
        {available > 0 && (
          <>
            {" · "}
            <button type="button" className="underline" onClick={() => setAmount(available)}>
              usar lo que falta asignar (<Money value={available} />)
            </button>
          </>
        )}
      </p>
      <p className="text-center text-xs text-zinc-400">Se aplica a este mes y se copia a los meses siguientes.</p>
      {scheduled.length > 0 && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-medium">Agendado sin pagar (no cuenta como gastado)</p>
          <ul className="mt-1">
            {scheduled.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-0.5">
                <span className="opacity-75">{shortDate(e.date)}{e.note ? ` · ${e.note}` : ""} · gasto fijo</span>
                <Money value={e.amount} />
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs opacity-75">Cuenta cuando lo marques como pagado en Gastos. Si ya lo llevas con la lista de compras, borra o pausa ese gasto fijo.</p>
        </div>
      )}
      {categoryExpenses.length > 0 && (
        <details className="rounded-xl bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/50">
          <summary className="cursor-pointer text-zinc-500">
            De dónde sale lo gastado: {categoryExpenses.length} {categoryExpenses.length === 1 ? "gasto" : "gastos"} de {item.category}
          </summary>
          <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
            {categoryExpenses.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-1.5">
                <span className="text-zinc-500">{shortDate(e.date)}{e.note ? ` · ${e.note}` : ""}</span>
                <Money value={e.amount} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>Guardar</button>
      {item.budget > 0 && (
        <button type="button" className="btn w-full text-red-600" disabled={busy} onClick={() => save(0)}>
          Quitar presupuesto
        </button>
      )}
    </form>
  );
}

function RecurringForm({ item, preset, onSaved }: { item: Recurring | null; preset?: { note: string; category: string }; onSaved: () => void }) {
  const [note, setNote] = useState(item?.note ?? preset?.note ?? "");
  const [amount, setAmount] = useState(item?.amount ?? 0);
  const [category, setCategory] = useState(item?.category ?? preset?.category ?? "");
  const [day, setDay] = useState(String(item?.dayOfMonth ?? 1));
  const [active, setActive] = useState(item?.active ?? true);
  // Por defecto: si el día aún no llega este mes, se registra este mes; si ya pasó, desde el próximo
  // (probablemente ya lo pagaste y lo anotaste a mano).
  const [touched, setTouched] = useState(false);
  const [includeChoice, setIncludeThisMonth] = useState(false);
  const includeThisMonth = touched ? includeChoice : Number(day) > new Date().getDate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
    if (!category) return setError("Elige una categoría");
    setBusy(true);
    setError("");
    try {
      const body = { note, amount, category, dayOfMonth: Number(day), active };
      if (item) await api.patch(`/recurring/${item.id}`, body);
      else await api.post("/recurring", { ...body, includeThisMonth });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!item || !confirm(`¿Eliminar "${item.note}"? Los gastos ya registrados se mantienen.`)) return;
    await api.delete(`/recurring/${item.id}`);
    onSaved();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus={!item} />
      <input className="field" placeholder="Nombre (p. ej. Arriendo, Netflix)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} required />
      <CategoryPicker value={category} onChange={setCategory} />
      <label className="block">
        <span className="label">Día del mes en que se registra</span>
        <select className="field" value={day} onChange={(e) => setDay(e.target.value)}>
          {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Día {d}</option>)}
        </select>
      </label>
      {item ? (
        <Toggle checked={active} onChange={setActive} label="Activo (si lo pausas, deja de registrarse)" />
      ) : (
        <Toggle checked={includeThisMonth} onChange={(v) => { setTouched(true); setIncludeThisMonth(v); }} label="Registrarlo también este mes" />
      )}
      {item && <p className="text-xs text-zinc-500">Los cambios aplican desde el próximo registro; los gastos ya creados no cambian.</p>}
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
      {item && (
        <button type="button" onClick={remove} className="btn w-full text-red-600">
          <Icon name="trash" className="size-4" /> Eliminar gasto fijo
        </button>
      )}
    </form>
  );
}
