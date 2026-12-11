/**
 * Entrar con biometría. En la web usa passkeys (WebAuthn); en la app de iPhone usa
 * Face ID nativo con un token por dispositivo guardado en el llavero (ver native.ts).
 */
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "./api";
import { biometry, faceIdEnabled, forgetDevice, isNative, readDeviceToken, saveSession, storeDeviceToken } from "./native";
import type { User } from "./types";

const HINT = "finanzas.passkey";
const LABEL = "finanzas.bioLabel";
export const hasPasskeyHint = () => (isNative ? faceIdEnabled() : localStorage.getItem(HINT) === "1");
export const setPasskeyHint = (on: boolean) => (on ? localStorage.setItem(HINT, "1") : localStorage.removeItem(HINT));

export const supportsPasskeys = () => isNative || browserSupportsWebAuthn();
export async function canUseBiometrics() {
  if (!isNative) return browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable());
  const b = await biometry();
  localStorage.setItem(LABEL, b.label);
  return b.available;
}

export const biometricLabel = () =>
  isNative
    ? (localStorage.getItem(LABEL) ?? "Face ID")
    : /iPhone|iPad|Macintosh/.test(navigator.userAgent)
      ? "Face ID / Touch ID"
      : "huella o desbloqueo facial";

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Dispositivo";
}

export async function registerPasskey() {
  if (isNative) {
    const { data } = await api.post("/auth/devices", { name: `App ${deviceName()}` });
    try {
      await storeDeviceToken(data.id, "finanzas", data.token);
    } catch (e) {
      await api.delete(`/auth/devices/${data.id}`).catch(() => {});
      throw e;
    }
    return;
  }
  const { data: optionsJSON } = await api.post("/passkeys/register/options");
  const response = await startRegistration({ optionsJSON });
  await api.post("/passkeys/register/verify", { response, deviceName: deviceName() });
  setPasskeyHint(true);
}

export async function loginWithPasskey(): Promise<User> {
  if (isNative) {
    const token = await readDeviceToken();
    try {
      const { data } = await api.post("/auth/devices/login", { token });
      await saveSession(data.token);
      return data.user;
    } catch (e) {
      // El servidor ya no reconoce este iPhone (se desactivó o se borró la cuenta)
      if ((e as { response?: { status?: number } }).response?.status === 401) await forgetDevice();
      throw e;
    }
  }
  const { data: optionsJSON } = await api.post("/passkeys/login/options");
  const response = await startAuthentication({ optionsJSON });
  const { data } = await api.post("/passkeys/login/verify", { response });
  setPasskeyHint(true);
  return data.user;
}
