/**
 * Semanas de un mes para la lista de compras: de lunes a domingo, cortadas en el cambio de mes.
 * Diciembre 2026 → 1–6, 7–13, 14–20, 21–27, 28–31.
 */
export type Week = { key: string; from: number; to: number; days: number };

const pad = (n: number) => String(n).padStart(2, "0");

export function monthWeeks(month: string): Week[] {
  const [y, m] = month.split("-").map(Number);
  const daysIn = new Date(y, m, 0).getDate();
  const weeks: Week[] = [];
  let from = 1;
  for (let d = 1; d <= daysIn; d++) {
    const sunday = new Date(y, m - 1, d).getDay() === 0;
    if (sunday || d === daysIn) {
      weeks.push({ key: `${month}-${pad(from)}`, from, to: d, days: d - from + 1 });
      from = d + 1;
    }
  }
  return weeks;
}

/** Parte del presupuesto mensual que toca hasta el final de cada semana (por días; el mes suma exacto). */
export function accruedBudgets(monthly: number, weeks: Week[]) {
  const daysIn = weeks.reduce((s, w) => s + w.days, 0);
  let days = 0;
  return weeks.map((w) => {
    days += w.days;
    return Math.round((monthly * days) / daysIn);
  });
}

/** Semana que se abre por defecto: la de hoy si es el mes actual; si no, la primera (futuro) o la última (pasado). */
export function defaultWeekIndex(month: string, weeks: Week[], now = new Date()) {
  const current = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  if (month < current) return weeks.length - 1;
  if (month > current) return 0;
  const day = now.getDate();
  return Math.max(0, weeks.findIndex((w) => day >= w.from && day <= w.to));
}
