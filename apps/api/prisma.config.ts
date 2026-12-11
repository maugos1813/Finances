import { defineConfig } from "prisma/config";

// Prisma 7 ya no lee .env por sí solo: lo cargamos en local (en Render las variables vienen del entorno).
try {
  process.loadEnvFile();
} catch {}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` no necesita conexión; migrate sí.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
