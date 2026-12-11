import axios, { AxiosError } from "axios";
import { API_ORIGIN, isNative, saveSession, sessionToken } from "./native";

// Web: mismo dominio con cookie httpOnly. App de iPhone: servidor remoto con token "Bearer".
export const api = axios.create({ baseURL: isNative ? `${API_ORIGIN}/api` : "/api", withCredentials: !isNative });

if (isNative) {
  api.interceptors.request.use((config) => {
    config.headers.set("X-App", "ios");
    const token = sessionToken();
    if (token) config.headers.set("Authorization", `Bearer ${token}`);
    return config;
  });
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    if (error.response?.status === 401 && !url.startsWith("/auth/") && !url.startsWith("/passkeys/login")) {
      if (isNative) saveSession(null);
      onUnauthorized?.();
    }
    return Promise.reject(error);
  },
);

export function errorMessage(e: unknown): string {
  if (e instanceof AxiosError) {
    const data = e.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (!e.response) return "Sin conexión con el servidor";
  }
  if (e instanceof Error && e.name === "NotAllowedError") return "Se canceló la verificación";
  if (isNative && e instanceof Error && /cancel/i.test(e.message)) return "Se canceló la verificación";
  return e instanceof Error ? e.message : "Algo salió mal";
}
