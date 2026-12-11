import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { defaultDateFor, isoDay, shortDate } from "../lib/dates";
import type { Expense } from "../lib/types";
import { AmountInput, Chips, Empty, ErrorText, Fab, Icon, Money, Sheet, useAsync } from "../components/ui";

export const CATEGORIES = ["Comida", "Transporte", "Hogar", "Servicios", "Salud", "Educación", "Ocio", "Compras", "Ofrendas", "Otros"];

export function Expenses() {
  const { month } = useApp();
  const { data, error, reload } = useAsync(() => api.get<{ expenses: Expense[] }>("/expenses", { params: { month } }).then((r) => r.data.expenses), [month]);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);

  const groups = new Map<string, Expense[]>();
  data?.forEach((e) => groups.set(isoDay(e.date), [...(groups.get(isoDay(e.date)) ?? []), e]));
  const total = data?.reduce((s, e) => s + e.amount, 0) ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between px-1 pt-2">
        <h1 className="text-2xl font-semibold tracking-tight">Gastos</h1>
        {total > 0 && <Money value={total} className="text-sm text-zinc-500" />}
      </div>
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>
      {data?.length === 0 && <Empty title="Sin gastos este mes" text="Registra cada gasto en segundos con el botón +." />}

      {[...groups].map(([day, items]) => (
        <section key={day}>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">{shortDate(day)}</p>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((e) => (
              <li key={e.id}>
                <button onClick={() => setEditing(e)} className="flex w-full items-center justify-between px-4 py-3 text-left">
                  <div>
                    <p className="text-sm font-medium">{e.category}</p>
                    {e.note && <p className="text-xs text-zinc-500">{e.note}</p>}
                  </div>
                  <Money value={-e.amount} className="text-sm font-medium" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Fab label="Gasto" onClick={() => setEditing("new")} />
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Editar gasto" : "Nuevo gasto"}>
        {editing !== null && (
          <ExpenseForm
            key={editing === "new" ? "new" : editing.id}
            editing={editing === "new" ? null : editing}
            defaultDate={defaultDateFor(month)}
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

function ExpenseForm({ editing, defaultDate, onSaved }: { editing: Expense | null; defaultDate: string; onSaved: () => void }) {
  const [amount, setAmount] = useState(editing?.amount ?? 0);
  const [category, setCategory] = useState(editing?.category ?? "Comida");
  const [note, setNote] = useState(editing?.note ?? "");
  const [date, setDate] = useState(editing ? isoDay(editing.date) : defaultDate);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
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
        <span className="label">Categoría</span>
        <Chips options={CATEGORIES} value={category} onChange={setCategory} />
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
