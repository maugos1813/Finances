import { useRef, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { openReceipt } from "../lib/files";
import { compressImage } from "../lib/image";
import { Icon } from "./ui";

/** Casilla de "pagado" (diezmos y gastos fijos). */
export function PaidCheck({ paid, busy, onToggle }: { paid: boolean; busy?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      role="checkbox"
      aria-checked={paid}
      aria-label={paid ? "Marcar como no pagado" : "Marcar como pagado"}
      className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
        paid ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 dark:border-zinc-600"
      }`}
    >
      {paid && <Icon name="check" className="size-4" />}
    </button>
  );
}

/** Ver / adjuntar / cambiar el comprobante. `path` es "/tithes/ID" o "/expenses/ID". */
export function ReceiptButtons({ path, hasReceipt, onChange }: { path: string; hasReceipt: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", await compressImage(file));
      await api.post(`${path}/receipt`, form);
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex gap-2">
        {hasReceipt ? (
          <>
            <button type="button" onClick={() => openReceipt(path).catch((e) => setError(errorMessage(e)))} className="btn btn-ghost px-3 py-1.5 text-xs">
              <Icon name="file" className="size-4" /> Ver comprobante
            </button>
            <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? "Subiendo…" : "Cambiar"}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
            <Icon name="camera" className="size-4" /> {busy ? "Subiendo…" : "Adjuntar comprobante"}
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f);
          }}
        />
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </>
  );
}
