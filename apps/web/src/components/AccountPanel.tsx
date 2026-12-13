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
import { quickLink, type NotificationStatus } from "../lib/quickAdd";
import { faceIdDeviceId, faceIdEnabled, forgetDevice, isNative, saveSession } from "../lib/native";

const CURRENCIES = ["CLP", "USD", "EUR", "MXN", "ARS", "COP", "PEN", "BRL"];
type Passkey = { id: string; deviceName: string | null; createdAt: string; lastUsedAt: string | null };
const THEMES: { value: Theme; label: string; icon: string }[] = [
  { value: "system", label: "Sistema", icon: "phone" },
  { value: "light", label: "Claro", icon: "sun" },
  { value: "dark", label: "Oscuro", icon: "moon" },
];

/** Fila del panel: icono, texto, valor opcional y flecha (o lo que se pase a la derecha). */
function Row({ icon, label, value, onClick, to, onNavigate, right }: {
  icon: string; label: string; value?: string; onClick?: () => void; to?: string; onNavigate?: () => void; right?: React.ReactNode;
}) {
  const inner = (
    <>
      <Icon name={icon} className="size-6 shrink-0 text-zinc-700 dark:text-zinc-300" />
      <span className="flex-1 text-[17px]">{label}</span>
      {value && <span className="text-[15px] text-zinc-500">{value}</span>}
      {right ?? <Icon name="right" className="size-4 text-zinc-400" />}
    </>
  );
  const cls = "flex w-full items-center gap-4 py-3.5 text-left";
  if (to) return <Link to={to} onClick={onNavigate} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

type Panel = "profile" | "currency" | "theme" | "privacy" | "passkeys" | "categories" | "delete" | "quick" | null;

/** Panel lateral de la cuenta: una lista simple; cada opción abre su propia hoja. */
export function AccountPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser, logout } = useApp();
  const [name, setName] = useState(user?.name ?? "");
  const [error, setError] = useState("");
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [faceId, setFaceId] = useState(faceIdEnabled);
  const [theme, setThemeState] = useState(getTheme);
  const [panel, setPanel] = useState<Panel>(null);
  useScrollLock(open);

  const loadPasskeys = () => api.get("/passkeys").then((r) => setPasskeys(r.data.passkeys));
  useEffect(() => {
    if (!open) return;
    setPanel(null);
    setError("");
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

  async function saveProfile(body: { name?: string | null; currency?: string }) {
    setError("");
    try {
      const { data } = await api.patch("/auth/me", body);
      setUser(data.user);
      haptic("success");
      setPanel(null);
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
      haptic("select");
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
  const display = user?.name || user?.email?.split("@")[0] || "Tú";
  const bio = biometricLabel().replace(/^./, (c) => c.toUpperCase());
  const themeLabel = THEMES.find((t) => t.value === theme)?.label ?? "Sistema";
  const sheet = (p: Panel) => panel === p;
  const closeSheet = () => { setPanel(null); setError(""); };

  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Cuenta">
      <div className="absolute inset-0 animate-fade-in bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm animate-drawer-in flex-col bg-white shadow-2xl dark:bg-zinc-950">
        <div className="flex items-center gap-4 px-6 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))] pb-6">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-emerald-100 text-2xl font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            {display.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xl font-semibold">{display}</p>
            <button className="text-[15px] text-emerald-600 dark:text-emerald-400" onClick={() => { setName(user?.name ?? ""); setPanel("profile"); }}>
              Editar perfil
            </button>
          </div>
          <button onClick={onClose} className="-mr-2 self-start rounded-full p-2 text-zinc-500" aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-6">
          <section className="border-t border-zinc-200 pt-5 pb-3 dark:border-zinc-800">
            <p className="mb-1 text-[15px] text-zinc-500">Finanzas</p>
            <Row icon="grid" label="Categorías" onClick={() => setPanel("categories")} />
            <Row icon="calendar" label="Historial anual" to="/historial" onNavigate={onClose} />
            {isNative && <Row icon="bolt" label="Registro rápido" value="Apple Pay y Siri" onClick={() => setPanel("quick")} />}
            <Row icon="coins" label="Moneda" value={user?.currency} onClick={() => setPanel("currency")} />
          </section>

          <section className="border-t border-zinc-200 pt-5 pb-3 dark:border-zinc-800">
            <p className="mb-1 text-[15px] text-zinc-500">Preferencias</p>
            {isNative ? (
              <Row
                icon="face"
                label={bio}
                right={
                  <button
                    role="switch"
                    aria-checked={faceId}
                    aria-label={`Entrar con ${bio}`}
                    disabled={!bioAvailable && !faceId}
                    onClick={toggleFaceId}
                    className={`relative h-8 w-[3.25rem] shrink-0 rounded-full transition disabled:opacity-40 ${faceId ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
                  >
                    <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${faceId ? "left-[1.5rem]" : "left-1"}`} />
                  </button>
                }
              />
            ) : (
              <Row icon="face" label={bio} value={passkeys.length ? `${passkeys.length}` : undefined} onClick={() => setPanel("passkeys")} />
            )}
            <Row icon={theme === "light" ? "sun" : theme === "dark" ? "moon" : "phone"} label="Tema" value={themeLabel} onClick={() => setPanel("theme")} />
            <Row icon="shield" label="Cuenta y privacidad" onClick={() => setPanel("privacy")} />
            {!panel && <ErrorText>{error}</ErrorText>}
          </section>
        </div>

        <div className="px-6 pt-2 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.5rem))]">
          <button className="flex items-center gap-4 py-3 text-[17px] text-red-500" onClick={logout}>
            <Icon name="logout" className="size-6" /> Cerrar sesión
          </button>
        </div>
      </aside>

      <Sheet open={sheet("profile")} onClose={closeSheet} title="Editar perfil">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveProfile({ name: name.trim() || null }); }}>
          <label className="block">
            <span className="label">Nombre</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </label>
          <p className="text-sm text-zinc-500">{user?.email}</p>
          <ErrorText>{error}</ErrorText>
          <button className="btn btn-primary w-full py-3.5">Guardar</button>
        </form>
      </Sheet>

      <Sheet open={sheet("currency")} onClose={closeSheet} title="Moneda">
        <p className="mb-3 text-sm text-zinc-500">Cámbiala antes de registrar montos: los importes no se convierten.</p>
        <OptionList
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          value={user?.currency ?? "EUR"}
          onChoose={(c) => c !== user?.currency ? saveProfile({ currency: c }) : closeSheet()}
        />
        <ErrorText>{error}</ErrorText>
      </Sheet>

      <Sheet open={sheet("theme")} onClose={closeSheet} title="Tema">
        <OptionList
          options={THEMES.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))}
          value={theme}
          onChoose={(t) => { chooseTheme(t as Theme); closeSheet(); }}
        />
      </Sheet>

      <Sheet open={sheet("privacy")} onClose={closeSheet} title="Cuenta y privacidad">
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <Row icon="file" label="Política de privacidad" to="/privacidad" onNavigate={onClose} />
          <Row icon="trash" label="Eliminar mi cuenta" onClick={() => setPanel("delete")} />
        </div>
      </Sheet>

      <Sheet open={sheet("passkeys")} onClose={closeSheet} title={bio}>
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
        <ErrorText>{error}</ErrorText>
        {bioAvailable ? (
          <button className="btn btn-ghost w-full" onClick={addPasskey}>
            <Icon name="face" /> Activar en este dispositivo
          </button>
        ) : (
          <p className="text-xs text-zinc-500">Este navegador no tiene Face ID / huella disponible.</p>
        )}
      </Sheet>

      <Sheet open={sheet("quick")} onClose={closeSheet} title="Registro rápido">
        <QuickSetup />
      </Sheet>

      <Sheet open={sheet("categories")} onClose={closeSheet} title="Categorías">
        <CategoryManager />
      </Sheet>

      <Sheet open={sheet("delete")} onClose={closeSheet} title="Eliminar cuenta">
        {sheet("delete") && <DeleteAccount onDone={async () => { await forgetDevice(); await saveSession(null); setUser(null); }} />}
      </Sheet>
    </div>,
    document.body,
  );
}

