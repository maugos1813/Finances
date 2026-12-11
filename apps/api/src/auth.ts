import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env, isProd } from "./env.js";
import { HttpError } from "./lib/http.js";

const COOKIE = "session";

declare global {
  namespace Express {
    interface Request {
      userId: string;
    }
  }
}

/** La app de iPhone se identifica con este encabezado y usa el token en vez de la cookie. */
export const isNativeApp = (req: Request) => req.get("X-App") === "ios";

/**
 * Inicia sesión. En la web, cookie httpOnly. En la app nativa la respuesta trae el token
 * (no hay cookies entre el WebView y el servidor) y la app lo manda como "Bearer".
 */
export function setSession(req: Request, res: Response, userId: string): string | undefined {
  const maxAge = env.SESSION_HOURS * 3600 * 1000;
  const token = jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: env.SESSION_HOURS * 3600 });
  if (isNativeApp(req)) return token;
  res.cookie(COOKIE, token, { httpOnly: true, secure: isProd, sameSite: "strict", maxAge, path: "/" });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: "/" });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  const token = bearer ?? req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "No has iniciado sesión");
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as { sub: string };
    req.userId = payload.sub;
    next();
  } catch {
    throw new HttpError(401, "Tu sesión expiró");
  }
}

/** Guarda el desafío de WebAuthn en una cookie firmada de 5 minutos (sin estado en el servidor). */
export function setChallenge(res: Response, challenge: string, userId?: string) {
  const token = jwt.sign({ challenge, userId }, env.JWT_SECRET, { expiresIn: 300 });
  res.cookie("wa_challenge", token, { httpOnly: true, secure: isProd, sameSite: "strict", maxAge: 300_000, path: "/api/passkeys" });
}

export function takeChallenge(req: Request, res: Response) {
  const token = req.cookies?.wa_challenge;
  res.clearCookie("wa_challenge", { path: "/api/passkeys" });
  if (!token) throw new HttpError(400, "El desafío expiró, intenta de nuevo");
  try {
    return jwt.verify(token, env.JWT_SECRET) as { challenge: string; userId?: string };
  } catch {
    throw new HttpError(400, "El desafío expiró, intenta de nuevo");
  }
}
