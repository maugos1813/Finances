import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { clearSession, requireAuth, setSession } from "../auth.js";
import { deleteReceipt } from "../lib/storage.js";

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: "Demasiados intentos. Espera unos minutos." } });

const credentials = z.object({
  email: z.email("Correo inválido").transform((e) => e.toLowerCase().trim()),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(200),
});

export const publicUser = (u: { id: string; email: string; name: string | null; currency: string; titheRate: number }) => ({
  id: u.id, email: u.email, name: u.name, currency: u.currency, titheRate: u.titheRate,
});

authRouter.post("/register", limiter, async (req, res) => {
  const data = parse(credentials.extend({ name: z.string().trim().max(80).optional() }), req.body);
  const exists = await prisma.user.findUnique({ where: { email: data.email } });
  if (exists) throw new HttpError(409, "Ya existe una cuenta con ese correo");
  const user = await prisma.user.create({
    data: { email: data.email, name: data.name || null, passwordHash: await bcrypt.hash(data.password, 12) },
  });
  const token = setSession(req, res, user.id);
  res.status(201).json({ user: publicUser(user), token });
});

authRouter.post("/login", limiter, async (req, res) => {
  const data = parse(credentials, req.body);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  const ok = user && (await bcrypt.compare(data.password, user.passwordHash));
  if (!user || !ok) throw new HttpError(401, "Correo o contraseña incorrectos");
  const token = setSession(req, res, user.id);
  res.json({ user: publicUser(user), token });
});

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) throw new HttpError(401, "Usuario no encontrado");
  res.json({ user: publicUser(user) });
});

authRouter.patch("/me", requireAuth, async (req, res) => {
  const data = parse(
    z.object({
      name: z.string().trim().max(80).nullable().optional(),
      currency: z.enum(["CLP", "USD", "EUR", "MXN", "ARS", "COP", "PEN", "BRL"]).optional(),
      // 0% a 50%, en puntos base
      titheRate: z.number().int().min(0).max(5000).optional(),
    }),
    req.body,
  );
  const user = await prisma.user.update({ where: { id: req.userId }, data });
  res.json({ user: publicUser(user) });
});

/** Borra la cuenta y todos sus datos (incluidos los comprobantes). Pide la contraseña. */
authRouter.delete("/me", requireAuth, limiter, async (req, res) => {
  const { password } = parse(z.object({ password: z.string().min(1, "Escribe tu contraseña") }), req.body);
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) throw new HttpError(401, "Usuario no encontrado");
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(400, "Contraseña incorrecta");
  const receipts = [
    ...(await prisma.tithe.findMany({ where: { userId: user.id, receiptKey: { not: null } }, select: { receiptKey: true } })),
    ...(await prisma.expense.findMany({ where: { userId: user.id, receiptKey: { not: null } }, select: { receiptKey: true } })),
  ];
  await prisma.user.delete({ where: { id: user.id } }); // borra en cascada todo lo demás
  await Promise.all(receipts.map((r) => deleteReceipt(r.receiptKey!).catch(() => {})));
  clearSession(res);
  res.status(204).end();
});

// ---- Face ID en la app de iPhone ----
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Activa Face ID en este iPhone: entrega un token largo que la app guarda en el llavero, protegido por Face ID. */
authRouter.post("/devices", requireAuth, async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(1).max(60).default("iPhone") }), req.body ?? {});
  const token = randomBytes(32).toString("base64url");
  const device = await prisma.device.create({ data: { userId: req.userId, name, tokenHash: hash(token) } });
  res.status(201).json({ id: device.id, token });
});

/** Entrar con Face ID: la app manda el token del llavero y recibe una sesión nueva. */
authRouter.post("/devices/login", limiter, async (req, res) => {
  const { token } = parse(z.object({ token: z.string().min(20).max(200) }), req.body);
  const device = await prisma.device.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
  if (!device) throw new HttpError(401, "Face ID ya no está activo en este iPhone. Entra con tu contraseña.");
  await prisma.device.update({ where: { id: device.id }, data: { lastUsedAt: new Date() } });
  res.json({ user: publicUser(device.user), token: setSession(req, res, device.userId) });
});

/** Desactivar Face ID en un iPhone (o al cerrar sesión en él). */
authRouter.delete("/devices/:id", requireAuth, async (req, res) => {
  await prisma.device.deleteMany({ where: { id: String(req.params.id), userId: req.userId } });
  res.status(204).end();
});
