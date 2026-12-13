import { api } from "../lib/api";
import { monthLabel } from "../lib/dates";
import { Icon, Money, useAsync } from "./ui";

export type Recap = {
  month: string; closed: boolean; income: number; available: number;
  gave: { tithe: number; offerings: number }; saved: number;
  budgets: { kept: number; total: number };
  best: { category: string; left: number } | null;
  streak: number; longest: number;
};

/** Repaso del mes cerrado: lo que diste, lo que ahorraste, presupuestos cumplidos y tu racha. */
export function MonthRecap({ month, fresh = false }: { month: string; fresh?: boolean }) {
  const { data, error } = useAsync(() => api.get<Recap>(`/months/${month}/recap`).then((r) => r.data), [month]);
  if (error) return null;
  if (!data) return <div className="h-64" />;
  const name = monthLabel(month).split(" ")[0];
  const gave = data.gave.tithe + data.gave.offerings;
  const inOrder = data.available >= 0;
  const share = data.income > 0 && gave > 0 ? Math.round((gave / data.income) * 100) : null;

  return (
    <section className={`card overflow-hidden p-5 ${fresh ? "animate-fade-in" : ""}`}>
      <p className="text-xs font-medium tracking-wide text-zinc-400 uppercase">{fresh ? "Mes cerrado" : "Tu cierre"}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">
        {inOrder ? `${name} cerrado en orden` : `${name} cerrado`}
      </p>
      <p className="text-sm text-zinc-500">
        {inOrder ? <>Te sobró <Money value={data.available} className="font-medium text-emerald-600" /></> : <>Te faltó <Money value={-data.available} className="font-medium text-red-600" /></>}
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
          <p className="text-xs text-zinc-500">Diste</p>
          <Money value={gave} className="mt-0.5 block font-semibold" />
          {share !== null && <p className="text-[11px] text-zinc-400">{share} % de lo que entró</p>}
        </div>
        <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
          <p className="text-xs text-zinc-500">Ahorraste</p>
          <Money value={data.saved} className="mt-0.5 block font-semibold text-emerald-600" />
        </div>
        <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
          <p className="text-xs text-zinc-500">Presupuestos</p>
          <p className="mt-0.5 font-semibold">{data.budgets.total ? `${data.budgets.kept} de ${data.budgets.total}` : "—"}</p>
          {data.budgets.total > 0 && <p className="text-[11px] text-zinc-400">cumplidos</p>}
        </div>
      </div>

      <div className={`mt-4 flex items-center gap-3 rounded-xl p-3 ${data.streak > 0 ? "bg-amber-50 dark:bg-amber-950/40" : "bg-zinc-50 dark:bg-zinc-900"}`}>
        <Icon name="flame" className={`size-7 shrink-0 ${data.streak > 0 ? "text-amber-500" : "text-zinc-400"}`} />
        <div className="text-sm">
          {data.streak > 0 ? (
            <>
              <p className="font-semibold">{data.streak === 1 ? "1 mes en orden" : `${data.streak} meses seguidos en orden`}</p>
              <p className="text-zinc-500">
                {data.streak === 1 ? "Empieza tu racha: cierra el próximo sin déficit para sumar." : data.streak >= data.longest ? "Es tu mejor racha hasta ahora." : `Tu mejor racha fue de ${data.longest} meses.`}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold">Racha en pausa</p>
              <p className="text-zinc-500">Cerrar sin déficit el próximo mes empieza una racha nueva.</p>
            </>
          )}
        </div>
      </div>

      {data.best && (
        <p className="mt-3 text-sm text-zinc-500">
          Donde mejor te fue: <span className="font-medium text-zinc-900 dark:text-white">{data.best.category}</span>, te sobró el {data.best.left} % del presupuesto.
        </p>
      )}
    </section>
  );
}
