import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { biometricLabel, canUseBiometrics, registerPasskey } from "../lib/passkeys";
import type { Summary } from "../lib/types";
import { ErrorText, Icon, Money, useAsync } from "../components/ui";

export function Home() {
  const { month, user } = useApp();
  const { data, error } = useAsync(() => api.get<Summary>("/summary", { params: { month } }).then((r) => r.data), [month]);

  return (
    <div className="space-y-4">
      <BiometricBanner />
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>

      <section className="px-1 pt-4 pb-2">
        <p className="text-sm text-zinc-500">{user?.name ? `Hola, ${user.name.split(" ")[0]}. ` : ""}Disponible para gastar</p>
        <Money value={data?.available ?? 0} className={`mt-1 block text-5xl font-semibold tracking-tight ${data && data.available < 0 ? "text-red-600" : ""}`} />
        {data && data.income === 0 && (
          <Link to="/ingresos" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            Registra tu estipendio del mes <Icon name="right" className="size-4" />
          </Link>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/ingresos" className="card p-4">
          <p className="text-xs text-zinc-500">Ingresos</p>
          <Money value={data?.income ?? 0} className="mt-1 block text-lg font-semibold" />
          <p className="mt-0.5 text-xs text-zinc-400">{data?.incomeCount ?? 0} registro(s)</p>
        </Link>
        <Link to="/gastos" className="card p-4">
          <p className="text-xs text-zinc-500">Gastos</p>
          <Money value={data?.spent ?? 0} className="mt-1 block text-lg font-semibold" />
          <p className="mt-0.5 text-xs text-zinc-400">{data?.expenseCount ?? 0} registro(s)</p>
        </Link>
      </div>

      <Link to="/ingresos" className="card block p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Diezmo del mes</p>
          {data && data.tithe.pending > 0 ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Pendiente</span>
          ) : data && data.tithe.total > 0 ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Al día</span>
          ) : null}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div><p className="text-xs text-zinc-500">Separado</p><Money value={data?.tithe.total ?? 0} className="font-medium" /></div>
          <div><p className="text-xs text-zinc-500">Pagado</p><Money value={data?.tithe.paid ?? 0} className="font-medium" /></div>
          <div><p className="text-xs text-zinc-500">Por pagar</p><Money value={data?.tithe.pending ?? 0} className="font-medium" /></div>
        </div>
        {data && data.tithe.total > 0 && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (data.tithe.paid / data.tithe.total) * 100)}%` }} />
          </div>
        )}
      </Link>

      {data && data.byCategory.length > 0 && (
        <section className="card p-4">
          <p className="mb-3 text-sm font-medium">Gastos por categoría</p>
          <ul className="space-y-3">
            {data.byCategory.map((c) => (
              <li key={c.category}>
                <div className="flex justify-between text-sm">
                  <span>{c.category}</span>
                  <Money value={c.amount} className="text-zinc-600 dark:text-zinc-300" />
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-full rounded-full bg-zinc-800 dark:bg-zinc-300" style={{ width: `${(c.amount / data.spent) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function BiometricBanner() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (localStorage.getItem("finanzas.bioDismissed")) return;
    (async () => {
      if (!(await canUseBiometrics())) return;
      const { data } = await api.get("/passkeys");
      setShow(data.passkeys.length === 0);
    })().catch(() => {});
  }, []);
  if (!show) return null;
  return (
    <div className="card flex items-start gap-3 p-4">
      <Icon name="face" className="mt-0.5 size-6 shrink-0" />
      <div className="flex-1">
        <p className="text-sm font-medium">Activa {biometricLabel()}</p>
        <p className="text-sm text-zinc-500">La próxima vez entra sin escribir tu contraseña.</p>
        {msg && <p className="mt-1 text-sm text-red-600">{msg}</p>}
        <div className="mt-3 flex gap-2">
          <button
            className="btn btn-primary px-3 py-2 text-sm"
            onClick={() => registerPasskey().then(() => setShow(false)).catch((e) => setMsg(errorMessage(e)))}
          >
            Activar
          </button>
          <button className="btn btn-ghost px-3 py-2 text-sm" onClick={() => { localStorage.setItem("finanzas.bioDismissed", "1"); setShow(false); }}>
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
