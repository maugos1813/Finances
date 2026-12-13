import { registerPlugin } from "@capacitor/core";
import { isNative } from "./native";

/** Tema de la app: "system" sigue al iPhone; "light" y "dark" lo fijan. */
export type Theme = "system" | "light" | "dark";
const KEY = "finanzas:theme";
const plugin = registerPlugin<{ setTheme(options: { mode: Theme }): Promise<void> }>("Feedback");
const media = window.matchMedia("(prefers-color-scheme: dark)");

export function getTheme(): Theme {
  const t = localStorage.getItem(KEY);
  return t === "light" || t === "dark" ? t : "system";
}

function paint(theme: Theme) {
  // En el iPhone el sistema puede estar forzado por la app: se decide con el valor guardado.
  const dark = theme === "dark" || (theme === "system" && media.matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#09090b" : "#fafafa"));
}

export function applyTheme(theme: Theme = getTheme()) {
  paint(theme);
  // La barra de estado (hora, batería) del iPhone sigue el tema elegido.
  if (isNative) plugin.setTheme({ mode: theme }).catch(() => {});
}

export function setTheme(theme: Theme) {
  if (theme === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  applyTheme(theme);
}

media.addEventListener("change", () => getTheme() === "system" && paint("system"));
