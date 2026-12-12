/** All amounts use the account currency's smallest unit. Future dated expenses are reserved. */
export function dailyBudget(budget: number, spent: number, spentToday: number, daysLeft: number) {
  const balance = budget - spent;
  const allowance = Math.max(0, Math.round((balance + spentToday) / daysLeft));
  return {
    today: Math.max(0, Math.min(balance, allowance - spentToday)),
    excess: Math.max(0, spentToday - allowance),
    spentToday,
    balance,
    tomorrow: daysLeft > 1 ? Math.max(0, Math.round(balance / (daysLeft - 1))) : null,
  };
}

export function remainingDays(month: string, day: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number, 0).getDate() - day + 1;
}
