import { registerPlugin } from "@capacitor/core";
import { isNative } from "./native";

export type Haptic = "success" | "warning" | "error" | "select" | "light" | "medium";

const plugin = registerPlugin<{ haptic(options: { kind: Haptic }): Promise<void> }>("Feedback");

/** Vibración corta para confirmar una acción (en el iPhone usa el Taptic Engine). */
export function haptic(kind: Haptic = "light") {
  if (isNative) plugin.haptic({ kind }).catch(() => {});
  else if ("vibrate" in navigator) navigator.vibrate?.(kind === "success" ? [12, 40, 12] : kind === "warning" || kind === "error" ? [20, 60, 20] : 8);
}

export type Toast = { id: number; kind: "success" | "warning" | "info"; title: string; text?: string };
let next = 1;
const listeners = new Set<(t: Toast) => void>();
export const onToast = (fn: (t: Toast) => void) => (listeners.add(fn), () => void listeners.delete(fn));

/** Aviso flotante animado (con vibración) que confirma lo que acabas de hacer. */
export function toast(kind: Toast["kind"], title: string, text?: string) {
  haptic(kind === "warning" ? "warning" : kind === "success" ? "success" : "light");
  const t = { id: next++, kind, title, text };
  listeners.forEach((fn) => fn(t));
}
