import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { biometricLabel, canUseBiometrics, registerPasskey } from "../lib/passkeys";
import { faceIdEnabled, isNative } from "../lib/native";
import type { SummaryV2 } from "../lib/types";
import { currentMonth, monthLabel } from "../lib/dates";
import { AffordSheet } from "../components/Afford";
import { PendingPayments } from "../components/PendingPayments";
import { AnimatedMoney, ErrorText, Icon, Money, useAsync } from "../components/ui";
import { CloseMonthSheet } from "../components/CloseMonth";
import { notifyChanged } from "../components/Alerts";
import { MonthChart, TodayAllowance, TopCategories, Upcoming, WeeklyShopping, useHomeData } from "../components/HomeBlocks";

export function Home() {
  const { month, user } = useApp();
  const { data, error, reload } = useAsync(() => api.get<SummaryV2>("/summary", { params: { month } }).then((r) => r.data), [month]);
  const home = useHomeData(month);
  const [closing, setClosing] = useState<string | null>(null);
  const [afford, setAfford] = useState(false);
  const [reopenError, setReopenError] = useState("");
  const refresh = () => {
    reload();
    home.reload();
    notifyChanged(); // la campanita recalcula sus avisos
  };
  useEffect(() => {
    const again = () => {
      reload();
      home.reload();
    };
    window.addEventListener("finanzas:changed", again);
    return () => window.removeEventListener("finanzas:changed", again);
  }, [reload, home]);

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
      <PendingPayments />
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
        <AnimatedMoney value={data?.available ?? 0} className={`mt-1 block text-5xl font-semibold tracking-tight ${data && data.available < 0 ? "text-red-600" : ""}`} />
        {data && home.data && <TodayAllowance summary={data} data={home.data} />}
        {data && data.income > 0 && month === currentMonth() && !data.closed && (
          <button className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-sm font-medium dark:bg-zinc-800" onClick={() => setAfford(true)}>
            <Icon name="sparkle" className="size-4 text-amber-500" /> ¿Me lo puedo permitir?
          </button>
        )}
        {data && data.income === 0 && (
          <Link to="/ingresos" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            Registra tu estipendio del mes <Icon name="right" className="size-4" />
          </Link>
        )}
      </section>

      {home.data && (
        <>
          <WeeklyShopping data={home.data} />
          <MonthChart data={home.data} />
          <TopCategories data={home.data} />
          <Upcoming data={home.data} />
        </>
      )}

      <div className="grid grid-cols-3 gap-2">
        <Link to="/ingresos" className="card p-3">
          <p className="text-xs text-zinc-500">Ingresos</p>
          <Money value={data?.income ?? 0} className="mt-1 block text-sm font-semibold" />
        </Link>
        <Link to="/gastos" className="card p-3">
          <p className="text-xs text-zinc-500">Gastos</p>
          <Money value={data?.spent ?? 0} className="mt-1 block text-sm font-semibold" />
        </Link>
        <Link to="/ahorro" className="card p-3">
          <p className="text-xs text-zinc-500">Ahorro</p>
          <Money value={data?.savingsTotal ?? 0} className="mt-1 block text-sm font-semibold text-emerald-600" />
        </Link>
      </div>

      {data && (data.incomeCount > 0 || data.expenseCount > 0) && (
        <Link to={`/resumen/${month}`} className="card flex items-center justify-between p-4">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Icon name="sparkle" className="size-5 text-amber-500" /> Resumen de {monthLabel(month).split(" ")[0].toLowerCase()}
          </span>
          <Icon name="right" className="size-4 text-zinc-400" />
        </Link>
      )}

      {!data?.closed && data && (data.incomeCount > 0 || data.expenseCount > 0) && (
        <button className="w-full py-2 text-center text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white" onClick={() => setClosing(month)}>
          Cerrar {monthLabel(month).toLowerCase()}…
        </button>
      )}

      <AffordSheet open={afford} onClose={() => setAfford(false)} />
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
