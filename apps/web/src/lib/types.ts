export type User = { id: string; email: string; name: string | null; currency: string; titheRate: number };
export type Tithe = {
  id: string; incomeId: string; amount: number; kind: "BASE" | "AJUSTE";
  paid: boolean; paidAt: string | null; receiptKey: string | null; createdAt: string;
};
export type Income = {
  id: string; amount: number; source: string; date: string; titheRate: number; note: string | null; tithes: Tithe[];
  closeId: string | null;
};
export type Expense = {
  id: string; amount: number; category: string; note: string | null; date: string; recurringId: string | null; closeId: string | null;
  paid: boolean; paidAt: string | null; receiptKey: string | null;
};
export type Summary = {
  income: number; incomeCount: number; spent: number; expenseCount: number; available: number;
  /** Diezmo separado solo (antes del cambio) */
  tithe: { total: number; paid: number; pending: number };
  /** Todo el diezmo del mes: gastos "Diezmo" + el separado antes */
  diezmo: { total: number; paid: number; pending: number };
  byCategory: { category: string; amount: number }[];
};

export type MonthClose = { action: "CARRY" | "SAVE" | "NONE"; available: number; closedAt: string };
export type SummaryV2 = Summary & { saved: number; budgetTotal: number; savingsTotal: number; closed: MonthClose | null };
/** spent = lo pagado; pending = gastos fijos agendados aún sin pagar (no cuentan como gastado). */
export type BudgetItem = { category: string; budget: number; spent: number; pending: number };
export type Budgets = { month: string; items: BudgetItem[]; budgetTotal: number; afterTithe: number; saved: number; toAssign: number; unbudgetedSpent: number };
export type Recurring = { id: string; amount: number; category: string; note: string; dayOfMonth: number; active: boolean; startMonth: string };
export type Alert = {
  id: string; kind: "action" | "info"; level: "danger" | "warning" | "info"; title: string;
  /** {clave} se reemplaza por money[clave] con formato de moneda */
  text: string; money?: Record<string, number>;
  amount?: number; cta?: string; link?: string; state?: { category: string };
  action?: { type: "close"; month: string };
};

export type Goal = { id: string; name: string; target: number; deadline: string | null; balance: number; monthlyNeeded: number | null };
export type Savings = {
  total: number; free: number; goals: Goal[];
  entries: { id: string; amount: number; note: string; month: string | null; goal: string | null; createdAt: string; kind: "close" | "deposit" | "withdraw" | "transfer" }[];
};
export type HistoryMonth = {
  month: string; income: number; spent: number; saved: number; available: number;
  tithe: { total: number; paid: number; pending: number }; diezmo: { total: number; paid: number; pending: number };
  closed: "CARRY" | "SAVE" | "NONE" | null;
};
export type History = {
  year: number; months: HistoryMonth[];
  totals: { income: number; spent: number; saved: number; available: number; tithe: { total: number; paid: number; pending: number } };
  byCategory: { category: string; amount: number }[];
  tithes: { id: string; type: "tithe" | "expense"; amount: number; kind: "BASE" | "AJUSTE" | "GASTO"; paid: boolean; paidAt: string | null; hasReceipt: boolean; date: string; source: string }[];
};
