import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, isProd } from "../env.js";
import { HttpError } from "./http.js";

/** Cloudflare R2 es compatible con la API de S3. */
const r2Enabled = Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET);

const s3 = r2Enabled
  ? new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    })
  : null;

// Respaldo solo para desarrollo local (en Render el disco se borra en cada deploy).
const LOCAL_DIR = path.resolve("uploads");

export const storageMode = r2Enabled ? "r2" : isProd ? "sin configurar" : "local";

if (isProd && !r2Enabled) {
  console.warn("AVISO: faltan las variables R2_*. Subir comprobantes no funcionará hasta configurarlas.");
}

export async function putReceipt(key: string, body: Buffer, contentType: string) {
  if (s3) {
    await s3.send(new PutObjectCommand({ Bucket: env.R2_BUCKET, Key: key, Body: body, ContentType: contentType }));
    return;
  }
  // En Render el disco se borra en cada deploy: sin R2 no aceptamos fotos para no perderlas.
  if (isProd) throw new HttpError(503, "El almacenamiento de comprobantes (Cloudflare R2) no está configurado");
  const file = path.join(LOCAL_DIR, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

export async function deleteReceipt(key: string) {
  if (s3) {
    await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
    return;
  }
  await unlink(path.join(LOCAL_DIR, key)).catch(() => {});
}

/** R2: URL firmada que expira en 5 minutos. Local: null (se sirve el archivo directo). */
export async function receiptUrl(key: string) {
  if (!s3) return null;
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }), { expiresIn: 300 });
}

export async function readLocalReceipt(key: string) {
  return readFile(path.join(LOCAL_DIR, key));
}
