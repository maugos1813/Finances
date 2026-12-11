import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { deleteReceipt, putReceipt, readLocalReceipt, receiptUrl } from "../lib/storage.js";

export const tithesRouter = Router();

const upload = multer({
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

async function findTithe(userId: string, id: string) {
  const tithe = await prisma.tithe.findFirst({ where: { id, userId } });
  if (!tithe) throw new HttpError(404, "Diezmo no encontrado");
  return tithe;
}

/** Marcar / desmarcar como pagado. */
tithesRouter.patch("/:id", async (req, res) => {
  const { paid } = parse(z.object({ paid: z.boolean() }), req.body);
  const tithe = await findTithe(req.userId, String(req.params.id));
  if (tithe.amount <= 0) throw new HttpError(400, "Un saldo a favor no se paga");
  const updated = await prisma.tithe.update({
    where: { id: tithe.id },
    data: { paid, paidAt: paid ? new Date() : null },
  });
  res.json({ tithe: updated });
});

/** Subir foto del comprobante (reemplaza la anterior). */
tithesRouter.post("/:id/receipt", upload.single("file"), async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  if (!req.file) throw new HttpError(400, "Adjunta un archivo en el campo 'file'");
  const key = `receipts/${req.userId}/${tithe.id}-${Date.now()}.${EXT[req.file.mimetype]}`;
  await putReceipt(key, req.file.buffer, req.file.mimetype);
  const updated = await prisma.tithe.update({ where: { id: tithe.id }, data: { receiptKey: key } });
  if (tithe.receiptKey) await deleteReceipt(tithe.receiptKey).catch(() => {});
  res.json({ tithe: updated });
});

/** Ver comprobante: redirige a una URL firmada de R2 (5 min). */
tithesRouter.get("/:id/receipt", async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  if (!tithe.receiptKey) throw new HttpError(404, "Sin comprobante");
  const url = await receiptUrl(tithe.receiptKey);
  // La app de iPhone pide el enlace y lo abre en el navegador del sistema
  if (req.query.format === "json") {
    if (!url) throw new HttpError(503, "Comprobantes no disponibles");
    return res.json({ url });
  }
  if (url) return res.redirect(url);
  const ext = tithe.receiptKey.split(".").pop()!;
  res.type(ext === "pdf" ? "application/pdf" : ext).send(await readLocalReceipt(tithe.receiptKey));
});

tithesRouter.delete("/:id/receipt", async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  if (tithe.receiptKey) await deleteReceipt(tithe.receiptKey).catch(() => {});
  const updated = await prisma.tithe.update({ where: { id: tithe.id }, data: { receiptKey: null } });
  res.json({ tithe: updated });
});
