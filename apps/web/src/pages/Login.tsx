import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { saveSession } from "../lib/native";
import { useApp } from "../lib/app";
import { biometricLabel, hasPasskeyHint, loginWithPasskey, supportsPasskeys } from "../lib/passkeys";
import { ErrorText, Icon } from "../components/ui";

export function Login() {
  const { setUser } = useApp();
  const [mode, setMode] = useState<"login" | "register">(hasPasskeyHint() || localStorage.getItem("finanzas.known") ? "login" : "register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const showBiometric = supportsPasskeys() && hasPasskeyHint();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/auth/${mode}`, { email, password, ...(mode === "register" && name ? { name } : {}) });
      localStorage.setItem("finanzas.known", "1");
      if (data.token) await saveSession(data.token); // solo en la app de iPhone
      setUser(data.user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function biometric() {
    setBusy(true);
    setError("");
    try {
      setUser(await loginWithPasskey());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Si ya activaste Face ID, lo ofrecemos apenas abres la app.
  useEffect(() => {
    if (showBiometric) biometric();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-10">
        <img src="/icon.svg" alt="" className="mb-6 size-12" />
        <h1 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Bienvenido de vuelta" : "Crea tu cuenta"}</h1>
        <p className="mt-1 text-zinc-500">Tu dinero, ordenado y en paz.</p>
      </div>

      {showBiometric && mode === "login" && (
        <>
          <button onClick={biometric} disabled={busy} className="btn btn-primary w-full py-3.5">
            <Icon name="face" /> Entrar con {biometricLabel()}
          </button>
          <div className="my-6 flex items-center gap-3 text-xs text-zinc-400">
            <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" /> o con tu contraseña <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
          </div>
        </>
      )}

      <form onSubmit={submit} className="space-y-3">
        {mode === "register" && (
          <input className="field" placeholder="Tu nombre (opcional)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        )}
        <input className="field" type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        <input
          className="field"
          type="password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={8}
          required
        />
        <ErrorText>{error}</ErrorText>
        <button className={`btn w-full py-3.5 ${showBiometric && mode === "login" ? "btn-ghost" : "btn-primary"}`} disabled={busy}>
          {busy ? "Un momento…" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
        </button>
      </form>

      <button className="mt-6 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
        {mode === "login" ? "¿No tienes cuenta? Crear una" : "¿Ya tienes cuenta? Inicia sesión"}
      </button>
      <Link to="/privacidad" className="mt-3 text-center text-xs text-zinc-400 underline">Política de privacidad</Link>
    </div>
  );
}
