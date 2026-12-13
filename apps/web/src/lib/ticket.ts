import { registerPlugin } from "@capacitor/core";
import { parseAmount } from "./quickAdd";

/** Trozo de texto que reconoce el iPhone, con su posición en la página (0–1 desde arriba a la izquierda). */
export type OcrLine = { text: string; page: number; x: number; y: number; w: number; h: number };
export type ScanResult = { cancelled?: boolean; lines?: OcrLine[]; photo?: string };

export const scanner = registerPlugin<{
  scan(): Promise<ScanResult>;
  recognize(options: { image: string }): Promise<ScanResult>;
}>("ReceiptScanner");

export type TicketItem = { name: string; amount: number };
export type Ticket = { merchant: string; date: string | null; total: number; items: TicketItem[] };

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const TOTAL = /\bTOTAL\b|IMPORTE|A PAGAR/;
const NOT_TOTAL = /SUB ?TOTAL|BASE|IVA|I\.V\.A|CUOTA|IMPUESTO|ARTICULOS|ART\.|UNIDADES|ENTREGADO|CAMBIO|PUNTOS|AHORRO|DEVOLU/;
const PAYMENT = /TARJETA|EFECTIVO|VISA|MASTERCARD|CONTACTLESS|PAGO/;
const NOT_ITEM = /\bTOTAL\b|IMPORTE|A PAGAR|SUB ?TOTAL|BASE|IVA|I\.V\.A|CUOTA|ENTREGADO|CAMBIO|TARJETA|EFECTIVO|VISA|MASTERCARD|PUNTOS|SALDO|NIF|CIF/;
const NOT_MERCHANT = /NIF|CIF|C\/|CALLE|AVDA|AVENIDA|PLAZA|TEL|WWW|HTTP|FACTURA|TICKET|FECHA|HORA|CAJA|\d{5}/;

/** Une los trozos que están a la misma altura en filas de texto, de arriba abajo. */
export function toRows(lines: OcrLine[]): string[] {
  const sorted = [...lines].sort((a, b) => a.page - b.page || a.y + a.h / 2 - (b.y + b.h / 2));
  const rows: { page: number; mid: number; h: number; parts: OcrLine[] }[] = [];
  for (const line of sorted) {
    const mid = line.y + line.h / 2;
    const row = rows[rows.length - 1];
    if (row && row.page === line.page && Math.abs(mid - row.mid) < Math.min(line.h, row.h) * 0.6) row.parts.push(line);
    else rows.push({ page: line.page, mid, h: line.h, parts: [line] });
  }
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.text.trim()).join(" ").replace(/\s+/g, " "));
}

/** Importe al final de una fila: «2,35», «2,35 €», «2.35 A», «-0,50», «$1.990». */
function trailingPrice(row: string, digits: number): { amount: number; rest: string } | null {
  const pattern = digits > 0
    ? /(-?)\s?(\d{1,3}(?:[.\s]\d{3})*[.,]\d{2}|\d+[.,]\d{2})\s*(?:€|EUR|[A-Z])?\s*$/i
    : /(-?)\s?\$?\s?(\d{1,3}(?:\.\d{3})+|\d+)\s*$/;
  const m = row.match(pattern);
  if (!m) return null;
  const amount = parseAmount(m[2], digits);
  if (!amount) return null;
  return { amount: m[1] ? -amount : amount, rest: row.slice(0, m.index).trim() };
}

function titleCase(s: string) {
  return s
    .replace(/[,.]?\s*\b(S\.?\s?A\.?|S\.?\s?L\.?(?:U\.?)?)\s*$/i, "")
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    .trim();
}

function findDate(rows: string[]): string | null {
  for (const row of rows) {
    const m = row.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
    if (!m) continue;
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2000 || year > 2100) continue;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

/** Saca comercio, fecha, total y productos del texto del ticket. Todo es editable después. */
export function parseTicket(lines: OcrLine[], digits: number): Ticket {
  const rows = toRows(lines);
  const merchantRow = rows.slice(0, 8).find((r) => (r.match(/\p{L}/gu)?.length ?? 0) >= 3 && !NOT_MERCHANT.test(plain(r)));
  const merchant = merchantRow ? titleCase(merchantRow).slice(0, 60) : "";

  // Total: el mayor importe de las filas «TOTAL / IMPORTE / A PAGAR» (las tablas de IVA dan cifras menores)
  let total = 0;
  let firstTotal = rows.length;
  rows.forEach((row, i) => {
    const p = plain(row);
    if (!TOTAL.test(p) || NOT_TOTAL.test(p)) return;
    const price = trailingPrice(row, digits);
    if (!price || price.amount <= 0) return;
    firstTotal = Math.min(firstTotal, i);
    total = Math.max(total, price.amount);
  });
  if (!total) {
    for (const row of rows) {
      const price = PAYMENT.test(plain(row)) ? trailingPrice(row, digits) : null;
      if (price && price.amount > total) total = price.amount;
    }
  }

  // Productos: filas con importe antes del total. Una fila sin nombre (p. ej. «0,512 kg x 2,99 €/kg 1,53»)
  // es el importe real del producto de arriba.
  const items: TicketItem[] = [];
  // Producto pesado: su nombre va en una fila sin importe y el importe en la fila de abajo
  let waiting = "";
  for (const row of rows.slice(0, firstTotal)) {
    const p = plain(row);
    if (NOT_ITEM.test(p)) { waiting = ""; continue; }
    const price = trailingPrice(row, digits);
    if (!price) {
      const label = row.replace(/^\d+\s+/, "").trim();
      waiting = (label.match(/\p{L}/gu)?.length ?? 0) >= 3 && !NOT_MERCHANT.test(p) ? label : "";
      continue;
    }
    const name = price.rest
      .replace(/^\d+([.,]\d+)?\s*(x|X|uds?\.?|un\.?)?\s+/, "")
      .replace(/(\s+-?\d+[.,]\d{2,3}\s*(€|\/?kg)?)+$/i, "")
      .trim();
    const letters = name.replace(/\b(kg|g|x|€|eur|uds?)\b/gi, "").match(/\p{L}/gu)?.length ?? 0;
    if (letters < 2) {
      if (waiting) items.push({ name: titleCase(waiting).slice(0, 60), amount: price.amount });
      else if (items.length) items[items.length - 1].amount = price.amount;
      waiting = "";
      continue;
    }
    waiting = "";
    items.push({ name: titleCase(name).slice(0, 60), amount: price.amount });
  }
  const sum = items.reduce((s, i) => s + i.amount, 0);
  if (!total && sum > 0) total = sum;
  return { merchant, date: findDate(rows), total, items: items.filter((i) => i.amount !== 0) };
}
