import { registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { useEffect } from "react";
import { api } from "./api";
import { isNative } from "./native";
import { currentMonth, isoDay } from "./dates";
import { dailyBudget, remainingDays } from "./dailyBudget";
import { fractionDigits } from "./money";
import type { Budgets, Expense, User } from "./types";

const bridge = registerPlugin<{ store(options: { owner: string; snapshot?: string }): Promise<void> }>("BudgetWidget");

export function useBudgetWidget(user: User | null, loading: boolean, hidden: boolean) {
  useEffect(() => {
    if (!isNative || loading) return;
    const owner = hidden ? "" : user?.id ?? "";
    let revision = 0;
    let active = true;
    async function refresh() {
      const current = ++revision;
      await bridge.store({ owner });
      if (!owner || !user || !active) return;
      const month = currentMonth();
      const params = { month };
      const { data: budgets } = await api.get<Budgets>("/budgets", { params });
      const { data } = await api.get<{ expenses: Expense[] }>("/expenses", { params });
      if (!active || current !== revision) return;
      const days = remainingDays(month, 1);
      // Todas las categorías, para poder elegirlas en el widget; las sin presupuesto van sin días
      // y el widget invita a asignarles uno.
      const categories = budgets.items.map(item => {
        if (item.budget <= 0) return { name: item.category, budget: 0, days: [] };
        const totals = Array<number>(days).fill(0);
        for (const expense of data.expenses) {
          if (expense.category === item.category && expense.paid) totals[Number(isoDay(expense.date).slice(-2)) - 1] += expense.amount;
        }
        const spent = totals.reduce((sum, amount) => sum + amount, 0);
        return { name: item.category, budget: item.budget, days: totals.map((amount, index) => dailyBudget(item.budget, spent, amount, days - index)) };
      });
      const snapshot = { month, currency: user.currency, digits: fractionDigits(user.currency), categories };
      await bridge.store({ owner, snapshot: JSON.stringify(snapshot) });
    }
    const sync = () => { void refresh().catch(error => console.warn("Actualización del widget pendiente", error)); };
    sync();
    const listener = App.addListener("appStateChange", ({ isActive }) => { if (isActive) sync(); });
    const interceptor = api.interceptors.response.use(response => {
      if (response.config.method !== "get" && /^\/(expenses|budgets|categories|months|recurring)(\/|$)/.test(response.config.url ?? "")) sync();
      return response;
    });
    const timer = window.setInterval(sync, 5 * 60_000);
    return () => {
      active = false;
      clearInterval(timer);
      api.interceptors.response.eject(interceptor);
      void listener.then(l => l.remove());
    };
  }, [user?.id, user?.currency, hidden, loading]);
}
