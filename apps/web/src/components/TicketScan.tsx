import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { useCategories } from "../lib/categories";
import { defaultDateFor } from "../lib/dates";
import { toast } from "../lib/feedback";
import { formatMoney, fractionDigits } from "../lib/money";
import { suggestCategory } from "../lib/quickAdd";
import { parseTicket, scanner, type ScanResult, type Ticket } from "../lib/ticket";
import type { Expense } from "../lib/types";
import { CategoryPicker } from "./Categories";
import { AmountInput, ErrorText, Icon, Money, Sheet } from "./ui";

/** Escanear un ticket: el iPhone lee el texto y propone comercio, fecha, total y productos. */
export function TicketScanSheet({ open, month, onClose, onSaved }: { open: boolean; month: string; onClose: () => void; onSaved: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Escanear ticket">
      {open && <TicketScan month={month} onSaved={onSaved} />}
    </Sheet>
  );
}

type Reading = { ticket: Ticket; photo: string };

function TicketScan({ month, onSaved }: { month: string; onSaved: () => void }) {
  const { user } = useApp();
  const digits = fractionDigits(user?.currency ?? "EUR");
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function read(run: () => Promise<ScanResult>) {
    setBusy(true);
    setError("");
    try {
      const result = await run();
      if (result.cancelled) return;
      const ticket = parseTicket(result.lines ?? [], digits);
      if (!ticket.total && !ticket.items.length) {
        setError("No pude leer importes en ese ticket. Prueba con más luz y el ticket entero en la foto.");
        return;
      }
      setReading({ ticket, photo: result.photo ?? "" });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function fromFile(file: File) {
    const image = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
      r.onerror = () => reject(new Error("No se pudo leer la foto"));
      r.readAsDataURL(file);
    });
    await read(() => scanner.recognize({ image }));
  }

  if (reading) return <Review reading={reading} month={month} digits={digits} onSaved={onSaved} onRetry={() => setReading(null)} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-500">El iPhone lee el ticket sin enviarlo a ningún sitio. Revisas lo que encontró y lo guardas en una o varias categorías.</p>
      <button className="btn btn-primary w-full py-3.5" disabled={busy} onClick={() => read(() => scanner.scan())}>
        <Icon name="scan" className="size-5" /> {busy ? "Leyendo el ticket…" : "Escanear con la cámara"}
      </button>
      <button className="btn btn-ghost w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Icon name="file" className="size-4" /> Elegir una foto
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void fromFile(f);
        }}
      />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function Review({ reading, month, digits, onSaved, onRetry }: { reading: Reading; month: string; digits: number; onSaved: () => void; onRetry: () => void }) {
  const { user } = useApp();
  const { names } = useCategories();
  const { ticket, photo } = reading;
  const [merchant, setMerchant] = useState(ticket.merchant);
  const [date, setDate] = useState(ticket.date ?? defaultDateFor(month));
  const [total, setTotal] = useState(ticket.total);
  const [category, setCategory] = useState("");
  const [split, setSplit] = useState(false);
  const [assigned, setAssigned] = useState<string[]>(() => ticket.items.map(() => ""));
  const [keepPhoto, setKeepPhoto] = useState(Boolean(photo));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ticket.merchant) return;
    let alive = true;
    suggestCategory(ticket.merchant, digits).then((c) => alive && c && setCategory((cur) => cur || c)).catch(() => {});
    return () => { alive = false; };
  }, [ticket.merchant, digits]);

  // Reparto: cada producto a su categoría; lo que no cuadre con el total va a la categoría principal
  const groups = new Map<string, number>();
  if (split) ticket.items.forEach((item, i) => {
    const c = assigned[i] || category;
    if (c) groups.set(c, (groups.get(c) ?? 0) + item.amount);
  });
  const itemsSum = ticket.items.reduce((s, i) => s + i.amount, 0);
  const rest = total - (split ? [...groups.values()].reduce((s, v) => s + v, 0) : 0);
  if (category && rest !== 0) groups.set(category, (groups.get(category) ?? 0) + rest);

  async function save() {
    if (!total) return setError("Ingresa el total");
    if (!category) return setError("Elige la categoría principal");
    const entries = [...groups].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return setError("No hay importes para guardar");
    setBusy(true);
    setError("");
    try {
      const saved: Expense[] = [];
      for (const [c, amount] of entries) {
        const note = [merchant.trim(), entries.length > 1 ? "ticket repartido" : ""].filter(Boolean).join(" · ") || null;
        saved.push((await api.post<{ expense: Expense }>("/expenses", { amount, category: c, note, date })).data.expense);
      }
      if (keepPhoto && photo) {
        const bytes = Uint8Array.from(atob(photo), (ch) => ch.charCodeAt(0));
        const form = new FormData();
        form.append("file", new File([bytes], "ticket.jpg", { type: "image/jpeg" }));
        // El comprobante va en el gasto principal; si falla, los gastos quedan guardados igual
        await api.post(`/expenses/${saved[0].id}/receipt`, form).catch(() => toast("warning", "No se pudo guardar la foto", "Los gastos sí quedaron registrados."));
      }
      const currency = user?.currency ?? "EUR";
      toast("success", entries.length > 1 ? `${entries.length} gastos registrados` : "Gasto registrado", `${merchant || "Ticket"} · ${formatMoney(total, currency)}`);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <AmountInput value={total} onChange={setTotal} />
      {ticket.items.length > 0 && itemsSum !== total && (
        <p className="-mt-2 text-center text-xs text-zinc-500">Los productos leídos suman <Money value={itemsSum} />{split ? "; la diferencia va a la categoría principal." : "."}</p>
      )}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <input className="field" placeholder="Comercio" value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} />
        <input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <CategoryPicker value={category} onChange={setCategory} />

      {ticket.items.length >= 2 && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" onClick={() => setSplit(v)} className={`rounded-lg py-2 font-medium ${split === v ? "bg-white shadow-sm dark:bg-zinc-950" : "text-zinc-500"}`}>
              {v ? "Repartir productos" : "Todo junto"}
            </button>
          ))}
        </div>
      )}

      {split && (
        <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
          {ticket.items.map((item, i) => (
            <li key={i} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{item.name}</p>
                <Money value={item.amount} className="text-xs text-zinc-500" />
              </div>
              <select
                className="field w-36 py-1.5 text-sm"
                value={assigned[i]}
                onChange={(e) => setAssigned((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
              >
                <option value="">{category || "Principal"}</option>
                {names.filter((n) => n !== category).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </li>
          ))}
        </ul>
      )}

      {split && groups.size > 0 && (
        <div className="space-y-1 text-sm">
          {[...groups].filter(([, a]) => a > 0).map(([c, a]) => (
            <p key={c} className="flex justify-between"><span>{c}</span><Money value={a} className="font-medium" /></p>
          ))}
        </div>
      )}

      {photo && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-emerald-600" checked={keepPhoto} onChange={(e) => setKeepPhoto(e.target.checked)} />
          Guardar la foto como comprobante
        </label>
      )}
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-primary w-full py-3.5" disabled={busy} onClick={save}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      <button type="button" className="btn btn-ghost w-full" disabled={busy} onClick={onRetry}>Escanear otro</button>
    </div>
  );
}
