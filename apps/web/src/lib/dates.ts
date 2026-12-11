const pad = (n: number) => String(n).padStart(2, "0");

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => todayISO().slice(0, 7);

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString("es", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Fecha por defecto para un registro nuevo en el mes que estás viendo. */
export const defaultDateFor = (month: string) => (todayISO().startsWith(month) ? todayISO() : `${month}-01`);

/** "2026-12-15T00:00:00.000Z" -> "15 dic" (sin desfase de zona horaria) */
export function shortDate(iso: string) {
  // Fechas de calendario ("2026-12-01" o medianoche UTC) se leen tal cual; los instantes
  // (p. ej. cuándo marcaste pagado) se muestran en tu hora local.
  const instant = iso.length > 10 && !iso.includes("T00:00:00.000");
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const date = instant ? new Date(iso) : new Date(y, m - 1, d);
  return date.toLocaleDateString("es", { day: "numeric", month: "short" }).replace(".", "");
}
export const isoDay = (iso: string) => iso.slice(0, 10);
