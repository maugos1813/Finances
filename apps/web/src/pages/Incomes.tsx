import { useRef, useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { openReceipt } from "../lib/files";
import { useApp } from "../lib/app";
import { defaultDateFor, isoDay, shortDate } from "../lib/dates";
import { compressImage } from "../lib/image";
import { calcTithe, formatPercent } from "../lib/money";
import type { Income, Tithe } from "../lib/types";
import { AmountInput, Chips, ClosedBanner, Empty, ErrorText, Fab, Icon, Money, Sheet, useAsync } from "../components/ui";
import { useMonthClosed } from "../lib/useMonthClosed";

const SOURCES = ["Estipendio", "Ingreso extra", "Regalo", "Reembolso"];

export function Incomes() {
  const { month } = useApp();
  const { data, error, reload } = useAsync(() => api.get<{ incomes: Income[] }>("/incomes", { params: { month } }).then((r) => r.data.incomes), [month]);
  const [editing, setEditing] = useState<Income | "new" | null>(null);
  const closed = useMonthClosed();

  return (
    <div className="space-y-3">
      <h1 className="px-1 pt-2 text-2xl font-semibold tracking-tight">Ingresos</h1>
      {closed && <ClosedBanner />}
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>
      {data?.length === 0 && <Empty title="Aún no registras ingresos este mes" text="Agrega tu estipendio y separaremos el diezmo automáticamente." />}
      {data?.map((income) => (
        <IncomeCard key={income.id} income={income} onEdit={closed || income.closeId ? undefined : () => setEditing(income)} onChange={reload} />
      ))}

      {!closed && <Fab label="Ingreso" onClick={() => setEditing("new")} />}
      <IncomeForm
        income={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
    </div>
  );
}

function IncomeCard({ income, onEdit, onChange }: { income: Income; onEdit?: () => void; onChange: () => void }) {
  return (
    <article className="card overflow-hidden">
      <button onClick={onEdit} disabled={!onEdit} className="flex w-full items-start justify-between p-4 text-left">
        <div>
          <p className="font-medium">
            {income.source}
            {income.closeId && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 align-middle text-[11px] font-normal text-zinc-500 dark:bg-zinc-800">Traspaso</span>}
          </p>
          <p className="text-sm text-zinc-500">
            {shortDate(income.date)}
            {income.note ? ` · ${income.note}` : ""}
          </p>
        </div>
        <Money value={income.amount} className="text-lg font-semibold" />
      </button>
      {income.tithes.map((t) => <TitheRow key={t.id} tithe={t} rate={income.titheRate} onChange={onChange} />)}
    </article>
  );
}

function TitheRow({ tithe, rate, onChange }: { tithe: Tithe; rate: number; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const credit = tithe.amount < 0;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const togglePaid = () => run(() => api.patch(`/tithes/${tithe.id}`, { paid: !tithe.paid }));
  const upload = (file: File) =>
    run(async () => {
      const form = new FormData();
      form.append("file", await compressImage(file));
      await api.post(`/tithes/${tithe.id}/receipt`, form);
    });

  const label = credit ? "Saldo a favor (diezmo)" : tithe.kind === "AJUSTE" ? "Ajuste de diezmo" : `Diezmo ${formatPercent(rate)}`;

  return (
    <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
      <div className="flex items-center gap-3">
        {credit ? (
          <span className="size-6" />
        ) : (
          <button
            onClick={togglePaid}
            disabled={busy}
            role="checkbox"
            aria-checked={tithe.paid}
            aria-label={tithe.paid ? "Marcar como no pagado" : "Marcar como pagado"}
            className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
              tithe.paid ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 dark:border-zinc-600"
            }`}
          >
            {tithe.paid && <Icon name="check" className="size-4" />}
          </button>
        )}
        <div className="flex-1">
          <p className="text-sm">{label}</p>
          <p className="text-xs text-zinc-500">
            {credit ? "Pagaste de más; se descuenta de lo separado" : tithe.paid ? `Pagado${tithe.paidAt ? ` el ${shortDate(tithe.paidAt)}` : ""}` : "Pendiente"}
          </p>
        </div>
        <Money value={tithe.amount} className={`text-sm font-medium ${tithe.paid ? "text-zinc-400 line-through decoration-zinc-300" : ""}`} />
      </div>

      {!credit && (
        <div className="mt-2 flex gap-2 pl-9">
          {tithe.receiptKey ? (
            <>
              <button type="button" onClick={() => openReceipt(tithe.id).catch(() => {})} className="btn btn-ghost px-3 py-1.5 text-xs">
                <Icon name="file" className="size-4" /> Ver comprobante
              </button>
              <button className="btn btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
                Cambiar
              </button>
            </>
          ) : (
            <button className="btn btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Icon name="camera" className="size-4" /> {busy ? "Subiendo…" : "Adjuntar comprobante"}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
        </div>
      )}
      {error && <p className="mt-2 pl-9 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function IncomeForm({ income, onClose, onSaved }: { income: Income | "new" | null; onClose: () => void; onSaved: () => void }) {
  const { month, user } = useApp();
  const editing = income && income !== "new" ? income : null;
  return (
    <Sheet open={income !== null} onClose={onClose} title={editing ? "Editar ingreso" : "Nuevo ingreso"}>
      {income !== null && (
        <IncomeFormBody
          key={editing?.id ?? "new"}
          editing={editing}
          defaultDate={defaultDateFor(month)}
          rate={editing?.titheRate ?? user?.titheRate ?? 1000}
          onSaved={onSaved}
        />
      )}
    </Sheet>
  );
}

function IncomeFormBody({ editing, defaultDate, rate, onSaved }: { editing: Income | null; defaultDate: string; rate: number; onSaved: () => void }) {
  const [amount, setAmount] = useState(editing?.amount ?? 0);
  const [source, setSource] = useState(editing?.source ?? "Estipendio");
  const [date, setDate] = useState(editing ? isoDay(editing.date) : defaultDate);
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const hasPaid = editing?.tithes.some((t) => t.paid);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!amount) return setError("Ingresa un monto");
    setBusy(true);
    setError("");
    try {
      const body = { amount, source, date, note: note || null };
      if (editing) await api.patch(`/incomes/${editing.id}`, body);
      else await api.post("/incomes", body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    const warn = hasPaid ? "\n\nOjo: este ingreso tiene un diezmo marcado como pagado; también se borrará su registro y comprobante." : "";
    if (!confirm(`¿Eliminar este ingreso?${warn}`)) return;
    setBusy(true);
    try {
      await api.delete(`/incomes/${editing.id}`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <AmountInput value={amount} onChange={setAmount} autoFocus={!editing} />
      {amount > 0 && rate > 0 && (
        <p className="text-center text-sm text-zinc-500">
          {editing && hasPaid && amount !== editing.amount ? (
            "El diezmo ya pagado no cambia; la diferencia quedará como ajuste."
          ) : (
            <>
              Se separará <Money value={calcTithe(amount, rate)} className="font-medium text-zinc-900 dark:text-white" /> para diezmo ({formatPercent(rate)})
            </>
          )}
        </p>
      )}
      <div>
        <span className="label">Origen</span>
        <Chips options={SOURCES.includes(source) ? SOURCES : [...SOURCES, source]} value={source} onChange={setSource} />
        <input className="field mt-2" placeholder="Otro origen…" value={SOURCES.includes(source) ? "" : source} onChange={(e) => setSource(e.target.value || "Estipendio")} />
      </div>
      <label className="block">
        <span className="label">Fecha</span>
        <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label className="block">
        <span className="label">Nota (opcional)</span>
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {editing && (
        <button type="button" onClick={remove} disabled={busy} className="btn w-full text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
          <Icon name="trash" className="size-4" /> Eliminar ingreso
        </button>
      )}
    </form>
  );
}
