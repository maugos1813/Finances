export const fractionDigits = (currency: string) =>
  new Intl.NumberFormat("es", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;

/** Formatea un monto guardado en unidad mínima (centavos o pesos). */
export function formatMoney(minor: number, currency: string) {
  const d = fractionDigits(currency);
  const text = new Intl.NumberFormat("es-CL", {
    style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d,
  }).format(Math.abs(minor) / 10 ** d);
  return minor < 0 ? `−${text}` : text;
}

export const formatPercent = (basisPoints: number) =>
  `${(basisPoints / 100).toLocaleString("es-CL", { maximumFractionDigits: 2 })}%`;

export const calcTithe = (amount: number, rate: number) => Math.round((amount * rate) / 10000);
