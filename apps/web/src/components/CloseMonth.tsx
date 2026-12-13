import { useState } from "react";
import { api, errorMessage } from "../lib/api";
import { monthLabel, shiftMonth } from "../lib/dates";
import type { SummaryV2 } from "../lib/types";
import { ErrorText, Money, Sheet, useAsync } from "./ui";
import { MonthRecap } from "./MonthRecap";
import { haptic } from "../lib/feedback";

type Action = "CARRY" | "SAVE" | "NONE";

/** Resumen del mes y qué hacer con lo que sobró. */
export function CloseMonthSheet({ month, onClose, onDone }: { month: string | null; onClose: () => void; onDone: () => void }) {
  // Tras cerrar se muestra el repaso del mes; al salir de la hoja se refresca la pantalla
  const [finished, setFinished] = useState<string | null>(null);
  const done = finished !== null && finished === month;
  return (
    <Sheet open={month !== null} onClose={done ? () => { setFinished(null); onDone(); } : onClose} title={month ? (done ? "Tu mes en resumen" : `Cerrar ${monthLabel(month).toLowerCase()}`) : ""}>
      {month && done && (
        <div className="space-y-4">
          <MonthRecap month={month} fresh />
          <button className="btn btn-primary w-full py-3.5" onClick={() => { setFinished(null); onDone(); }}>Listo</button>
        </div>
      )}
      {month && !done && <CloseBody key={month} month={month} onDone={() => { haptic("success"); setFinished(month); }} />}
    </Sheet>
  );
}

function CloseBody({ month, onDone }: { month: string; onDone: () => void }) {
  const { data } = useAsync(() => api.get<SummaryV2>("/summary", { params: { month } }).then((r) => r.data), [month]);
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = monthLabel(shiftMonth(month, 1)).split(" ")[0].toLowerCase();

  async function confirm() {
    if (!action) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/months/${month}/close`, { action });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  if (!data) return <div className="h-48" />;
  const left = data.available;
  const options: { value: Action; title: string; text: string; disabled?: boolean }[] = [
    {
      value: "CARRY",
      title: left >= 0 ? `Pasar a ${next}` : `Descontar en ${next}`,
      text: left >= 0 ? "Se suma como saldo inicial (sin diezmo, ya se separó)." : "El déficit se registra como gasto del mes siguiente.",
    },
    { value: "SAVE", title: "Enviar a ahorro", text: "Se suma a tu ahorro acumulado.", disabled: left <= 0 },
    { value: "NONE", title: "Solo cerrar", text: "No mover el saldo." },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><p className="text-xs text-zinc-500">Ingresos</p><Money value={data.income} className="font-medium" /></div>
        <div><p className="text-xs text-zinc-500">Diezmo</p><Money value={data.diezmo.total} className="font-medium" /></div>
        {/* spent ya incluye los gastos "Diezmo"; aquí se muestran aparte */}
        <div><p className="text-xs text-zinc-500">Otros gastos</p><Money value={data.spent - (data.diezmo.total - data.tithe.total)} className="font-medium" /></div>
        {data.saved !== 0 && <div><p className="text-xs text-zinc-500">Ahorrado en el mes</p><Money value={data.saved} className="font-medium" /></div>}
        <div>
          <p className="text-xs text-zinc-500">{left >= 0 ? "Sobró" : "Faltó"}</p>
          <Money value={Math.abs(left)} className={`font-semibold ${left < 0 ? "text-red-600" : "text-emerald-600"}`} />
        </div>
      </div>
      {data.diezmo.pending > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
          Tienes <Money value={data.diezmo.pending} /> de diezmo sin marcar como pagado. Puedes marcarlo igual después de cerrar.
        </p>
      )}
      <div className="space-y-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={o.disabled}
            onClick={() => setAction(o.value)}
            className={`w-full rounded-xl p-3 text-left ring-1 transition disabled:opacity-40 ${
              action === o.value ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900" : "ring-zinc-200 dark:ring-zinc-800"
            }`}
          >
            <p className="text-sm font-medium">{o.title}</p>
            <p className={`text-xs ${action === o.value ? "opacity-70" : "text-zinc-500"}`}>{o.text}</p>
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-500">Al cerrar, los ingresos y gastos de este mes quedan en solo lectura. Puedes reabrirlo cuando quieras.</p>
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={!action || busy} onClick={confirm}>
        {busy ? "Cerrando…" : "Cerrar mes"}
      </button>
    </div>
  );
}
