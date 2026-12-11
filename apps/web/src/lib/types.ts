export type User = { id: string; email: string; name: string | null; currency: string; titheRate: number };
export type Tithe = {
  id: string; incomeId: string; amount: number; kind: "BASE" | "AJUSTE";
  paid: boolean; paidAt: string | null; receiptKey: string | null; createdAt: string;
};
export type Income = {
  id: string; amount: number; source: string; date: string; titheRate: number; note: string | null; tithes: Tithe[];
};
export type Expense = { id: string; amount: number; category: string; note: string | null; date: string };
export type Summary = {
  income: number; incomeCount: number; spent: number; expenseCount: number; available: number;
  tithe: { total: number; paid: number; pending: number };
  byCategory: { category: string; amount: number }[];
};
