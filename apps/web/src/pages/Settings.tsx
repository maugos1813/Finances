import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { shortDate } from "../lib/dates";
import { biometricLabel, canUseBiometrics, registerPasskey, setPasskeyHint } from "../lib/passkeys";
import { ErrorText, Icon } from "../components/ui";

const CURRENCIES = ["CLP", "USD", "EUR", "MXN", "ARS", "COP", "PEN", "BRL"];
type Passkey = { id: string; deviceName: string | null; createdAt: string; lastUsedAt: string | null };

export function Settings() {
  const { user, setUser, logout } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [currency, setCurrency] = useState(user?.currency ?? "CLP");
  const [rate, setRate] = useState(String((user?.titheRate ?? 1000) / 100));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [bioAvailable, setBioAvailable] = useState(false);

  const loadPasskeys = () => api.get("/passkeys").then((r) => setPasskeys(r.data.passkeys));
  useEffect(() => {
    loadPasskeys().catch(() => {});
    canUseBiometrics().then(setBioAvailable);
  }, []);

  async function save() {
    setError("");
    const pct = Number(rate.replace(",", "."));
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) return setError("El porcentaje debe estar entre 0 y 50");
    try {
      const { data } = await api.patch("/auth/me", { name: name || null, currency, titheRate: Math.round(pct * 100) });
      setUser(data.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function addPasskey() {
    setError("");
    try {
      await registerPasskey();
      await loadPasskeys();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function removePasskey(id: string) {
    if (!confirm("¿Quitar este dispositivo? Tendrás que entrar con contraseña en él.")) return;
    await api.delete(`/passkeys/${id}`);
    const { data } = await api.get("/passkeys");
    setPasskeys(data.passkeys);
    if (data.passkeys.length === 0) setPasskeyHint(false);
  }

  return (
    <div className="space-y-5">
      <h1 className="px-1 pt-2 text-2xl font-semibold tracking-tight">Más</h1>

      <nav className="card divide-y divide-zinc-100 dark:divide-zinc-800">
        {[
          { to: "/ahorro", icon: "piggy", title: "Ahorro y metas", text: "Aporta, retira y sigue tus metas" },
          { to: "/historial", icon: "calendar", title: "Historial anual", text: "Resumen del año, diezmos y exportar" },
        ].map((l) => (
          <Link key={l.to} to={l.to} className="flex items-center gap-3 px-4 py-3.5">
            <Icon name={l.icon} className="size-5 text-zinc-500" />
            <div className="flex-1">
              <p className="text-sm font-medium">{l.title}</p>
              <p className="text-xs text-zinc-500">{l.text}</p>
            </div>
            <Icon name="right" className="size-4 text-zinc-400" />
          </Link>
        ))}
      </nav>

      <p className="px-1 pt-2 text-xs font-medium tracking-wide text-zinc-400 uppercase">Ajustes</p>

      <section className="card space-y-4 p-4">
        <p className="text-sm text-zinc-500">{user?.email}</p>
        <label className="block">
          <span className="label">Nombre</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Moneda</span>
            <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Diezmo %</span>
            <input className="field num" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-zinc-500">El porcentaje solo aplica a ingresos nuevos; los anteriores conservan el suyo. Cambia la moneda antes de registrar montos.</p>
        <ErrorText>{error}</ErrorText>
        <button className="btn btn-primary w-full" onClick={save}>{saved ? <><Icon name="check" /> Guardado</> : "Guardar cambios"}</button>
      </section>

      <section className="card p-4">
        <p className="font-medium">{biometricLabel().replace(/^./, (c) => c.toUpperCase())}</p>
        <p className="mb-3 text-sm text-zinc-500">Entra sin contraseña desde tus dispositivos de confianza.</p>
        <ul className="mb-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {passkeys.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="text-sm">{p.deviceName ?? "Dispositivo"}</p>
                <p className="text-xs text-zinc-500">
                  Activado el {shortDate(p.createdAt)}
                  {p.lastUsedAt ? ` · último uso ${shortDate(p.lastUsedAt)}` : ""}
                </p>
              </div>
              <button className="rounded-full p-2 text-zinc-400 hover:text-red-600" onClick={() => removePasskey(p.id)} aria-label="Quitar">
                <Icon name="trash" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {bioAvailable ? (
          <button className="btn btn-ghost w-full" onClick={addPasskey}>
            <Icon name="face" /> Activar en este dispositivo
          </button>
        ) : (
          <p className="text-xs text-zinc-500">Este navegador no tiene Face ID / huella disponible.</p>
        )}
      </section>

      <button className="btn btn-ghost w-full text-red-600" onClick={logout}>Cerrar sesión</button>
    </div>
  );
}
