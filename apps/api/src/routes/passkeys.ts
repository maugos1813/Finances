import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AuthenticatorTransport } from "@simplewebauthn/server";
import { z } from "zod";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { HttpError, parse } from "../lib/http.js";
import { requireAuth, setChallenge, setSession, takeChallenge } from "../auth.js";
import { publicUser } from "./auth.js";

/**
 * Face ID / huella con WebAuthn (passkeys).
 * 1) Ya con sesión iniciada por contraseña: /register/options + /register/verify guardan la credencial.
 * 2) Después: /login/options + /login/verify inician sesión solo con biometría.
 */
export const passkeysRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, message: { error: "Demasiados intentos." } });

const rp = { rpName: "Finanzas", rpID: env.RP_ID, origin: env.APP_ORIGIN };

passkeysRouter.get("/", requireAuth, async (req, res) => {
  const passkeys = await prisma.passkey.findMany({
    where: { userId: req.userId },
    select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });
  res.json({ passkeys });
});

passkeysRouter.post("/register/options", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, include: { passkeys: true } });
  const options = await generateRegistrationOptions({
    rpName: rp.rpName,
    rpID: rp.rpID,
    userName: user.email,
    userDisplayName: user.name ?? user.email,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: user.passkeys.map((p) => ({ id: p.id, transports: p.transports as AuthenticatorTransport[] })),
    authenticatorSelection: { residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" },
  });
  setChallenge(res, options.challenge, user.id);
  res.json(options);
});

passkeysRouter.post("/register/verify", requireAuth, async (req, res) => {
  const { challenge, userId } = takeChallenge(req, res);
  if (userId !== req.userId) throw new HttpError(400, "Desafío inválido");
  const body = parse(z.object({ response: z.any(), deviceName: z.string().trim().max(60).optional() }), req.body);

  const verification = await verifyRegistrationResponse({
    response: body.response,
    expectedChallenge: challenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    requireUserVerification: true,
  }).catch((e: Error) => {
    throw new HttpError(400, `No se pudo verificar: ${e.message}`);
  });
  if (!verification.verified || !verification.registrationInfo) throw new HttpError(400, "No se pudo verificar");

  const { credential } = verification.registrationInfo;
  await prisma.passkey.create({
    data: {
      id: credential.id,
      userId: req.userId,
      publicKey: Buffer.from(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ?? [],
      deviceName: body.deviceName || null,
    },
  });
  res.status(201).json({ ok: true });
});

passkeysRouter.delete("/:id", requireAuth, async (req, res) => {
  const { count } = await prisma.passkey.deleteMany({ where: { id: String(req.params.id), userId: req.userId } });
  if (!count) throw new HttpError(404, "No encontrado");
  res.status(204).end();
});

passkeysRouter.post("/login/options", limiter, async (_req, res) => {
  // Sin allowCredentials: el teléfono ofrece las passkeys guardadas para este dominio.
  const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: "required" });
  setChallenge(res, options.challenge);
  res.json(options);
});

passkeysRouter.post("/login/verify", limiter, async (req, res) => {
  const { challenge } = takeChallenge(req, res);
  const body = parse(z.object({ response: z.object({ id: z.string() }).passthrough() }), req.body);
  const passkey = await prisma.passkey.findUnique({ where: { id: body.response.id }, include: { user: true } });
  if (!passkey) throw new HttpError(401, "Esta huella / Face ID no está registrada. Entra con tu contraseña.");

  const verification = await verifyAuthenticationResponse({
    response: body.response as never,
    expectedChallenge: challenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    requireUserVerification: true,
    credential: {
      id: passkey.id,
      publicKey: new Uint8Array(passkey.publicKey),
      counter: passkey.counter,
      transports: passkey.transports as AuthenticatorTransport[],
    },
  }).catch((e: Error) => {
    throw new HttpError(401, `No se pudo verificar: ${e.message}`);
  });
  if (!verification.verified) throw new HttpError(401, "No se pudo verificar");

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: { counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() },
  });
  setSession(req, res, passkey.userId);
  res.json({ user: publicUser(passkey.user) });
});
