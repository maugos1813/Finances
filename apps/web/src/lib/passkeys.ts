import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "./api";
import type { User } from "./types";

const HINT = "finanzas.passkey";
export const hasPasskeyHint = () => localStorage.getItem(HINT) === "1";
export const setPasskeyHint = (on: boolean) => (on ? localStorage.setItem(HINT, "1") : localStorage.removeItem(HINT));

export const supportsPasskeys = () => browserSupportsWebAuthn();
export const canUseBiometrics = async () => browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable());

export const biometricLabel = () =>
  /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? "Face ID / Touch ID" : "huella o desbloqueo facial";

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
  const { data: optionsJSON } = await api.post("/passkeys/register/options");
  const response = await startRegistration({ optionsJSON });
  await api.post("/passkeys/register/verify", { response, deviceName: deviceName() });
  setPasskeyHint(true);
}

export async function loginWithPasskey(): Promise<User> {
  const { data: optionsJSON } = await api.post("/passkeys/login/options");
  const response = await startAuthentication({ optionsJSON });
  const { data } = await api.post("/passkeys/login/verify", { response });
  setPasskeyHint(true);
  return data.user;
}
