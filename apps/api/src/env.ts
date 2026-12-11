import { z } from "zod";

// En Render no hace falta configurar APP_ORIGIN ni RP_ID: Render entrega la URL pública
// en RENDER_EXTERNAL_URL / RENDER_EXTERNAL_HOSTNAME. Configúralas solo si usas un dominio propio.
const raw = {
  ...process.env,
  APP_ORIGIN: process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  RP_ID: process.env.RP_ID || process.env.RENDER_EXTERNAL_HOSTNAME,
};

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1, "Falta DATABASE_URL"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET debe tener al menos 16 caracteres"),
  APP_ORIGIN: z.url("Falta APP_ORIGIN (la URL de la app, p. ej. https://tu-app.onrender.com)"),
  RP_ID: z.string().min(1, "Falta RP_ID (el dominio de la app, p. ej. tu-app.onrender.com)"),
  SESSION_HOURS: z.coerce.number().positive().default(12),
  /// Zona horaria para saber "qué día es hoy" (gastos fijos, alertas)
  APP_TIMEZONE: z.string().default("Europe/Madrid"),
  R2_ACCOUNT_ID: z.string().optional().default(""),
  R2_ACCESS_KEY_ID: z.string().optional().default(""),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(""),
  R2_BUCKET: z.string().optional().default(""),
});

const parsed = schema.safeParse(raw);
if (!parsed.success) {
  console.error("Configuración inválida:\n" + parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
