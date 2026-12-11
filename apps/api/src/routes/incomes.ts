import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { amountField, dateField, monthRange } from "../lib/dates.js";
import { calcTithe, reconcileTithes } from "../lib/tithe.js";
import { deleteReceipt } from "../lib/storage.js";
import { assertOpen } from "../lib/months.js";

export const incomesRouter = Router();

const include = { tithes: { orderBy: { createdAt: "asc" as const } } };

const body = z.object({
  amount: amountField,
  source: z.string().trim().min(1, "Indica de dónde viene el ingreso").max(80),
  date: dateField,
  note: z.string().trim().max(300).nullable().optional(),
});

incomesRouter.get("/", async (req, res) => {
  const incomes = await prisma.income.findMany({
    where: { userId: req.userId, date: monthRange(req.query.month) },
    include,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  res.json({ incomes });
});

/** Crear ingreso: su diezmo se separa automáticamente y por separado de los anteriores. */
incomesRouter.post("/", async (req, res) => {
  const data = parse(body, req.body);
  await assertOpen(req.userId, data.date);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const titheAmount = calcTithe(data.amount, user.titheRate);
  const income = await prisma.income.create({
    data: {
      ...data,
      userId: req.userId,
      titheRate: user.titheRate,
      tithes: titheAmount > 0 ? { create: { userId: req.userId, amount: titheAmount, kind: "BASE" } } : undefined,
    },
    include,
  });
  res.status(201).json({ income });
});

incomesRouter.patch("/:id", async (req, res) => {
  const data = parse(body.partial(), req.body);
  const id = String(req.params.id);
  const income = await prisma.$transaction(async (tx) => {
    const current = await tx.income.findFirst({ where: { id, userId: req.userId } });
    if (!current) throw new HttpError(404, "Ingreso no encontrado");
    if (current.closeId) throw new HttpError(409, "Este saldo viene del cierre del mes anterior. Reabre ese mes para cambiarlo.");
    await assertOpen(req.userId, current.date, data.date);
    await tx.income.update({ where: { id }, data });
    if (data.amount !== undefined && data.amount !== current.amount) await reconcileTithes(tx, id);
    return tx.income.findUniqueOrThrow({ where: { id }, include });
  });
  res.json({ income });
});

incomesRouter.delete("/:id", async (req, res) => {
  const id = String(req.params.id);
  const income = await prisma.income.findFirst({ where: { id, userId: req.userId }, include: { tithes: true } });
  if (!income) throw new HttpError(404, "Ingreso no encontrado");
  if (income.closeId) throw new HttpError(409, "Este saldo viene del cierre del mes anterior. Reabre ese mes para quitarlo.");
  await assertOpen(req.userId, income.date);
  await prisma.income.delete({ where: { id } });
  await Promise.all(income.tithes.filter((t) => t.receiptKey).map((t) => deleteReceipt(t.receiptKey!).catch(() => {})));
  res.status(204).end();
});
