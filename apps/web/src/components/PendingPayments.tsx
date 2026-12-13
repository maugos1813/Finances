import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { App } from "@capacitor/app";
import { useApp } from "../lib/app";
import { shortDate } from "../lib/dates";
import { fractionDigits } from "../lib/money";
import { isNative } from "../lib/native";
import { expenseLinkState, parseAmount, quickLink, type PendingPayment } from "../lib/quickAdd";
import { Icon, Money } from "./ui";

/** Pagos que guardó la automatización y aún no anotaste: toca uno para registrarlo, o descártalo. */
export function PendingPayments() {
  const { user } = useApp();
  const navigate = useNavigate();
  const [items, setItems] = useState<PendingPayment[]>([]);
  const digits = fractionDigits(user?.currency ?? "EUR");

  const load = useCallback(() => {
    quickLink.payments().then((r) => setItems(r.payments ?? [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (!isNative) return;
    load();
    const changed = quickLink.addListener("payments", load);
    const resumed = App.addListener("appStateChange", ({ isActive }) => { if (isActive) load(); });
    return () => { for (const l of [changed, resumed]) void l.then((x) => x.remove()); };
  }, [load]);

  if (!items.length) return null;
  return (
    <section className="card p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon name="bolt" className="size-4 text-amber-500" /> {items.length === 1 ? "1 pago por anotar" : `${items.length} pagos por anotar`}
      </p>
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
        {[...items].reverse().map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-2">
            <button className="flex flex-1 items-center justify-between gap-3 text-left" onClick={() => navigate("/gastos", { state: expenseLinkState(p.url, digits) })}>
              <span className="min-w-0">
                <span className="block truncate text-sm">{p.comercio || "Pago"}</span>
                <span className="text-xs text-zinc-500">{p.fecha ? shortDate(p.fecha) : ""} · toca para anotarlo</span>
              </span>
              {parseAmount(p.importe, digits) > 0 ? <Money value={parseAmount(p.importe, digits)} className="shrink-0 text-sm font-medium" /> : <span className="text-sm text-zinc-400">{p.importe}</span>}
            </button>
            <button className="rounded-full p-1.5 text-zinc-400" aria-label="Descartar pago" onClick={() => quickLink.dismissPayment({ id: p.id }).then(load).catch(() => {})}>
              <Icon name="x" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
