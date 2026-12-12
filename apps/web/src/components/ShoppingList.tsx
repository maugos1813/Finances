import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { useApp } from "../lib/app";
import { fractionDigits } from "../lib/money";
import { AmountInput, ErrorText, Icon, Money, Sheet, useAsync } from "./ui";

type Item = { id: string; name: string; checked: boolean; price: number };
type Group = { id: string; name: string; weekly: number; items: Item[] };

/** Un mes tiene ~4,33 semanas (52 / 12). */
export const weeklyOf = (monthly: number) => Math.round((monthly * 12) / 52);

/** Plantilla de alimentación (montos semanales en euros). */
const FOOD_TEMPLATE = [
  { name: "🥩 Proteínas", euros: 26 },
  { name: "🥦 Verduras", euros: 16 },
  { name: "🍎 Frutas", euros: 10 },
  { name: "🍝 Carbohidratos", euros: 9 },
  { name: "🥛 Líquidos", euros: 9 },
  { name: "🛒 Extras", euros: 4 },
];

/** Lista de compras de una categoría: grupos con monto semanal y productos con casilla. */
export function ShoppingList({ category, monthly, onRegister }: { category: string; monthly: number; onRegister: (amount: number) => void }) {
  const { user } = useApp();
  const list = useAsync(() => api.get<{ groups: Group[] }>("/shopping", { params: { category } }).then((r) => r.data.groups), [category]);
  const [editing, setEditing] = useState<Group | "new" | null>(null);
  const [editingItem, setEditingItem] = useState<{ groupId: string; item: Item } | null>(null);
  const [error, setError] = useState("");
  const groups = list.data;

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
    list.reload();
  }

  /** Cambio inmediato en pantalla; luego se guarda. */
  function patchItem(groupId: string, itemId: string, change: Partial<Item> | null) {
    list.setData(
      (groups ?? []).map((g) =>
        g.id !== groupId ? g : { ...g, items: change ? g.items.map((i) => (i.id === itemId ? { ...i, ...change } : i)) : g.items.filter((i) => i.id !== itemId) },
      ),
    );
    return run(() => (change ? api.patch(`/shopping/items/${itemId}`, change) : api.delete(`/shopping/items/${itemId}`)));
  }

  function applyTemplate() {
    const currency = user?.currency ?? "EUR";
    const factor = 10 ** fractionDigits(currency);
    const groups = FOOD_TEMPLATE.map((g) => ({ name: g.name, weekly: currency === "EUR" ? g.euros * factor : 0 }));
    return run(() => api.post("/shopping/groups", { category, groups }));
  }

  function newWeek() {
    if (confirm("¿Empezar una semana nueva? Se desmarcan todos los productos; la lista se queda.")) run(() => api.post("/shopping/reset", { category }));
  }

  if (!groups) return <p className="py-6 text-center text-sm text-zinc-500">{list.error ? errorMessage(list.error) : "Cargando…"}</p>;

  const weeklyTarget = weeklyOf(monthly);
  const groupsTotal = groups.reduce((s, g) => s + g.weekly, 0);
  const items = groups.flatMap((g) => g.items);
  const done = items.filter((i) => i.checked).length;
  /** Lo comprado (marcado) con precio. */
  const bought = (list: Item[]) => list.filter((i) => i.checked).reduce((s, i) => s + i.price, 0);
  const boughtTotal = bought(items);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
        {monthly > 0 ? (
          <p>
            <Money value={monthly} /> al mes ≈ <Money value={weeklyTarget} className="font-semibold" /> a la semana
          </p>
        ) : (
          <p className="text-zinc-500">Asigna un presupuesto a {category} para ver tu monto semanal.</p>
        )}
        {boughtTotal > 0 && (
          <p className="mt-0.5">
            Comprado esta semana: <Money value={boughtTotal} className="font-medium" />
            {monthly > 0 && (
              <span className={boughtTotal > weeklyTarget ? "text-red-600" : "text-emerald-600"}>
                {" · "}
                {boughtTotal > weeklyTarget ? <>te pasaste <Money value={boughtTotal - weeklyTarget} /></> : <>quedan <Money value={weeklyTarget - boughtTotal} /></>}
              </span>
            )}
          </p>
        )}
        {groupsTotal > 0 && (
          <p className={`mt-0.5 text-xs ${monthly > 0 && groupsTotal > weeklyTarget ? "text-red-600" : "text-zinc-500"}`}>
            Tus grupos suman <Money value={groupsTotal} /> a la semana
            {monthly > 0 && groupsTotal > weeklyTarget && <> · <Money value={groupsTotal - weeklyTarget} /> más de lo presupuestado</>}
          </p>
        )}
      </div>

      <ErrorText>{error}</ErrorText>

      {groups.length === 0 && (
        <div className="space-y-2 py-2 text-center">
          <p className="text-sm text-zinc-500">Organiza tu compra semanal en grupos (Proteínas, Verduras…) y marca lo que ya compraste.</p>
          <button className="btn btn-primary w-full py-3" onClick={applyTemplate}>Usar plantilla de alimentación</button>
        </div>
      )}

      {groups.map((g) => {
        const spent = bought(g.items);
        const left = g.weekly - spent;
        const planned = g.items.reduce((s, i) => s + i.price, 0);
        return (
        <section key={g.id} className="rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800">
          <button className="flex w-full items-start justify-between gap-2 px-3.5 pt-3 pb-1.5 text-left" onClick={() => setEditing(g)}>
            <span className="font-medium">{g.name}</span>
            <span className="flex items-start gap-1.5 text-right">
              <span>
                {g.weekly > 0 ? (
                  <>
                    <span className={`block text-sm font-semibold ${left < 0 ? "text-red-600" : spent > 0 ? "text-emerald-600" : ""}`}>
                      {left < 0 ? <>Te pasaste <Money value={-left} /></> : <>Quedan <Money value={left} /></>}
                    </span>
                    <span className="block text-xs text-zinc-500">de <Money value={g.weekly} />/sem</span>
                  </>
                ) : spent > 0 ? (
                  <span className="block text-sm text-zinc-500">Gastado <Money value={spent} /></span>
                ) : null}
                {g.weekly > 0 && planned > g.weekly && (
                  <span className="block text-xs text-amber-600">Tu lista suma <Money value={planned} /></span>
                )}
              </span>
              <Icon name="pencil" className="mt-0.5 size-3.5 text-zinc-500" />
            </span>
          </button>
          <ul>
            {g.items.map((i) => (
              <li key={i.id} className="flex items-center gap-1 pr-1.5 pl-3.5">
                <button className="flex flex-1 items-center gap-3 py-2 text-left" onClick={() => patchItem(g.id, i.id, { checked: !i.checked })} role="checkbox" aria-checked={i.checked}>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-md ring-1 transition ${i.checked ? "bg-emerald-500 text-white ring-emerald-500" : "ring-zinc-300 dark:ring-zinc-600"}`}>
                    {i.checked && <Icon name="check" className="size-3.5" />}
                  </span>
                  <span className={`flex-1 text-sm ${i.checked ? "text-zinc-400 line-through" : ""}`}>{i.name}</span>
                  {i.price > 0 && <Money value={i.price} className={`text-sm ${i.checked ? "text-zinc-400" : "text-zinc-500"}`} />}
                </button>
                <button className="rounded-full p-2 text-zinc-400" aria-label={`Editar ${i.name}`} onClick={() => setEditingItem({ groupId: g.id, item: i })}>
                  <Icon name="pencil" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <AddItem onAdd={(name, price) => run(() => api.post(`/shopping/groups/${g.id}/items`, { name, price }))} />
        </section>
        );
      })}

      {groups.length > 0 && (
        <button className="w-full text-sm font-medium" onClick={() => setEditing("new")}>+ Agregar grupo</button>
      )}

      <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {items.length > 0 && <p className="text-center text-xs text-zinc-500">Comprado {done} de {items.length}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-ghost py-3 text-sm" onClick={newWeek} disabled={done === 0}>Nueva semana</button>
          <button className="btn btn-primary py-3 text-sm" onClick={() => onRegister(boughtTotal)}>Registrar compra</button>
        </div>
        <p className="text-center text-xs text-zinc-400">Marcar productos no crea gastos: «Registrar compra» abre un gasto con lo comprado para que lo ajustes al ticket.</p>
      </div>

      <Sheet open={editingItem !== null} onClose={() => setEditingItem(null)} title="Editar producto">
        {editingItem && (
          <ItemForm
            key={editingItem.item.id}
            item={editingItem.item}
            onSave={(body) => {
              patchItem(editingItem.groupId, editingItem.item.id, body);
              setEditingItem(null);
            }}
            onDelete={() => {
              if (!confirm(`¿Seguro que quieres eliminar «${editingItem.item.name}» de la lista?`)) return;
              patchItem(editingItem.groupId, editingItem.item.id, null);
              setEditingItem(null);
            }}
          />
        )}
      </Sheet>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Editar grupo" : "Nuevo grupo"}>
        {editing !== null && (
          <GroupForm
            key={editing === "new" ? "new" : editing.id}
            group={editing === "new" ? null : editing}
            onSave={(body) => run(() => (editing === "new" ? api.post("/shopping/groups", { category, groups: [body] }) : api.patch(`/shopping/groups/${editing.id}`, body))).then(() => setEditing(null))}
            onDelete={
              editing === "new"
                ? undefined
                : () => {
                    if (confirm(`¿Borrar el grupo «${editing.name}» y sus productos?`)) run(() => api.delete(`/shopping/groups/${editing.id}`)).then(() => setEditing(null));
                  }
            }
          />
        )}
      </Sheet>
    </div>
  );
}

function AddItem({ onAdd }: { onAdd: (name: string, price: number) => Promise<unknown> }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    setName("");
    setPrice(0);
    await onAdd(value, price);
  }
  return (
    <form onSubmit={submit} className="flex items-center gap-2 px-3.5 pt-1 pb-3">
      <Icon name="plus" className="size-4 shrink-0 text-zinc-400" />
      <input className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none placeholder:text-zinc-400" placeholder="Agregar producto" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} enterKeyHint="done" />
      <AmountInput compact value={price} onChange={setPrice} placeholder="Precio" />
      {name.trim() && <button className="shrink-0 text-sm font-medium">Agregar</button>}
    </form>
  );
}

function GroupForm({ group, onSave, onDelete }: { group: Group | null; onSave: (body: { name: string; weekly: number }) => void; onDelete?: () => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [weekly, setWeekly] = useState(group?.weekly ?? 0);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), weekly });
      }}
    >
      <input className="field" placeholder="Nombre (p. ej. 🥩 Proteínas)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!group} />
      <div>
        <span className="label">Monto semanal (opcional)</span>
        <AmountInput value={weekly} onChange={setWeekly} />
      </div>
      <button className="btn btn-primary w-full py-3.5">Guardar</button>
      {onDelete && (
        <button type="button" className="btn w-full text-red-600" onClick={onDelete}>
          <Icon name="trash" className="size-4" /> Borrar grupo
        </button>
      )}
    </form>
  );
}

function ItemForm({ item, onSave, onDelete }: { item: Item; onSave: (body: { name: string; price: number }) => void; onDelete: () => void }) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.price);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), price });
      }}
    >
      <input className="field" placeholder="Producto" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
      <div>
        <span className="label">Precio (opcional)</span>
        <AmountInput value={price} onChange={setPrice} />
      </div>
      <p className="text-xs text-zinc-500">Al marcarlo como comprado, su precio se descuenta de lo que queda en el grupo.</p>
      <button className="btn btn-primary w-full py-3.5">Guardar</button>
      <button type="button" className="btn w-full text-red-600" onClick={onDelete}>
        <Icon name="trash" className="size-4" /> Borrar producto
      </button>
    </form>
  );
}
