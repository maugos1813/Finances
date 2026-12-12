import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { env, isProd } from "./env.js";
import { requireAuth } from "./auth.js";
import { HttpError } from "./lib/http.js";
import { storageMode } from "./lib/storage.js";
import { authRouter } from "./routes/auth.js";
import { passkeysRouter } from "./routes/passkeys.js";
import { incomesRouter } from "./routes/incomes.js";
import { tithesRouter } from "./routes/tithes.js";
import { expensesRouter } from "./routes/expenses.js";
import { summaryRouter } from "./routes/summary.js";
import { budgetsRouter } from "./routes/budgets.js";
import { recurringRouter } from "./routes/recurring.js";
import { monthsRouter } from "./routes/months.js";
import { savingsRouter } from "./routes/savings.js";
import { historyRouter, exportRouter } from "./routes/history.js";
import { alertsRouter } from "./routes/alerts.js";
import { categoriesRouter } from "./routes/categories.js";
import { shoppingRouter } from "./routes/shopping.js";

const app = express();
app.set("trust proxy", 1); // Render está detrás de un proxy

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "data:", "blob:", "https://*.r2.cloudflarestorage.com"],
        "frame-src": ["'self'", "https://*.r2.cloudflarestorage.com"],
      },
    },
    // La app de iPhone (otro origen) también lee las respuestas de la API
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);
// CORS solo para la app de iPhone (su WebView tiene origen capacitor://localhost).
// Usa token "Bearer", no cookies, así que no hace falta permitir credenciales.
const NATIVE_ORIGINS = new Set(["capacitor://localhost", "ionic://localhost"]);
app.use("/api", (req, res, next) => {
  const origin = req.get("Origin");
  if (origin && NATIVE_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-App");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.setHeader("Access-Control-Max-Age", "86400");
    if (req.method === "OPTIONS") return res.status(204).end();
  }
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => res.json({ ok: true, storage: storageMode }));
app.use("/api/auth", authRouter);
app.use("/api/passkeys", passkeysRouter);
app.use("/api/incomes", requireAuth, incomesRouter);
app.use("/api/tithes", requireAuth, tithesRouter);
app.use("/api/expenses", requireAuth, expensesRouter);
app.use("/api/summary", requireAuth, summaryRouter);
app.use("/api/budgets", requireAuth, budgetsRouter);
app.use("/api/recurring", requireAuth, recurringRouter);
app.use("/api/months", requireAuth, monthsRouter);
app.use("/api/savings", requireAuth, savingsRouter);
app.use("/api/alerts", requireAuth, alertsRouter);
app.use("/api/categories", requireAuth, categoriesRouter);
app.use("/api/shopping", requireAuth, shoppingRouter);
app.use("/api/history", requireAuth, historyRouter);
app.use("/api/export", requireAuth, exportRouter);
app.use("/api", (_req, _res) => {
  throw new HttpError(404, "Ruta no encontrada");
});

// En producción el mismo servidor entrega el frontend (mismo dominio = cookies y Face ID sin complicaciones).
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
if (existsSync(webDist)) {
  app.use(express.static(webDist, { index: false, maxAge: "1h" }));
  app.use((req, res, next) => (req.method === "GET" ? res.sendFile(path.join(webDist, "index.html")) : next()));
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "El archivo supera 10 MB" : err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
};
app.use(errorHandler);

app.listen(env.PORT, () => {
  console.log(`API lista en http://localhost:${env.PORT} (${isProd ? "producción" : "desarrollo"}, comprobantes: ${storageMode})`);
});
