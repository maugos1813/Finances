import type { Request, Response } from "express";
import multer from "multer";
import { HttpError } from "./http.js";
import { deleteReceipt, putReceipt, readLocalReceipt, receiptUrl } from "./storage.js";

/** Comprobantes (foto o PDF) de diezmos y gastos. */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp|heic|heif)$/.test(file.mimetype) || file.mimetype === "application/pdf";
    if (ok) cb(null, true);
    else cb(new HttpError(400, "Solo se aceptan imágenes (JPG, PNG, WEBP, HEIC) o PDF"));
  },
});

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf",
};

/** Guarda el archivo subido y devuelve su clave. */
export async function storeReceipt(req: Request, ownerId: string) {
  if (!req.file) throw new HttpError(400, "Adjunta un archivo en el campo 'file'");
  const key = `receipts/${req.userId}/${ownerId}-${Date.now()}.${EXT[req.file.mimetype]}`;
  await putReceipt(key, req.file.buffer, req.file.mimetype);
  return key;
}

export const dropReceipt = (key: string | null | undefined) => (key ? deleteReceipt(key).catch(() => {}) : Promise.resolve());

/** Ver comprobante: redirige a una URL firmada de R2 (5 min); la app de iPhone pide el enlace en JSON. */
export async function sendReceipt(req: Request, res: Response, key: string | null) {
  if (!key) throw new HttpError(404, "Sin comprobante");
  const url = await receiptUrl(key);
  if (req.query.format === "json") {
    if (!url) throw new HttpError(503, "Comprobantes no disponibles");
    return res.json({ url });
  }
  if (url) return res.redirect(url);
  const ext = key.split(".").pop()!;
  res.type(ext === "pdf" ? "application/pdf" : ext).send(await readLocalReceipt(key));
}
