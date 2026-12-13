import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { shortDate } from "../lib/dates";
import { haptic } from "../lib/feedback";
import { biometricLabel, canUseBiometrics, registerPasskey, setPasskeyHint } from "../lib/passkeys";
import { getTheme, setTheme, type Theme } from "../lib/theme";
import { ErrorText, Icon, Sheet, useScrollLock } from "./ui";
import { CategoryManager } from "./Categories";
import { faceIdDeviceId, faceIdEnabled, forgetDevice, isNative, saveSession } from "../lib/native";

const CURRENCIES = ["CLP", "USD", "EUR", "MXN", "ARS", "COP", "PEN", "BRL"];
type Passkey = { id: string; deviceName: string | null; createdAt: string; lastUsedAt: string | null };
const THEMES: { value: Theme; label: string; icon: string }[] = [
  { value: "system", label: "Sistema", icon: "phone" },
  { value: "light", label: "Claro", icon: "sun" },
  { value: "dark", label: "Oscuro", icon: "moon" },
];

/** Panel lateral de la cuenta: perfil, moneda, Face ID, categorías, tema y cerrar sesión. */
export function AccountPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser, logout } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [currency, setCurrency] = useState(user?.currency ?? "CLP");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [bioAvailable, setBioAvailable] = useState(false);

  const [faceId, setFaceId] = useState(faceIdEnabled);
  const [deleting, setDeleting] = useState(false);
  const [managingCategories, setManagingCategories] = useState(false);
  const [theme, setThemeState] = useState(getTheme);
  useScrollLock(open);

  const loadPasskeys = () => api.get("/passkeys").then((r) => setPasskeys(r.data.passkeys));
  useEffect(() => {
    if (!open) return;
    setName(user?.name ?? "");
    setCurrency(user?.currency ?? "CLP");
    if (!isNative) loadPasskeys().catch(() => {});
    canUseBiometrics().then(setBioAvailable);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function chooseTheme(t: Theme) {
    setTheme(t);
    setThemeState(t);
    haptic("select");
  }

  async function save() {
    setError("");
    try {
      const { data } = await api.patch("/auth/me", { name: name || null, currency });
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

  async function toggleFaceId() {
    setError("");
    try {
      if (faceId) {
        const id = faceIdDeviceId();
        if (id) await api.delete(`/auth/devices/${id}`).catch(() => {});
        await forgetDevice();
        setFaceId(false);
      } else {
        await registerPasskey();
        setFaceId(true);
      }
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

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Cuenta">
      <div className="absolute inset-0 animate-fade-in bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm animate-drawer-in flex-col bg-zinc-50 shadow-2xl dark:bg-zinc-950">
        <div className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <img src="/icon.svg" alt="" className="size-10 rounded-xl ring-1 ring-zinc-200 dark:ring-zinc-700" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{user?.name || "Finanzas"}</p>
            <p className="truncate text-xs text-zinc-500">{user?.email}</p>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800" aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4">
          <p className="px-1 pt-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Configuración</p>
          <section className="card space-y-4 p-4">
            <label className="block">
              <span className="label">Nombre</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Moneda</span>
              <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <p className="text-xs text-zinc-500">Cambia la moneda antes de registrar montos.</p>
            <ErrorText>{error}</ErrorText>
            <button className="btn btn-primary w-full" onClick={save}>{saved ? <><Icon name="check" /> Guardado</> : "Guardar cambios"}</button>
          </section>

          <nav className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            <button type="button" onClick={() => setManagingCategories(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
              <Icon name="grid" className="size-5 text-zinc-500" />
              <div className="flex-1">
                <p className="text-sm font-medium">Categorías</p>
                <p className="text-xs text-zinc-500">Agrega, renombra o elimina</p>
              </div>
              <Icon name="right" className="size-4 text-zinc-400" />
            </button>
            <Link to="/historial" onClick={onClose} className="flex items-center gap-3 px-4 py-3.5">
              <Icon name="calendar" className="size-5 text-zinc-500" />
              <div className="flex-1">
                <p className="text-sm font-medium">Historial anual</p>
                <p className="text-xs text-zinc-500">Resumen del año, diezmos y exportar</p>
              </div>
              <Icon name="right" className="size-4 text-zinc-400" />
            </Link>
          </nav>

          {isNative ? (
            <section className="card flex items-center gap-3 p-4">
              <Icon name="face" className="size-6 shrink-0" />
              <div className="flex-1">
                <p className="font-medium">Entrar con {biometricLabel()}</p>
                <p className="text-sm text-zinc-500">{bioAvailable ? "Sin escribir tu contraseña en este iPhone." : `${biometricLabel()} no está configurado en este iPhone.`}</p>
              </div>
              <button
                role="switch"
                aria-checked={faceId}
                disabled={!bioAvailable && !faceId}
                onClick={toggleFaceId}
                className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-40 ${faceId ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
              >
                <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition ${faceId ? "left-[1.375rem]" : "left-0.5"}`} />
              </button>
            </section>
          ) : (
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
          )}

        </div>

        <div className="space-y-3 border-t border-zinc-200/70 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-zinc-800">
          <div>
            <p className="mb-2 px-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">Tema</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-200/60 p-1 dark:bg-zinc-800/80" role="radiogroup" aria-label="Tema">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  role="radio"
                  aria-checked={theme === t.value}
                  onClick={() => chooseTheme(t.value)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${theme === t.value ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white" : "text-zinc-500"}`}
                >
                  <Icon name={t.icon} className="size-4" /> {t.label}
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn-ghost w-full text-red-600" onClick={logout}>
            <Icon name="logout" className="size-4" /> Cerrar sesión
          </button>
          <div className="flex justify-center gap-4 text-xs text-zinc-400">
            <Link to="/privacidad" onClick={onClose} className="underline">Política de privacidad</Link>
            <button className="underline" onClick={() => setDeleting(true)}>Eliminar mi cuenta</button>
          </div>
        </div>
      </aside>

      <Sheet open={managingCategories} onClose={() => setManagingCategories(false)} title="Categorías">
        <CategoryManager />
      </Sheet>

      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Eliminar cuenta">
        {deleting && <DeleteAccount onDone={async () => { await forgetDevice(); await saveSession(null); setUser(null); }} />}
      </Sheet>
    </div>,
    document.body,
  );
}

function DeleteAccount({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.delete("/auth/me", { data: { password } });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-zinc-500">
        Se borran para siempre tu cuenta, ingresos, diezmos, comprobantes, gastos, presupuestos y ahorros. No se puede deshacer.
      </p>
      <input className="field" type="password" placeholder="Tu contraseña" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full bg-red-600 py-3.5 text-white" disabled={busy}>{busy ? "Eliminando…" : "Eliminar mi cuenta para siempre"}</button>
    </form>
  );
}
