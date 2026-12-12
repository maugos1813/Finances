import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { markCategoriesChanged, reloadCategories, useCategories, type Category } from "../lib/categories";
import { Chips, ErrorText, Icon, Sheet } from "./ui";

/** Qué pasó con una categoría, para que el formulario abierto actualice su selección. */
export type CategoryChange = { from: string; to: string | null };

function usage(c: Category) {
  const parts = [];
  if (c.expenses) parts.push(`${c.expenses} ${c.expenses === 1 ? "gasto" : "gastos"}`);
  if (c.recurring) parts.push(`${c.recurring} ${c.recurring === 1 ? "fijo" : "fijos"}`);
  return parts.length ? parts.join(" · ") : "Sin gastos";
}

/** Agregar, renombrar y eliminar categorías. */
export function CategoryManager({ onChange }: { onChange?: (c: CategoryChange) => void }) {
  const { items } = useCategories();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Al abrir, cuentas de gastos al día
  useEffect(() => {
    reloadCategories().catch(() => {});
  }, []);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await reloadCategories();
      markCategoriesChanged();
      return true;
    } catch (err) {
      setError(errorMessage(err).replace(/^name: /, ""));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (await run(() => api.post("/categories", { name }))) setNewName("");
  }

  if (!items) return <p className="py-6 text-center text-sm text-zinc-500">Cargando…</p>;

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex gap-2">
        <input className="field min-w-0 flex-1" placeholder="Nueva categoría" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
        <button className="btn btn-primary shrink-0 px-4" disabled={busy || !newName.trim()}>
          <Icon name="plus" className="size-4" /> Agregar
        </button>
      </form>
      <ErrorText>{error}</ErrorText>

      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {items.map((c) =>
          editing === c.id ? (
            <RenameRow
              key={c.id}
              category={c}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={async (name) => {
                if (await run(() => api.patch(`/categories/${c.id}`, { name }))) {
                  setEditing(null);
                  onChange?.({ from: c.name, to: name.trim() });
                }
              }}
            />
          ) : deleting === c.id ? (
            <DeleteRow
              key={c.id}
              category={c}
              others={items.filter((o) => o.id !== c.id)}
              busy={busy}
              onCancel={() => setDeleting(null)}
              onDelete={async (target) => {
                const params = target ? { moveTo: target.id } : undefined;
                if (await run(() => api.delete(`/categories/${c.id}`, { params }))) {
                  setDeleting(null);
                  onChange?.({ from: c.name, to: target?.name ?? null });
                }
              }}
            />
          ) : (
            <li key={c.id} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="text-xs text-zinc-500">{c.locked ? "La usa la app para el diezmo" : usage(c)}</p>
              </div>
              {c.locked ? (
                <Icon name="lock" className="mr-2 size-4 text-zinc-400" />
              ) : (
                <>
                  <button type="button" className="rounded-full p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => { setError(""); setDeleting(null); setEditing(c.id); }} aria-label={`Renombrar ${c.name}`}>
                    <Icon name="pencil" className="size-4" />
                  </button>
                  <button type="button" className="rounded-full p-2 text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40" onClick={() => { setError(""); setEditing(null); setDeleting(c.id); }} aria-label={`Eliminar ${c.name}`}>
                    <Icon name="trash" className="size-4" />
                  </button>
                </>
              )}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

function RenameRow({ category, busy, onSave, onCancel }: { category: Category; busy: boolean; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(category.name);
  return (
    <li className="py-2.5">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name);
        }}
      >
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
        {(category.expenses > 0 || category.recurring > 0) && <p className="text-xs text-zinc-500">Sus gastos pasarán al nuevo nombre.</p>}
        <div className="flex gap-2">
          <button type="button" className="btn flex-1 bg-zinc-100 dark:bg-zinc-800" onClick={onCancel}>Cancelar</button>
          <button className="btn btn-primary flex-1" disabled={busy || !name.trim()}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </li>
  );
}

function DeleteRow({ category, others, busy, onDelete, onCancel }: { category: Category; others: Category[]; busy: boolean; onDelete: (target: Category | null) => void; onCancel: () => void }) {
  const inUse = category.expenses > 0 || category.recurring > 0;
  const fallback = others.find((o) => o.name === "Otros") ?? others.find((o) => !o.locked) ?? null;
  const [target, setTarget] = useState(fallback?.name ?? "");
  const chosen = others.find((o) => o.name === target) ?? null;
  return (
    <li className="space-y-3 rounded-2xl bg-red-50/60 p-3 dark:bg-red-950/20">
      <p className="text-sm">
        ¿Eliminar <b>{category.name}</b>?
      </p>
      {inUse && (
        <div>
          <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">Tiene {usage(category).toLowerCase()}. ¿A qué categoría los pasamos?</p>
          <Chips options={others.map((o) => o.name)} value={target} onChange={setTarget} />
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn flex-1 bg-white dark:bg-zinc-800" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn flex-1 bg-red-600 text-white hover:bg-red-700" disabled={busy || (inUse && !chosen)} onClick={() => onDelete(inUse ? chosen : null)}>
          {busy ? "Eliminando…" : "Eliminar"}
        </button>
      </div>
    </li>
  );
}

/**
 * Selector de categoría para los formularios, con acceso directo a "Editar categorías".
 * Si llega vacío, elige una predeterminada en cuanto carga la lista.
 */
export function CategoryPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { names } = useCategories();
  const [managing, setManaging] = useState(false);

  useEffect(() => {
    if (!value && names.length) onChange(names.includes("Comida") ? "Comida" : (names.find((n) => n !== "Diezmo") ?? names[0]));
  }, [value, names, onChange]);

  // Un gasto antiguo puede tener una categoría que ya no está en la lista: la mostramos igual.
  const options = value && names.length && !names.includes(value) ? [...names, value] : names;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-zinc-500 uppercase">Categoría</span>
        <button type="button" className="flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white" onClick={() => setManaging(true)}>
          <Icon name="pencil" className="size-3.5" /> Editar
        </button>
      </div>
      <Chips options={options} value={value} onChange={onChange} />
      <Sheet open={managing} onClose={() => setManaging(false)} title="Categorías">
        <CategoryManager
          onChange={({ from, to }) => {
            if (from === value) onChange(to ?? "");
          }}
        />
      </Sheet>
    </div>
  );
}
