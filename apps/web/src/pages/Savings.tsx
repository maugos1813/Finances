import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { toast } from "../lib/feedback";
import { useApp } from "../lib/app";
import { currentMonth, isoDay, monthLabel, shortDate } from "../lib/dates";
import type { Goal, Savings as SavingsData } from "../lib/types";
import { AmountInput, Chips, Empty, ErrorText, Icon, Money, Sheet, useAsync } from "../components/ui";

type Move = { type: "deposit" | "withdraw" | "transfer"; goalId?: string | null };

export function Savings() {
  const { data, error, reload } = useAsync(() => api.get<SavingsData>("/savings").then((r) => r.data), []);
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");

  async function removeEntry(e: SavingsData["entries"][number]) {
    const what = e.kind === "transfer" ? "este traspaso (se deshacen las dos partes)" : e.kind === "deposit" ? "este aporte (el dinero vuelve a tu Disponible)" : "este retiro (el dinero vuelve al ahorro)";
    if (!confirm(`¿Borrar ${what}?`)) return;
    setRemoving(e.id);
    setRemoveError("");
    try {
      await api.delete(`/savings/entries/${e.id}`);
      toast("info", "Movimiento borrado");
      reload();
    } catch (err) {
      setRemoveError(errorMessage(err));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="px-1 pt-2 text-2xl font-semibold tracking-tight">Ahorro y metas</h1>
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>

      <section className="card p-4">
        <p className="text-xs text-zinc-500">Ahorro total</p>
        <Money value={data?.total ?? 0} className="mt-0.5 block text-3xl font-semibold tracking-tight text-emerald-600" />
        <p className="mt-1 text-sm text-zinc-500">
          Libre (sin meta): <Money value={data?.free ?? 0} className="font-medium text-zinc-900 dark:text-white" />
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button className="btn btn-primary px-2 py-2.5 text-sm" onClick={() => setMove({ type: "deposit", goalId: null })}>Aportar</button>
          <button className="btn btn-ghost px-2 py-2.5 text-sm" onClick={() => setMove({ type: "withdraw", goalId: null })}>Retirar</button>
          <button className="btn btn-ghost px-2 py-2.5 text-sm" onClick={() => setMove({ type: "transfer", goalId: null })}>Mover</button>
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-center justify-between px-1">
          <p className="text-xs font-medium tracking-wide text-zinc-400 uppercase">Metas</p>
          <button className="text-sm font-medium" onClick={() => setEditing("new")}>+ Nueva meta</button>
        </div>
        {data?.goals.length === 0 && <Empty title="Sin metas todavía" text="Fondo de emergencia, un viaje, estudios… ponle nombre y monto." />}
        <ul className="space-y-3">
          {data?.goals.map((g) => {
            const done = g.balance >= g.target;
            return (
              <li key={g.id} className="card p-4">
                <button className="block w-full text-left" onClick={() => setEditing(g)}>
                  <div className="flex items-baseline justify-between">
                    <p className="font-medium">{g.name}</p>
                    <p className="text-sm text-zinc-500">
                      <Money value={g.balance} className="font-medium text-zinc-900 dark:text-white" /> de <Money value={g.target} />
                    </p>
                  </div>
                  <div className="mt-2">
                    <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (g.balance / g.target) * 100)}%` }} />
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-500">
                    {done
                      ? "🎉 ¡Meta cumplida!"
                      : g.monthlyNeeded
                        ? <>Aporta <Money value={g.monthlyNeeded} /> al mes para llegar al {shortDate(g.deadline!)}</>
                        : <>Faltan <Money value={g.target - g.balance} /></>}
                  </p>
                </button>
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setMove({ type: "deposit", goalId: g.id })}>Aportar</button>
                  <button className="btn btn-ghost px-3 py-1.5 text-xs" disabled={g.balance <= 0} onClick={() => setMove({ type: "withdraw", goalId: g.id })}>Retirar</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {data && data.entries.length > 0 && (
        <section>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Movimientos</p>
          <ErrorText>{removeError}</ErrorText>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div className="flex-1">
                  <p className="text-sm">{e.note}</p>
                  <p className="text-xs text-zinc-500">
                    {shortDate(e.createdAt)}
                    {e.kind === "transfer" ? " · traspaso" : e.goal ? ` · ${e.goal}` : " · Ahorro libre"}
                  </p>
                </div>
                <Money
                  value={e.kind === "transfer" ? Math.abs(e.amount) : e.amount}
                  className={`text-sm font-medium ${e.kind !== "transfer" && e.amount > 0 ? "text-emerald-600" : ""}`}
                />
                {e.kind === "close" ? (
                  <span className="size-8" title="Viene del cierre de un mes: se deshace reabriendo ese mes" />
                ) : (
                  <button
                    className="rounded-full p-2 text-zinc-400 hover:text-red-600 disabled:opacity-40"
                    disabled={removing === e.id}
                    onClick={() => removeEntry(e)}
                    aria-label="Borrar movimiento"
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Editar meta" : "Nueva meta"}>
        {editing !== null && (
          <GoalForm key={editing === "new" ? "new" : editing.id} goal={editing === "new" ? null : editing} onSaved={() => (setEditing(null), reload())} />
        )}
      </Sheet>
      <Sheet
        open={move !== null}
        onClose={() => setMove(null)}
        title={move?.type === "deposit" ? "Aportar al ahorro" : move?.type === "withdraw" ? "Retirar del ahorro" : "Mover entre metas"}
      >
        {move && data && <MoveForm key={`${move.type}-${move.goalId}`} move={move} data={data} onSaved={() => (setMove(null), reload())} />}
      </Sheet>
    </div>
  );
}

function GoalForm({ goal, onSaved }: { goal: Goal | null; onSaved: () => void }) {
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal?.target ?? 0);
  const [deadline, setDeadline] = useState(goal?.deadline ? isoDay(goal.deadline) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return setError("Indica cuánto quieres juntar");
    setBusy(true);
    try {
      const body = { name, target, deadline: deadline || null };
      if (goal) await api.patch(`/savings/goals/${goal.id}`, body);
      else await api.post("/savings/goals", body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!goal || !confirm(`¿Eliminar la meta "${goal.name}"? Su saldo pasa al ahorro libre; no se pierde dinero.`)) return;
    await api.delete(`/savings/goals/${goal.id}`);
    onSaved();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <input className="field" placeholder="Nombre (p. ej. Fondo de emergencia)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!goal} />
      <div>
        <span className="label">Monto objetivo</span>
        <AmountInput value={target} onChange={setTarget} />
      </div>
      <label className="block">
        <span className="label">Fecha límite (opcional)</span>
        <input type="date" className="field" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>Guardar</button>
      {goal && (
        <button type="button" className="btn w-full text-red-600" onClick={remove}>
          <Icon name="trash" className="size-4" /> Eliminar meta
        </button>
      )}
    </form>
  );
}

function MoveForm({ move, data, onSaved }: { move: Move; data: SavingsData; onSaved: () => void }) {
  const { month } = useApp();
  // Los aportes y retiros se registran en el mes que estás viendo (si está abierto); por defecto, el actual.
  const target = month <= currentMonth() ? month : currentMonth();
  const places = [{ id: null as string | null, name: "Ahorro libre", balance: data.free }, ...data.goals.map((g) => ({ id: g.id as string | null, name: g.name, balance: g.balance }))];
  const [amount, setAmount] = useState(0);
  const [goalId, setGoalId] = useState<string | null>(move.goalId ?? null);
  const [toId, setToId] = useState<string | null>(places.find((p) => p.id !== (move.goalId ?? null))?.id ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nameOf = (id: string | null) => places.find((p) => p.id === id)?.name ?? "";
  const idOf = (name: string) => places.find((p) => p.name === name)?.id ?? null;
  const source = places.find((p) => p.id === goalId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
    setBusy(true);
    setError("");
    try {
      const body =
        move.type === "transfer"
          ? { type: "transfer", amount, fromGoalId: goalId, toGoalId: toId }
          : { type: move.type, amount, month: target, goalId };
      await api.post("/savings/move", body);
      toast("success", move.type === "transfer" ? "Traspaso hecho" : move.type === "withdraw" ? "Retiro registrado" : "Aporte al ahorro registrado");
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      <div>
        <span className="label">{move.type === "deposit" ? "Destino" : "Desde"}</span>
        <Chips options={places.map((p) => p.name)} value={nameOf(goalId)} onChange={(n) => setGoalId(idOf(n))} />
        {move.type !== "deposit" && source && (
          <p className="mt-2 text-xs text-zinc-500">Disponible ahí: <Money value={source.balance} /></p>
        )}
      </div>
      {move.type === "transfer" && (
        <div>
          <span className="label">Hacia</span>
          <Chips options={places.filter((p) => p.id !== goalId).map((p) => p.name)} value={nameOf(toId)} onChange={(n) => setToId(idOf(n))} />
        </div>
      )}
      {move.type !== "transfer" && (
        <p className="text-center text-xs text-zinc-500">
          {move.type === "deposit" ? "Se descuenta del Disponible de " : "Vuelve al Disponible de "}
          {monthLabel(target).toLowerCase()}.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>{busy ? "Guardando…" : "Confirmar"}</button>
    </form>
  );
}
