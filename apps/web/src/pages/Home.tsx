import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { biometricLabel, canUseBiometrics, registerPasskey } from "../lib/passkeys";
import { faceIdEnabled, isNative } from "../lib/native";
import type { Alert, SummaryV2 } from "../lib/types";
import { monthLabel } from "../lib/dates";
import { ErrorText, Icon, Money, useAsync } from "../components/ui";
import { CloseMonthSheet } from "../components/CloseMonth";

export function Home() {
  const { month, user } = useApp();
  const { data, error, reload } = useAsync(() => api.get<SummaryV2>("/summary", { params: { month } }).then((r) => r.data), [month]);
  const alerts = useAsync(() => api.get<{ alerts: Alert[] }>("/alerts", { params: { month } }).then((r) => r.data.alerts), [month]);
  const [closing, setClosing] = useState<string | null>(null);
  const [reopenError, setReopenError] = useState("");
  const refresh = () => {
    reload();
    alerts.reload();
  };

  async function reopen() {
    if (!confirm(`¿Reabrir ${monthLabel(month).toLowerCase()}? Se deshará el traspaso o ahorro que hiciste al cerrarlo.`)) return;
    setReopenError("");
    try {
      await api.delete(`/months/${month}/close`);
      refresh();
    } catch (e) {
      setReopenError(errorMessage(e));
    }
  }

  return (
    <div className="space-y-4">
      <BiometricBanner />
      <ErrorText>{error ? errorMessage(error) : null}</ErrorText>

      {data?.closed && (
        <div className="card flex items-center justify-between gap-3 p-3 pl-4">
          <div className="flex items-center gap-2 text-sm">
            <Icon name="lock" className="size-4 text-zinc-500" />
            <span>
              Mes cerrado ·{" "}
              {data.closed.action === "CARRY" ? "saldo pasado al mes siguiente" : data.closed.action === "SAVE" ? "sobrante enviado a ahorro" : "sin mover el saldo"}
            </span>
          </div>
          <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={reopen}>Reabrir</button>
        </div>
      )}
      <ErrorText>{reopenError}</ErrorText>

      <section className="px-1 pt-4 pb-2">
        <p className="text-sm text-zinc-500">{user?.name ? `Hola, ${user.name.split(" ")[0]}. ` : ""}Disponible para gastar</p>
        <Money value={data?.available ?? 0} className={`mt-1 block text-5xl font-semibold tracking-tight ${data && data.available < 0 ? "text-red-600" : ""}`} />
        {data && data.income === 0 && (
          <Link to="/ingresos" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            Registra tu estipendio del mes <Icon name="right" className="size-4" />
          </Link>
        )}
      </section>

      {alerts.data && alerts.data.length > 0 && (
        <ul className="space-y-2">
          {alerts.data.map((a) => (
            <li key={a.id}>
              <AlertCard alert={a} onClose={setClosing} />
            </li>
          ))}
        </ul>
      )}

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

      <Link to={data && data.diezmo.total > 0 ? "/gastos" : "/presupuesto"} className="card block p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Diezmo del mes</p>
          {data && data.diezmo.pending > 0 ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Pendiente</span>
          ) : data && data.diezmo.total > 0 ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Al día</span>
          ) : null}
        </div>
        {data && data.diezmo.total === 0 ? (
          <p className="mt-1 text-sm text-zinc-500">Créalo como gasto fijo con la categoría Diezmo (Presupuesto → Gastos fijos).</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div><p className="text-xs text-zinc-500">Total</p><Money value={data?.diezmo.total ?? 0} className="font-medium" /></div>
              <div><p className="text-xs text-zinc-500">Pagado</p><Money value={data?.diezmo.paid ?? 0} className="font-medium" /></div>
              <div><p className="text-xs text-zinc-500">Por pagar</p><Money value={data?.diezmo.pending ?? 0} className="font-medium" /></div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, ((data?.diezmo.paid ?? 0) / (data?.diezmo.total || 1)) * 100)}%` }} />
            </div>
          </>
        )}
      </Link>

      <Link to="/ahorro" className="card flex items-center justify-between p-4">
        <div>
          <p className="text-sm font-medium">Ahorro y metas</p>
          {data && data.saved !== 0 && (
            <p className="text-xs text-zinc-500">
              {data.saved > 0 ? "Apartaste " : "Retiraste "}
              <Money value={Math.abs(data.saved)} /> este mes
            </p>
          )}
        </div>
        <Money value={data?.savingsTotal ?? 0} className="font-semibold text-emerald-600" />
      </Link>

      {data && data.byCategory.length > 0 && (
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">Gastos por categoría</p>
            <Link to="/presupuesto" className="text-xs text-zinc-500">Ver presupuesto →</Link>
          </div>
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

      {!data?.closed && data && (data.incomeCount > 0 || data.expenseCount > 0) && (
        <button className="w-full py-2 text-center text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white" onClick={() => setClosing(month)}>
          Cerrar {monthLabel(month).toLowerCase()}…
        </button>
      )}

      <CloseMonthSheet
        month={closing}
        onClose={() => setClosing(null)}
        onDone={() => {
          setClosing(null);
          refresh();
        }}
      />
    </div>
  );
}

const levelStyles = {
  danger: "bg-red-50 text-red-900 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900",
  warning: "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900",
  info: "bg-white text-zinc-900 ring-zinc-200/70 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-800",
};

function AlertCard({ alert, onClose }: { alert: Alert; onClose: (month: string) => void }) {
  const body = (
    <div className={`flex items-start justify-between gap-3 rounded-2xl p-3.5 ring-1 ${levelStyles[alert.level]}`}>
      <div className="flex gap-2.5">
        <Icon name="bell" className="mt-0.5 size-4 shrink-0 opacity-60" />
        <div>
          <p className="text-sm font-medium">{alert.title}</p>
          <p className="text-xs opacity-75">{alert.text}</p>
        </div>
      </div>
      {alert.amount !== undefined && <Money value={alert.amount} className="shrink-0 text-sm font-semibold" />}
      {alert.action && <span className="shrink-0 rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white dark:bg-white dark:text-zinc-900">Cerrar</span>}
    </div>
  );
  if (alert.action) return <button className="block w-full text-left" onClick={() => onClose(alert.action!.month)}>{body}</button>;
  if (alert.link) return <Link to={alert.link} className="block">{body}</Link>;
  return body;
}

function BiometricBanner() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (localStorage.getItem("finanzas.bioDismissed")) return;
    (async () => {
      if (!(await canUseBiometrics())) return;
      if (isNative) return setShow(!faceIdEnabled());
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
