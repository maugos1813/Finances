import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

export type Category = { id: string; name: string; expenses: number; recurring: number; locked: boolean };

// Lista compartida por todas las pantallas: se pide una vez y se recarga tras cada cambio.
let items: Category[] | null = null;
/** Sube cada vez que se crea, renombra o borra una categoría: las listas de gastos se vuelven a pedir. */
let version = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function reloadCategories() {
  loading = api
    .get<{ items: Category[] }>("/categories")
    .then((r) => {
      items = r.data.items;
      emit();
    })
    .finally(() => (loading = null));
  return loading;
}

export function markCategoriesChanged() {
  version++;
  emit();
}

/** Al cambiar de usuario se descarta la lista anterior. */
export function resetCategories() {
  items = null;
  emit();
  if (listeners.size) reloadCategories().catch(() => {});
}

export function useCategories() {
  const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
  const list = useSyncExternalStore(subscribe, () => items);
  const v = useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    if (!items && !loading) reloadCategories().catch(() => {});
  }, []);
  return { items: list, names: list?.map((c) => c.name) ?? [], version: v };
}
