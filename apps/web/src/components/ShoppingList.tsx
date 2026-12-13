import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../lib/api";
import { haptic, toast } from "../lib/feedback";
import { formatMoney } from "../lib/money";
import { useApp } from "../lib/app";
import { fractionDigits } from "../lib/money";
import { monthLabel } from "../lib/dates";
import { accruedBudgets, defaultWeekIndex, monthWeeks } from "../lib/weeks";
import { AmountInput, ErrorText, Icon, Money, Sheet, useAsync } from "./ui";

type Item = { id: string; name: string; price: number; bought: { week: string; price: number }[] };
type Group = { id: string; name: string; weekly: number; items: Item[] };

/** Plantilla de alimentación (montos semanales en euros). */
const FOOD_TEMPLATE = [
  { name: "🥩 Proteínas", euros: 26 },
  { name: "🥦 Verduras", euros: 16 },
  { name: "🍎 Frutas", euros: 10 },
  { name: "🍝 Carbohidratos", euros: 9 },
  { name: "🥛 Líquidos", euros: 9 },
  { name: "🛒 Extras", euros: 4 },
];

/** Ideas de grupos según la categoría: se crean con un toque y luego se editan. */
const SUGGESTIONS: [RegExp, string[]][] = [
  [/transporte|auto|coche|carro/, ["⛽ Combustible", "🚌 Transporte público", "🔧 Mantenimiento"]],
  [/hogar|casa/, ["🧽 Limpieza", "🧴 Higiene", "🔨 Arreglos"]],
  [/servicio/, ["💡 Luz", "💧 Agua", "📱 Teléfono e internet"]],
  [/salud/, ["💊 Farmacia", "🩺 Consultas"]],
  [/educacion|estudio/, ["📚 Material", "🎓 Cursos"]],
  [/ocio|entretenimiento/, ["🍿 Salidas", "🎮 Suscripciones"]],
  [/compra|ropa/, ["👕 Ropa", "🏠 Para casa"]],
];
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const isFood = (category: string) => /comida|aliment|supermercado|mercado/.test(normalize(category));
const suggestionsFor = (category: string) => SUGGESTIONS.find(([re]) => re.test(normalize(category)))?.[1] ?? [];

const boughtIn = (item: Item, week: string) => item.bought.find((b) => b.week === week);

/**
 * Lista de compras de una categoría, ordenada por las semanas del mes.
 * Cada semana recibe la parte del presupuesto mensual que le toca por días; lo que no gastas pasa a la siguiente.
 * Solo se pone en rojo si lo comprado supera lo que te corresponde hasta esa semana.
 * Marcar un producto registra su gasto en la categoría; desmarcarlo lo borra.
 */
