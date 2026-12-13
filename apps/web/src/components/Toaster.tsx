import { useEffect, useState } from "react";
import { onToast, type Toast } from "../lib/feedback";
import { Icon } from "./ui";

/** Muestra los avisos de toast() arriba de la pantalla, con una animación de entrada y salida. */
export function Toaster() {
  const [items, setItems] = useState<(Toast & { leaving?: boolean })[]>([]);
  useEffect(
    () =>
      onToast((t) => {
        setItems((list) => [...list.slice(-2), t]);
        setTimeout(() => setItems((list) => list.map((x) => (x.id === t.id ? { ...x, leaving: true } : x))), 2200);
        setTimeout(() => setItems((list) => list.filter((x) => x.id !== t.id)), 2600);
      }),
    [],
  );
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`flex w-full max-w-sm items-center gap-3 rounded-2xl bg-zinc-900/95 px-4 py-3 text-white shadow-lg backdrop-blur dark:bg-white/95 dark:text-zinc-900 ${t.leaving ? "animate-toast-out" : "animate-toast-in"}`}
        >
          <span className={`grid size-7 shrink-0 place-items-center rounded-full ${t.kind === "warning" ? "bg-amber-500" : t.kind === "success" ? "bg-emerald-500" : "bg-zinc-500"} text-white animate-pop`}>
            <Icon name={t.kind === "warning" ? "bell" : "check"} className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{t.title}</p>
            {t.text && <p className="truncate text-xs opacity-70">{t.text}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