/** Lista de opciones con la elegida marcada (moneda, tema). */
function OptionList({ options, value, onChoose }: { options: { value: string; label: string; icon?: string }[]; value: string; onChoose: (v: string) => void }) {
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800" role="radiogroup">
      {options.map((o) => (
        <li key={o.value}>
          <button role="radio" aria-checked={o.value === value} onClick={() => onChoose(o.value)} className="flex w-full items-center gap-3 py-3.5 text-left">
            {o.icon && <Icon name={o.icon} className="size-5 text-zinc-500" />}
            <span className="flex-1">{o.label}</span>
            {o.value === value && <Icon name="check" className="size-5 text-emerald-500" />}
          </button>
        </li>
      ))}
    </ul>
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

/** Cómo anotar gastos sin escribir: automatización de pagos (Atajos), Siri y el widget de bloqueo. */
function QuickSetup() {
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  useEffect(() => { quickLink.notificationStatus().then((r) => setStatus(r.status)).catch(() => {}); }, []);
  const steps = [
    "Abre la app Atajos, pestaña «Automatización», y toca «+».",
    "Elige «Transacción», marca todas tus tarjetas, «Ejecutar inmediatamente» y «Siguiente».",
    "Toca «Nueva automatización en blanco» y añade la acción «Anotar pago» de Finanzas.",
    "Toca «Importe» y elige «Entrada del atajo»; toca la burbuja, cambia «Tipo» a «Transacción» y elige «Importe». Repite en «Comercio» con la propiedad «Comercio».",
  ];
  return (
    <div className="space-y-5 text-sm">
      <section>
        <p className="font-medium">Cada pago con Apple Pay, anotado</p>
        <p className="mt-1 text-zinc-500">Al pagar acercando el teléfono al datáfono, Finanzas guarda el pago (aunque esté bloqueado) y te avisa. Toca el aviso, confirma la categoría y listo.</p>
        <div className="mt-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
          {status === "granted" ? (
            <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400"><Icon name="check" className="size-4" /> Avisos de pagos activados</p>
          ) : status === "denied" ? (
            <p className="text-zinc-500">Los avisos están desactivados. Actívalos en Ajustes › Notificaciones › Finanzas. Mientras tanto, los pagos aparecen en Inicio como «Pagos por anotar».</p>
          ) : (
            <button className="btn btn-primary w-full" onClick={() => quickLink.requestNotifications().then((r) => setStatus(r.status)).catch(() => {})}>
              Activar avisos de pagos
            </button>
          )}
        </div>
        <ol className="mt-3 space-y-2">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-zinc-500">Solo salta al pagar acercando el teléfono a un datáfono; no con pagos en webs ni con la tarjeta física.</p>
      </section>
      <section>
        <p className="font-medium">Con la voz</p>
        <p className="mt-1 text-zinc-500">Di «Oye Siri, registrar gasto en Finanzas» y se abre el formulario (con Siri en español).</p>
      </section>
      <section>
        <p className="font-medium">Desde la pantalla de bloqueo</p>
        <p className="mt-1 text-zinc-500">Mantén pulsada la pantalla de bloqueo, toca «Personalizar» y añade el widget «Nuevo gasto» de Finanzas.</p>
      </section>
    </div>
  );
}
