import { useBudgetWidget } from "./widget";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AxiosError } from "axios";
import { api, setUnauthorizedHandler } from "./api";
import { isNative, loadSession, saveSession } from "./native";
import { currentMonth } from "./dates";
import { resetCategories } from "./categories";
import type { User } from "./types";

type AppState = {
  user: User | null;
  loading: boolean;
  /** No hubo respuesta del servidor al comprobar la sesión (sin red o tiempo agotado). */
  bootError: boolean;
  retry: () => void;
  setUser: (u: User | null) => void;
  logout: () => Promise<void>;
  month: string;
  setMonth: (m: string) => void;
  hidden: boolean;
  toggleHidden: () => void;
};

const Ctx = createContext<AppState>(null!);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(currentMonth);
  const [hidden, setHidden] = useState(() => localStorage.getItem("finanzas.hidden") === "1");

  const [bootError, setBootError] = useState(false);

  useBudgetWidget(user, loading || bootError, hidden);

  const boot = useCallback(async () => {
    setLoading(true);
    setBootError(false);
    try {
      // En la app sin sesión guardada no hay nada que consultar: directo a la pantalla de entrada.
      if (isNative && !(await loadSession())) return setUser(null);
      // Margen amplio: el servidor puede estar despertando.
      const r = await api.get("/auth/me", { timeout: 90_000 });
      setUser(r.data.user);
    } catch (e) {
      // Sin respuesta no sabemos si la sesión sigue viva: ofrecemos reintentar en vez de pedir la contraseña.
      if (e instanceof AxiosError && !e.response) setBootError(true);
      else setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    boot();
  }, [boot]);

  // Cada usuario tiene sus propias categorías
  useEffect(() => resetCategories(), [user?.id]);

  const logout = useCallback(async () => {
    await api.post("/auth/logout").catch(() => {});
    await saveSession(null);
    setUser(null);
  }, []);

  const toggleHidden = () =>
    setHidden((h) => {
      localStorage.setItem("finanzas.hidden", h ? "0" : "1");
      return !h;
    });

  return (
    <Ctx.Provider value={{ user, loading, bootError, retry: boot, setUser, logout, month, setMonth, hidden, toggleHidden }}>{children}</Ctx.Provider>
  );
}
