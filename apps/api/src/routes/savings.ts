import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { amountField, dateField } from "../lib/dates.js";
import { assertOpen, monthDate, monthName, monthTotals, parseMonth, today } from "../lib/months.js";

export const savingsRouter = Router();

async function balances(userId: string) {
  const grouped = await prisma.savingsEntry.groupBy({ by: ["goalId"], where: { userId }, _sum: { amount: true } });
  const byGoal = new Map(grouped.map((g) => [g.goalId, g._sum.amount ?? 0]));
  return { byGoal, free: byGoal.get(null) ?? 0, total: grouped.reduce((s, g) => s + (g._sum.amount ?? 0), 0) };
}

/** Meses completos que quedan hasta la fecha límite (mínimo 1). */
function monthsLeft(deadline: Date) {
  const t = today();
  const [y, m] = t.month.split("-").map(Number);
  const diff = (deadline.getUTCFullYear() - y) * 12 + (deadline.getUTCMonth() + 1 - m) + 1;
  return Math.max(1, diff);
}

savingsRouter.get("/", async (req, res) => {
  const [goals, b, entries] = await Promise.all([
    prisma.savingsGoal.findMany({ where: { userId: req.userId }, orderBy: { createdAt: "asc" } }),
    balances(req.userId),
    prisma.savingsEntry.findMany({
      where: { userId: req.userId },
      include: { goal: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  res.json({
    total: b.total,
    free: b.free,
    goals: goals.map((g) => {
      const balance = b.byGoal.get(g.id) ?? 0;
      const missing = Math.max(0, g.target - balance);
      return {
        ...g,
        balance,
        // Cuánto aportar cada mes para llegar a tiempo
        monthlyNeeded: g.deadline && missing > 0 ? Math.ceil(missing / monthsLeft(g.deadline)) : null,
      };
    }),
    // Un traspaso son dos movimientos (sale y entra): mostramos solo uno.
    entries: entries
      .map((e) => ({
        id: e.id, amount: e.amount, note: e.note, month: e.month, goal: e.goal?.name ?? null, createdAt: e.createdAt,
        kind: e.closeId ? "close" : e.month ? (e.amount > 0 ? "deposit" : "withdraw") : "transfer",
      }))
      .filter((e) => !(e.kind === "transfer" && e.amount < 0)),
  });
});

const goalBody = z.object({
  name: z.string().trim().min(1, "Ponle un nombre a tu meta").max(60),
  target: amountField,
  deadline: dateField.nullable().optional(),
});

savingsRouter.post("/goals", async (req, res) => {
  const data = parse(goalBody, req.body);
  const goal = await prisma.savingsGoal.create({ data: { ...data, userId: req.userId } });
  res.status(201).json({ goal });
});

savingsRouter.patch("/goals/:id", async (req, res) => {
  const data = parse(goalBody.partial(), req.body);
  const { count } = await prisma.savingsGoal.updateMany({ where: { id: String(req.params.id), userId: req.userId }, data });
  if (!count) throw new HttpError(404, "Meta no encontrada");
  res.json({ goal: await prisma.savingsGoal.findUnique({ where: { id: String(req.params.id) } }) });
});

/** Borrar una meta no pierde dinero: su saldo queda en el ahorro libre. */
savingsRouter.delete("/goals/:id", async (req, res) => {
  const { count } = await prisma.savingsGoal.deleteMany({ where: { id: String(req.params.id), userId: req.userId } });
  if (!count) throw new HttpError(404, "Meta no encontrada");
  res.status(204).end();
});

/**
 * Mover dinero:
 *  - deposit:  del Disponible de un mes al ahorro (meta o libre)
 *  - withdraw: del ahorro (meta o libre) de vuelta al Disponible de un mes
 *  - transfer: entre metas / ahorro libre (no afecta ningún mes)
 */
savingsRouter.post("/move", async (req, res) => {
  const goalId = z.string().nullable().default(null);
  const data = parse(
    z.discriminatedUnion("type", [
      z.object({ type: z.literal("deposit"), amount: amountField, month: z.string(), goalId }),
      z.object({ type: z.literal("withdraw"), amount: amountField, month: z.string(), goalId }),
      z.object({ type: z.literal("transfer"), amount: amountField, fromGoalId: goalId, toGoalId: goalId }),
    ]),
    req.body,
  );
  const userId = req.userId;
  const goals = await prisma.savingsGoal.findMany({ where: { userId }, select: { id: true, name: true } });
  const nameOf = (id: string | null) => {
    if (id === null) return "Ahorro libre";
    const g = goals.find((x) => x.id === id);
    if (!g) throw new HttpError(404, "Meta no encontrada");
    return g.name;
  };
  const { byGoal } = await balances(userId);
  const ensureBalance = (id: string | null, amount: number) => {
    if ((byGoal.get(id) ?? 0) < amount) throw new HttpError(400, `No hay suficiente en "${nameOf(id)}"`);
  };

  if (data.type === "deposit" || data.type === "withdraw") {
    const month = parseMonth(data.month);
    await assertOpen(userId, monthDate(month));
    nameOf(data.goalId);
    if (data.type === "withdraw") ensureBalance(data.goalId, data.amount);
    if (data.type === "deposit") {
      const { available } = await monthTotals(userId, month);
      if (data.amount > available) throw new HttpError(400, "Es más de lo que tienes disponible este mes");
    }
    const entry = await prisma.savingsEntry.create({
      data: {
        userId, month, goalId: data.goalId,
        amount: data.type === "deposit" ? data.amount : -data.amount,
        note: data.type === "deposit" ? `Aporte a ${nameOf(data.goalId)}` : `Retiro de ${nameOf(data.goalId)}`,
      },
    });
    return res.status(201).json({ entry });
  }

  if (data.fromGoalId === data.toGoalId) throw new HttpError(400, "Elige un origen y un destino distintos");
  ensureBalance(data.fromGoalId, data.amount);
  const note = `${nameOf(data.fromGoalId)} → ${nameOf(data.toGoalId)}`;
  await prisma.savingsEntry.createMany({
    data: [
      { userId, goalId: data.fromGoalId, amount: -data.amount, note },
      { userId, goalId: data.toGoalId, amount: data.amount, note },
    ],
  });
  res.status(201).json({ ok: true });
});

/**
 * Borrar un movimiento:
 *  - aporte / retiro: el dinero vuelve al (o sale del) Disponible de su mes; ese mes debe estar abierto.
 *  - traspaso: se borran las dos partes (sale y entra).
 *  - lo enviado al cerrar un mes no se borra aquí: se deshace reabriendo ese mes.
 * Nunca deja una meta o el ahorro libre en negativo.
 */
savingsRouter.delete("/entries/:id", async (req, res) => {
  const userId = req.userId;
  const entry = await prisma.savingsEntry.findFirst({ where: { id: String(req.params.id), userId } });
  if (!entry) throw new HttpError(404, "Movimiento no encontrado");
  if (entry.closeId) throw new HttpError(409, `Este ahorro viene del cierre de ${entry.month ? monthName(entry.month) : "un mes"}. Reabre ese mes desde Inicio para deshacerlo.`);

  let toDelete = [entry];
  if (entry.month) {
    await assertOpen(userId, monthDate(entry.month));
  } else {
    // Traspaso: buscar su otra mitad (misma nota y hora, monto opuesto)
    const pair = await prisma.savingsEntry.findFirst({
      where: { userId, id: { not: entry.id }, month: null, closeId: null, note: entry.note, createdAt: entry.createdAt, amount: -entry.amount },
    });
    if (pair) toDelete = [entry, pair];
  }

  const { byGoal } = await balances(userId);
  for (const e of toDelete) {
    const after = (byGoal.get(e.goalId) ?? 0) - e.amount;
    byGoal.set(e.goalId, after);
    if (after < 0) throw new HttpError(400, "No se puede borrar: ese dinero ya se retiró o se movió. Borra primero los movimientos posteriores.");
  }

  await prisma.savingsEntry.deleteMany({ where: { userId, id: { in: toDelete.map((e) => e.id) } } });
  res.status(204).end();
});
