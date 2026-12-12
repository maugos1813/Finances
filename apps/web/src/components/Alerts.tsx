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
  const urgent = list.some((a) => a.level === "danger") ? "bg-red-500" : list.some((a) => a.level === "warning") ? "bg-amber-500" : "bg-zinc-400";

  return (
    <>
      <button
        className="relative rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
        onClick={() => { alerts.reload(); setOpen(true); }}
        aria-label={list.length ? `${list.length} avisos` : "Avisos"}
      >
        <Icon name="bell" />
        {list.length > 0 && (
          <span className={`absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold text-white ${urgent}`}>
            {list.length}
          </span>
        )}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Avisos">
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">Todo en orden: no tienes avisos.</p>
        ) : (
          <ul className="space-y-2">
            {list.map((a) => (
              <li key={a.id}>
                <AlertCard alert={a} onNavigate={() => setOpen(false)} onClose={(m) => { setOpen(false); setClosing(m); }} />
              </li>
            ))}
          </ul>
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

function AlertCard({ alert, onClose, onNavigate }: { alert: Alert; onClose: (month: string) => void; onNavigate: () => void }) {
  const body = (
    <div className={`flex items-start justify-between gap-3 rounded-2xl p-3.5 ring-1 ${levelStyles[alert.level]}`}>
      <div>
        <p className="text-sm font-medium">{alert.title}</p>
        <p className="text-xs opacity-75">{alert.text}</p>
      </div>
      {alert.amount !== undefined && <Money value={alert.amount} className="shrink-0 text-sm font-semibold" />}
      {alert.action && <span className="shrink-0 rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white dark:bg-white dark:text-zinc-900">Cerrar</span>}
    </div>
  );
  if (alert.action) return <button className="block w-full text-left" onClick={() => onClose(alert.action!.month)}>{body}</button>;
  if (alert.link) return <Link to={alert.link} className="block" onClick={onNavigate}>{body}</Link>;
  return body;
}