export function ShoppingList({ category, monthly, onChange }: { category: string; monthly: number; onChange?: () => void }) {
  const { user, month } = useApp();
  const list = useAsync(() => api.get<{ groups: Group[] }>("/shopping", { params: { category, month } }).then((r) => r.data.groups), [category, month]);
  const weeks = monthWeeks(month);
  const [weekIndex, setWeekIndex] = useState(() => defaultWeekIndex(month, weeks));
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
  function updateItem(groupId: string, itemId: string, fn: (i: Item) => Item | null) {
    list.setData(
      (groups ?? []).map((g) => (g.id !== groupId ? g : { ...g, items: g.items.flatMap((i) => (i.id !== itemId ? [i] : (fn(i) ?? []))) })),
    );
  }

  function toggle(groupId: string, item: Item, week: string) {
    const checked = !boughtIn(item, week);
    if (checked && item.price > 0) toast("success", `${item.name} comprado`, `Gasto de ${formatMoney(item.price, user?.currency ?? "EUR")} en ${category}`);
    else haptic("select");
    updateItem(groupId, item.id, (i) => ({ ...i, bought: checked ? [...i.bought, { week, price: i.price }] : i.bought.filter((b) => b.week !== week) }));
    return run(() => api.put(`/shopping/items/${item.id}/check`, { week, checked })).then(() => onChange?.());
  }

  function applyTemplate() {
    const currency = user?.currency ?? "EUR";
    const factor = 10 ** fractionDigits(currency);
    const groups = FOOD_TEMPLATE.map((g) => ({ name: g.name, weekly: currency === "EUR" ? g.euros * factor : 0 }));
    return run(() => api.post("/shopping/groups", { category, groups }));
  }

  if (!groups) return <p className="py-6 text-center text-sm text-zinc-500">{list.error ? errorMessage(list.error) : "Cargando…"}</p>;

  const index = Math.min(weekIndex, weeks.length - 1);
  const week = weeks[index];
  const items = groups.flatMap((g) => g.items);
  const spentIn = (key: string) => items.reduce((s, i) => s + (boughtIn(i, key)?.price ?? 0), 0);
  const weekSpent = weeks.map((w) => spentIn(w.key));
  const accrued = accruedBudgets(monthly, weeks);
  const monthSpent = weekSpent.reduce((s, x) => s + x, 0);

  // Semana elegida: lo que le toca + lo que sobró (o faltó) de las anteriores
  const share = accrued[index] - (index ? accrued[index - 1] : 0);
  const carried = (index ? accrued[index - 1] : 0) - weekSpent.slice(0, index).reduce((s, x) => s + x, 0);
  const available = share + carried;
  const left = available - weekSpent[index];

  // Mes: rojo solo si lo comprado supera lo que corresponde hasta la semana de hoy
  const todayIndex = defaultWeekIndex(month, weeks);
  const dueSoFar = accrued[todayIndex];
  const daysIn = weeks.reduce((s, w) => s + w.days, 0);
  const fullWeek = Math.round((monthly * 7) / daysIn);
  const groupsTotal = groups.reduce((s, g) => s + g.weekly, 0);
  const monthName = monthLabel(month).split(" ")[0];
  const short = monthName.slice(0, 3).toLowerCase();
  const food = isFood(category);
  const ideas = food ? [] : suggestionsFor(category);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
        {monthly > 0 ? (
          <>
            <p>
              {monthName}: <Money value={monthly} className="font-semibold" /> · comprado <Money value={monthSpent} className="font-semibold" />
            </p>
            <p className={`mt-0.5 text-xs ${monthSpent > dueSoFar ? "text-red-600" : "text-zinc-500"}`}>
              Hasta esta semana te corresponden <Money value={dueSoFar} />
              {monthSpent > dueSoFar ? <> · vas <Money value={monthSpent - dueSoFar} /> por encima</> : <> · vas bien</>}
            </p>
            {groupsTotal > fullWeek && (
              <p className="mt-0.5 text-xs text-amber-600">
                Tus grupos suman <Money value={groupsTotal} /> a la semana; una semana completa te da <Money value={fullWeek} />.
              </p>
            )}
          </>
        ) : (
          <p className="text-zinc-500">Asigna un presupuesto a {category} para repartirlo por semanas.</p>
        )}
      </div>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Semanas del mes">
        {weeks.map((w, i) => (
          <button
            key={w.key}
            role="tab"
            aria-selected={i === index}
            onClick={() => setWeekIndex(i)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-left text-xs transition ${i === index ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
          >
            <span className="block font-semibold">
              Sem {i + 1}
              {i === todayIndex && <span className="ml-1 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" />}
            </span>
            <span className="block opacity-75">{w.from}–{w.to} {short}</span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl p-3 text-sm ring-1 ring-zinc-200 dark:ring-zinc-800">
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-medium">Semana {index + 1} · {week.from}–{week.to} {short}</p>
          <p className={`font-semibold ${left < 0 ? "text-red-600" : weekSpent[index] > 0 ? "text-emerald-600" : ""}`}>
            {left < 0 ? <>Te pasaste <Money value={-left} /></> : <>Quedan <Money value={left} /></>}
          </p>
        </div>
        {monthly > 0 && (
          <p className="mt-0.5 text-xs text-zinc-500">
            Te tocan <Money value={share} /> ({week.days} {week.days === 1 ? "día" : "días"})
            {carried > 0 && <> + <Money value={carried} /> que sobró</>}
            {carried < 0 && <> − <Money value={-carried} /> que faltó</>}
            {" · "}comprado <Money value={weekSpent[index]} />
          </p>
        )}
      </div>

      <ErrorText>{error}</ErrorText>

      {groups.length === 0 && (
        <div className="space-y-3 py-2 text-center">
          <p className="text-sm text-zinc-500">
            Organiza {category} en grupos{food ? " (Proteínas, Verduras…)" : ""}, agrega lo que necesitas y márcalo cada semana.
          </p>
          <button className="btn btn-primary w-full py-3" onClick={() => setEditing("new")}>
            <Icon name="plus" className="size-4" /> Crear mi primer grupo
          </button>
          {food && (
            <button className="btn btn-ghost w-full py-3" onClick={applyTemplate}>
              Usar plantilla de alimentación
            </button>
          )}
          {ideas.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs text-zinc-400">O empieza con una idea:</p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {ideas.map((name) => (
                  <button
                    key={name}
                    className="rounded-full bg-zinc-100 px-3 py-1.5 text-sm dark:bg-zinc-800"
                    onClick={() => run(() => api.post("/shopping/groups", { category, groups: [{ name, weekly: 0 }] }))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {groups.map((g) => {
        // Las semanas cortas (inicio o fin de mes) reciben la parte de sus días
        const budget = Math.round((g.weekly * week.days) / 7);
        const spent = g.items.reduce((s, i) => s + (boughtIn(i, week.key)?.price ?? 0), 0);
        const groupLeft = budget - spent;
        return (
          <section key={g.id} className="rounded-2xl ring-1 ring-zinc-200 dark:ring-zinc-800">
            <button className="flex w-full items-start justify-between gap-2 px-3.5 pt-3 pb-1.5 text-left" onClick={() => setEditing(g)}>
              <span className="font-medium">{g.name}</span>
              <span className="flex items-start gap-1.5 text-right">
                <span>
                  {g.weekly > 0 ? (
                    <>
                      <span className={`block text-sm font-semibold ${groupLeft < 0 ? "text-red-600" : spent > 0 ? "text-emerald-600" : ""}`}>
                        {groupLeft < 0 ? <>Te pasaste <Money value={-groupLeft} /></> : <>Quedan <Money value={groupLeft} /></>}
                      </span>
                      <span className="block text-xs text-zinc-500">de <Money value={budget} /> esta semana</span>
                    </>
                  ) : spent > 0 ? (
                    <span className="block text-sm text-zinc-500">Comprado <Money value={spent} /></span>
                  ) : null}
                </span>
                <Icon name="pencil" className="mt-0.5 size-3.5 text-zinc-500" />
              </span>
            </button>
            <ul>
              {g.items.map((i) => {
                const b = boughtIn(i, week.key);
                return (
                  <li key={i.id} className="flex items-center gap-1 pr-1.5 pl-3.5">
                    <button className="flex flex-1 items-center gap-3 py-2 text-left" onClick={() => toggle(g.id, i, week.key)} role="checkbox" aria-checked={Boolean(b)}>
                      <span className={`grid size-5 shrink-0 place-items-center rounded-md ring-1 transition ${b ? "bg-emerald-500 text-white ring-emerald-500" : "ring-zinc-300 dark:ring-zinc-600"}`}>
                        {b && <Icon name="check" className="size-3.5" />}
                      </span>
                      <span className={`flex-1 text-sm ${b ? "text-zinc-400 line-through" : ""}`}>{i.name}</span>
                      {(b?.price ?? i.price) > 0 && <Money value={b?.price ?? i.price} className={`text-sm ${b ? "text-zinc-400" : "text-zinc-500"}`} />}
                    </button>
                    <button className="rounded-full p-2 text-zinc-400" aria-label={`Editar ${i.name}`} onClick={() => setEditingItem({ groupId: g.id, item: i })}>
                      <Icon name="pencil" className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <AddItem onAdd={(name, price) => run(() => api.post(`/shopping/groups/${g.id}/items`, { name, price }))} />
          </section>
        );
      })}

      {groups.length > 0 && (
        <button className="w-full text-sm font-medium" onClick={() => setEditing("new")}>+ Agregar grupo</button>
      )}

      <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <p className="text-center text-xs text-zinc-400">
          Al marcar un producto se registra el gasto en {category} con su precio; al desmarcarlo, se borra. Si el ticket fue distinto, corrige el precio con el lápiz.
          Lo que marcas se guarda en su semana: el lunes empiezas con la lista desmarcada.
        </p>
      </div>

      <Sheet open={editingItem !== null} onClose={() => setEditingItem(null)} title="Editar producto">
        {editingItem && (
          <ItemForm
            key={editingItem.item.id}
            item={editingItem.item}
            onSave={(body) => {
              updateItem(editingItem.groupId, editingItem.item.id, (i) => ({ ...i, ...body }));
              run(() => api.patch(`/shopping/items/${editingItem.item.id}`, body));
              setEditingItem(null);
            }}
            onDelete={() => {
              if (!confirm(`¿Seguro que quieres eliminar «${editingItem.item.name}» de la lista?`)) return;
              updateItem(editingItem.groupId, editingItem.item.id, () => null);
              run(() => api.delete(`/shopping/items/${editingItem.item.id}`));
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
      <input className="field" placeholder="Nombre del grupo (p. ej. 🧽 Limpieza)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!group} />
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
      <p className="text-xs text-zinc-500">Al marcarlo como comprado se registra un gasto con este precio. Cambiarlo aquí también corrige lo ya marcado este mes.</p>
      <button className="btn btn-primary w-full py-3.5">Guardar</button>
      <button type="button" className="btn w-full text-red-600" onClick={onDelete}>
        <Icon name="trash" className="size-4" /> Borrar producto
      </button>
    </form>
  );
}
