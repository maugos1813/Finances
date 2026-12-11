import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import { currentMonth } from "./dates";
import type { User } from "./types";

type AppState = {
  user: User | null;
  loading: boolean;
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

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api.get("/auth/me").then((r) => setUser(r.data.user)).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  const logout = useCallback(async () => {
    await api.post("/auth/logout").catch(() => {});
    setUser(null);
  }, []);

  const toggleHidden = () =>
    setHidden((h) => {
      localStorage.setItem("finanzas.hidden", h ? "0" : "1");
      return !h;
    });

  return (
    <Ctx.Provider value={{ user, loading, setUser, logout, month, setMonth, hidden, toggleHidden }}>{children}</Ctx.Provider>
  );
}
