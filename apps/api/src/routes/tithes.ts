import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { dropReceipt, sendReceipt, storeReceipt, upload } from "../lib/receipts.js";

export const tithesRouter = Router();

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

/**
 * Quitar un diezmo sin pagar. Desde que el diezmo se registra como gasto fijo,
 * sirve para limpiar los que se separaron solos antes del cambio.
 */
tithesRouter.delete("/:id", async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  if (tithe.paid) throw new HttpError(409, "Este diezmo ya está pagado; no se puede quitar");
  await prisma.tithe.delete({ where: { id: tithe.id } });
  await dropReceipt(tithe.receiptKey);
  // Sin diezmos, el ingreso no vuelve a separar uno si después cambias su monto
  if ((await prisma.tithe.count({ where: { incomeId: tithe.incomeId } })) === 0)
    await prisma.income.update({ where: { id: tithe.incomeId }, data: { titheRate: 0 } });
  res.status(204).end();
});

/** Subir foto del comprobante (reemplaza la anterior). */
tithesRouter.post("/:id/receipt", upload.single("file"), async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  const key = await storeReceipt(req, tithe.id);
  const updated = await prisma.tithe.update({ where: { id: tithe.id }, data: { receiptKey: key } });
  await dropReceipt(tithe.receiptKey);
  res.json({ tithe: updated });
});

/** Ver comprobante. */
tithesRouter.get("/:id/receipt", async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  await sendReceipt(req, res, tithe.receiptKey);
});

tithesRouter.delete("/:id/receipt", async (req, res) => {
  const tithe = await findTithe(req.userId, String(req.params.id));
  await dropReceipt(tithe.receiptKey);
  const updated = await prisma.tithe.update({ where: { id: tithe.id }, data: { receiptKey: null } });
  res.json({ tithe: updated });
});
