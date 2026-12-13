import { registerPlugin } from "@capacitor/core";
import { api } from "./api";
import type { Expense } from "./types";

/** Enlaces que deja Siri o un atajo («Registrar gasto») mientras la app se abre. */
export const quickLink = registerPlugin<{
  take(): Promise<{ url?: string }>;
  addListener(event: "pending", fn: () => void): Promise<{ remove: () => Promise<void> }>;
}>("QuickLink");

/**
 * Convierte el importe que llega de Atajos o de un ticket a unidad mínima.
 * Acepta «12,50 €», «€12.50», «1.234,56», «1,234.56» o «12».
 */
export function parseAmount(raw: string | null | undefined, digits: number): number {
  if (!raw) return 0;
  let text = raw.replace(/[^\d.,-]/g, "");
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  const decimal = Math.max(lastComma, lastDot);
  // Un separador seguido de 1–2 cifras al final es el decimal; los demás son de miles.
  if (decimal >= 0 && /^\d{1,2}$/.test(text.slice(decimal + 1))) {
    text = text.slice(0, decimal).replace(/[.,]/g, "") + "." + text.slice(decimal + 1);
  } else {
    text = text.replace(/[.,]/g, "");
  }
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 10 ** digits) : 0;
}

/** La categoría que más usaste antes con esa nota o comercio (p. ej. «Mercadona» → Comida). */
export async function suggestCategory(note: string, digits: number): Promise<string | null> {
  const q = note.trim().slice(0, 60);
  if (q.length < 2) return null;
  const { data } = await api.get<{ expenses: Expense[] }>("/expenses/search", { params: { q, digits } });
  const key = q.toLowerCase();
  const counts = new Map<string, number>();
  for (const e of data.expenses) {
    if (e.closeId || !e.note?.toLowerCase().includes(key)) continue;
    counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
