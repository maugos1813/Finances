import { z } from "zod";
import { HttpError } from "./http.js";

/** "2026-12" -> rango [1 dic, 1 ene) en UTC (las fechas se guardan como DATE). */
export function monthRange(month: unknown) {
  const m = typeof month === "string" && /^\d{4}-\d{2}$/.test(month) ? month : null;
  if (!m) throw new HttpError(400, "Parámetro 'month' inválido (formato AAAA-MM)");
  const [y, mo] = m.split("-").map(Number);
  if (mo < 1 || mo > 12) throw new HttpError(400, "Mes inválido");
  return { gte: new Date(Date.UTC(y, mo - 1, 1)), lt: new Date(Date.UTC(y, mo, 1)) };
}

/** "2026-12-15" -> Date UTC */
export const dateField = z.iso.date().transform((s) => new Date(`${s}T00:00:00.000Z`));

export const amountField = z.number().int("El monto debe ser entero").positive("El monto debe ser mayor a 0").max(2_000_000_000);
