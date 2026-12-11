import axios, { AxiosError } from "axios";

export const api = axios.create({ baseURL: "/api", withCredentials: true });

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    if (error.response?.status === 401 && !url.startsWith("/auth/") && !url.startsWith("/passkeys/login")) onUnauthorized?.();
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
  return e instanceof Error ? e.message : "Algo salió mal";
}
