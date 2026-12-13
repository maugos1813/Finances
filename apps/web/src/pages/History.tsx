import { useState } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { openReceipt, shareYearCsv } from "../lib/files";
import { isNative } from "../lib/native";
import { monthLabel, shortDate } from "../lib/dates";
import type { History as HistoryData } from "../lib/types";
import { ErrorText, Icon, Money, useAsync } from "../components/ui";

export function History() {
  const [year, setYear] = useState(new Date().getFullYear());
  const { data, error } = useAsync(() => api.get<HistoryData>("/history", { params: { year } }).then((r) => r.data), [year]);
  const t = data?.totals;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1 pt-2">
        <h1 className="text-2xl font-semibold tracking-tight">Historial {year}</h1>
        <div className="flex print:hidden">
          <button className="rounded-full p-2 text-zinc-500" onClick={() => setYear(year - 1)} aria-label="Año anterior"><Icon name="left" /></button>
          <button className="rounded-full p-2 text-zinc-500" onClick={() => setYear(year + 1)} aria-label="Año siguiente"><Icon name="right" /></button>
        </div>
      </div>
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>

      {isNative ? (
        <button className="btn btn-ghost w-full py-2.5 text-sm" onClick={() => shareYearCsv(year).catch(() => {})}>
          <Icon name="download" className="size-4" /> Exportar a Excel (CSV)
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2 print:hidden">
          <a className="btn btn-ghost py-2.5 text-sm" href={`/api/export?year=${year}`} download>
            <Icon name="download" className="size-4" /> Excel (CSV)
          </a>
          <button className="btn btn-ghost py-2.5 text-sm" onClick={() => window.print()}>
            <Icon name="printer" className="size-4" /> PDF / Imprimir
          </button>
        </div>
      )}

      {t && (
        <section className="card grid grid-cols-2 gap-3 p-4 text-sm">
          <div><p className="text-xs text-zinc-500">Ingresos</p><Money value={t.income} className="font-semibold" /></div>
          <div><p className="text-xs text-zinc-500">Gastos</p><Money value={t.spent} className="font-semibold" /></div>
          <div><p className="text-xs text-zinc-500">Diezmo</p><Money value={t.tithe.total} className="font-semibold" /></div>
          <div><p className="text-xs text-zinc-500">Ahorrado en el año</p><Money value={t.saved} className="font-semibold" /></div>
        </section>
      )}

      {data && data.months.length === 0 && <p className="px-1 text-sm text-zinc-500">Sin movimientos en {year}.</p>}

      {data && data.months.length > 0 && (
        <section>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Mes a mes</p>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.months.map((m) => (
              <li key={m.month}>
                <Link to={`/resumen/${m.month}`} className="block px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-medium">
                    {monthLabel(m.month).split(" ")[0]}
                    {m.closed && <Icon name="lock" className="ml-1.5 inline size-3 text-zinc-400" />}
                  </p>
                  <Money value={m.available} className={`text-sm font-semibold ${m.available < 0 ? "text-red-600" : ""}`} />
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Ingresos <Money value={m.income} /> · Diezmo <Money value={m.diezmo.total} /> · Otros gastos{" "}
                  <Money value={m.spent - (m.diezmo.total - m.tithe.total)} />
                  {m.saved !== 0 && <> · Ahorro <Money value={m.saved} /></>}
                </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && data.byCategory.length > 0 && (
        <section className="card p-4">
          <p className="mb-3 text-sm font-medium">Gastos del año por categoría</p>
          <ul className="space-y-2 text-sm">
            {data.byCategory.map((c) => (
              <li key={c.category} className="flex justify-between">
                <span>{c.category}</span>
                <span className="text-zinc-500"><Money value={c.amount} /> · {Math.round((c.amount / (t?.spent || 1)) * 100)}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && data.tithes.length > 0 && t && (
        <section>
          <p className="mb-1.5 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Diezmos del año</p>
          <div className="card mb-2 grid grid-cols-3 gap-2 p-4 text-sm">
            <div><p className="text-xs text-zinc-500">Total</p><Money value={t.tithe.total} className="font-medium" /></div>
            <div><p className="text-xs text-zinc-500">Pagado</p><Money value={t.tithe.paid} className="font-medium text-emerald-600" /></div>
            <div><p className="text-xs text-zinc-500">Pendiente</p><Money value={t.tithe.pending} className="font-medium" /></div>
          </div>
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.tithes.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm">
                    {x.source}
                    {x.kind === "AJUSTE" && <span className="text-zinc-500"> · ajuste</span>}
                    {x.kind !== "GASTO" && <span className="text-zinc-500"> · separado automático</span>}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {shortDate(x.date)} · {x.amount < 0 ? "saldo a favor" : x.paid ? `pagado${x.paidAt ? ` el ${shortDate(x.paidAt)}` : ""}` : "pendiente"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {x.hasReceipt && (
                    <button onClick={() => openReceipt(`/${x.type === "expense" ? "expenses" : "tithes"}/${x.id}`).catch(() => {})} className="text-xs text-zinc-500 underline print:hidden">
                      comprobante
                    </button>
                  )}
                  <Money value={x.amount} className="text-sm font-medium" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
