export type User = { id: string; email: string; name: string | null; currency: string; titheRate: number };
export type Tithe = {
  id: string; incomeId: string; amount: number; kind: "BASE" | "AJUSTE";
  paid: boolean; paidAt: string | null; receiptKey: string | null; createdAt: string;
};
export type Income = {
  id: string; amount: number; source: string; date: string; titheRate: number; note: string | null; tithes: Tithe[];
  closeId: string | null;
};
export type Expense = { id: string; amount: number; category: string; note: string | null; date: string; recurringId: string | null; closeId: string | null };
export type Summary = {
  income: number; incomeCount: number; spent: number; expenseCount: number; available: number;
  tithe: { total: number; paid: number; pending: number };
  byCategory: { category: string; amount: number }[];
};

export type MonthClose = { action: "CARRY" | "SAVE" | "NONE"; available: number; closedAt: string };
export type SummaryV2 = Summary & { budgetTotal: number; savingsTotal: number; closed: MonthClose | null };
export type BudgetItem = { category: string; budget: number; spent: number };
export type Budgets = { month: string; items: BudgetItem[]; budgetTotal: number; afterTithe: number; toAssign: number; unbudgetedSpent: number };
export type Recurring = { id: string; amount: number; category: string; note: string; dayOfMonth: number; active: boolean; startMonth: string };
export type Alert = {
  id: string; level: "danger" | "warning" | "info"; title: string; text: string;
  amount?: number; link?: string; action?: { type: "close"; month: string };
};
