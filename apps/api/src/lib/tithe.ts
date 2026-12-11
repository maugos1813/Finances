import type { Prisma } from "../generated/prisma/client.js";
import { deleteReceipt } from "./storage.js";

/** rate en puntos base (1000 = 10%) */
export const calcTithe = (amount: number, rate: number) => Math.round((amount * rate) / 10000);

/**
 * Recalcula los diezmos de un ingreso después de cambiar su monto.
 * - Los diezmos ya pagados NUNCA se modifican.
 * - La diferencia queda en un único diezmo pendiente (BASE si no hay nada pagado, AJUSTE si sí).
 * - Si la diferencia es negativa, queda como "saldo a favor".
 */
export async function reconcileTithes(tx: Prisma.TransactionClient, incomeId: string) {
  const income = await tx.income.findUniqueOrThrow({
    where: { id: incomeId },
    include: { tithes: { orderBy: { createdAt: "asc" } } },
  });
  const expected = calcTithe(income.amount, income.titheRate);
  const paid = income.tithes.filter((t) => t.paid);
  const unpaid = income.tithes.filter((t) => !t.paid);
  const remainder = expected - paid.reduce((s, t) => s + t.amount, 0);

  // Conservar el pendiente que tenga comprobante (si hay), eliminar el resto.
  const keep = unpaid.find((t) => t.receiptKey) ?? unpaid[0];
  for (const t of unpaid) {
    if (t.id === keep?.id) continue;
    await tx.tithe.delete({ where: { id: t.id } });
    if (t.receiptKey) await deleteReceipt(t.receiptKey).catch(() => {});
  }

  if (remainder === 0) {
    if (keep) {
      await tx.tithe.delete({ where: { id: keep.id } });
      if (keep.receiptKey) await deleteReceipt(keep.receiptKey).catch(() => {});
    }
    return;
  }
  if (keep) {
    await tx.tithe.update({ where: { id: keep.id }, data: { amount: remainder } });
  } else {
    await tx.tithe.create({
      data: {
        userId: income.userId,
        incomeId,
        amount: remainder,
        kind: paid.length ? "AJUSTE" : "BASE",
      },
    });
  }
}
