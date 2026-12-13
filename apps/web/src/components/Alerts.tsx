import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import type { Alert } from "../lib/types";
import { CloseMonthSheet } from "./CloseMonth";
import { Icon, Money, Sheet, useAsync } from "./ui";

const levelStyles = {
  danger: "bg-red-50 text-red-900 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  warning: "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900",
  info: "bg-white text-zinc-900 ring-zinc-200/70 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-800",
};

/** Avisa a las pantallas que deben recargar sus datos (p. ej. tras cerrar un mes desde la campanita). */
export const notifyChanged = () => window.dispatchEvent(new Event("finanzas:changed"));

/** Campanita de la barra superior: cuántos avisos hay y, al tocarla, la lista. */
export function AlertsBell() {
  const { month } = useApp();
  const { pathname } = useLocation();
  const alerts = useAsync(() => api.get<{ alerts: Alert[] }>("/alerts", { params: { month } }).then((r) => r.data.alerts), [month, pathname]);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState<string | null>(null);

  useEffect(() => {
    const reload = () => alerts.reload();
    window.addEventListener("finanzas:changed", reload);
    return () => window.removeEventListener("finanzas:changed", reload);
  }, [alerts]);

  const list = alerts.data ?? [];
  const todo = list.filter((a) => a.kind === "action");
  const info = list.filter((a) => a.kind !== "action");
  const urgent = todo.some((a) => a.level === "danger") ? "bg-red-500" : todo.some((a) => a.level === "warning") ? "bg-amber-500" : "bg-zinc-500";
  const card = (a: Alert) => (
    <li key={a.id}>
      <AlertCard alert={a} onNavigate={() => setOpen(false)} onClose={(m) => { setOpen(false); setClosing(m); }} />
    </li>
  );

  return (
    <>
      <button
        className="relative rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
        onClick={() => { alerts.reload(); setOpen(true); }}
        aria-label={todo.length ? `${todo.length} avisos por atender` : "Avisos"}
      >
        <Icon name="bell" />
        {todo.length > 0 ? (
          <span className={`absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold text-white ${urgent}`}>
            {todo.length}
          </span>
        ) : info.length > 0 ? (
          <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-zinc-400" />
        ) : null}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Avisos">
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">Todo en orden: no tienes avisos.</p>
        ) : (
          <div className="space-y-5">
            {todo.length > 0 ? (
              <section className="space-y-2">
                <h3 className="label">Requiere acción</h3>
                <ul className="space-y-2">{todo.map(card)}</ul>
              </section>
            ) : (
              <p className="rounded-2xl bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                Nada pendiente: vas bien este mes.
              </p>
            )}
            {info.length > 0 && (
              <section className="space-y-2">
                <h3 className="label">Para saber</h3>
                <ul className="space-y-2">{info.map(card)}</ul>
              </section>
            )}
          </div>
        )}
      </Sheet>
      <CloseMonthSheet
        month={closing}
        onClose={() => setClosing(null)}
        onDone={() => { setClosing(null); notifyChanged(); }}
      />
    </>
  );
}

/** Texto con {clave} reemplazado por importes con formato de moneda. */
function AlertText({ text, money }: { text: string; money?: Record<string, number> }) {
  const parts = text.split(/\{(\w+)\}/);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 && money?.[p] !== undefined ? <Money key={i} value={money[p]} className="font-semibold" /> : p))}
    </>
  );
}

function AlertCard({ alert, onClose, onNavigate }: { alert: Alert; onClose: (month: string) => void; onNavigate: () => void }) {
  const body = (
    <div className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 ring-1 ${levelStyles[alert.level]}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium">{alert.title}</p>
        <p className="mt-0.5 text-xs opacity-75"><AlertText text={alert.text} money={alert.money} /></p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {alert.amount !== undefined && <Money value={alert.amount} className="text-sm font-semibold" />}
        {alert.cta && <span className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white dark:bg-white dark:text-zinc-900">{alert.cta}</span>}
      </div>
    </div>
  );
  if (alert.action) return <button className="block w-full text-left" onClick={() => onClose(alert.action!.month)}>{body}</button>;
  if (alert.link) return <Link to={alert.link} state={alert.state} className="block" onClick={onNavigate}>{body}</Link>;
  return body;
}
