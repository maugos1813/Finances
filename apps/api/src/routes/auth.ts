import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../db.js";
import { HttpError, parse } from "../lib/http.js";
import { clearSession, requireAuth, setSession } from "../auth.js";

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
  setSession(res, user.id);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/login", limiter, async (req, res) => {
  const data = parse(credentials, req.body);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  const ok = user && (await bcrypt.compare(data.password, user.passwordHash));
  if (!user || !ok) throw new HttpError(401, "Correo o contraseña incorrectos");
  setSession(res, user.id);
  res.json({ user: publicUser(user) });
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
