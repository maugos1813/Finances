/**
 * Todo lo propio de la app de iPhone (Capacitor). En la web estas funciones no se usan.
 *
 * - La sesión (12 h) viaja como token "Bearer" y se guarda en el llavero (Keychain).
 * - Face ID: el servidor entrega un token largo por dispositivo; se guarda en el llavero
 *   protegido por biometría, así que solo sale de ahí después de pasar Face ID.
 */
import { Capacitor } from "@capacitor/core";
import { AccessControl, BiometryType, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { Keyboard } from "@capacitor/keyboard";

export const isNative = Capacitor.isNativePlatform();

/** Servidor de la API para la app nativa (en la web es el mismo dominio). */
export const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined) ?? "https://finanzas-qht9.onrender.com";

const SESSION_KEY = "finanzas.session";
const DEVICE_SERVER = "finanzas.faceid";
const DEVICE_ID = "finanzas.faceid.id";

// ---- Sesión ----
let session: string | null = null;
export const sessionToken = () => session;

export async function loadSession() {
  if (!isNative) return null;
  try {
    session = (await NativeBiometric.getData({ key: SESSION_KEY })).value || null;
  } catch {
    session = null;
  }
  return session;
}

export async function saveSession(token: string | null) {
  session = token;
  if (!isNative) return;
  // Si el llavero falla, la sesión sigue activa en memoria hasta cerrar la app.
  if (token) await NativeBiometric.setData({ key: SESSION_KEY, value: token }).catch(() => {});
  else await NativeBiometric.deleteData({ key: SESSION_KEY }).catch(() => {});
}

// ---- Face ID ----
export async function biometry() {
  if (!isNative) return { available: false, label: "Face ID" };
  const r = await NativeBiometric.isAvailable({ useFallback: false }).catch(() => null);
  const label = r?.biometryType === BiometryType.TOUCH_ID ? "Touch ID" : "Face ID";
  return { available: Boolean(r?.isAvailable), label };
}

export const faceIdEnabled = () => isNative && localStorage.getItem(DEVICE_ID) !== null;
export const faceIdDeviceId = () => localStorage.getItem(DEVICE_ID);

/** Guarda el token del dispositivo en el llavero, protegido por Face ID. */
export async function storeDeviceToken(id: string, email: string, token: string) {
  await NativeBiometric.setCredentials({
    server: DEVICE_SERVER,
    username: email,
    password: token,
    accessControl: AccessControl.BIOMETRY_ANY,
  });
  localStorage.setItem(DEVICE_ID, id);
}

/** Pide Face ID y devuelve el token del dispositivo. */
export async function readDeviceToken() {
  const c = await NativeBiometric.getSecureCredentials({ server: DEVICE_SERVER, reason: "Entrar a Finanzas", title: "Entrar a Finanzas" });
  return c.password;
}

export async function forgetDevice() {
  localStorage.removeItem(DEVICE_ID);
  await NativeBiometric.deleteCredentials({ server: DEVICE_SERVER }).catch(() => {});
}

// ---- Teclado ----
// Con el teclado abierto la vista se achica (no se desplaza), así el encabezado no se mete bajo la
// isla dinámica; la barra inferior se oculta mientras escribes.
export function setupKeyboard() {
  if (!isNative) return;
  const root = document.documentElement;
  Keyboard.addListener("keyboardWillShow", () => root.classList.add("keyboard-open"));
  Keyboard.addListener("keyboardWillHide", () => root.classList.remove("keyboard-open"));
}
