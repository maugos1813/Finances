import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useApp } from "../lib/app";
import { currentMonth, monthLabel, shiftMonth } from "../lib/dates";
import { AccountPanel } from "./AccountPanel";
import { AlertsBell } from "./Alerts";
import { Toaster } from "./Toaster";
import { Icon } from "./ui";

const tabs = [
  { to: "/", label: "Inicio", icon: "home" },
  { to: "/ingresos", label: "Ingresos", icon: "in" },
  { to: "/gastos", label: "Gastos", icon: "out" },
  { to: "/presupuesto", label: "Presupuesto", icon: "pie" },
  { to: "/ahorro", label: "Ahorro", icon: "piggy" },
];

export function Layout() {
  const { month, setMonth, hidden, toggleHidden } = useApp();
  const { pathname } = useLocation();
  const monthless = ["/ahorro", "/historial"].includes(pathname) || pathname.startsWith("/resumen");
  const [account, setAccount] = useState(false);
  useEffect(() => setAccount(false), [pathname]);
  const isCurrent = month === currentMonth();
  return (
    <div className="mx-auto min-h-dvh max-w-md pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 print:hidden flex items-center justify-between bg-zinc-50/85 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 backdrop-blur dark:bg-zinc-950/85">
        <button className="shrink-0 rounded-xl p-1 active:scale-95 transition" onClick={() => setAccount(true)} aria-label="Cuenta y configuración">
          <img src="/icon.svg" alt="" className="size-8 rounded-[10px] ring-1 ring-zinc-200 dark:ring-zinc-700" />
        </button>
        <div className={`flex items-center ${monthless ? "invisible" : ""}`}>
          <button className="rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mes anterior">
            <Icon name="left" />
          </button>
          <button className="min-w-32 text-center font-semibold" onClick={() => setMonth(currentMonth())} title="Ir al mes actual">
            {monthLabel(month)}
            {!isCurrent && <span className="block text-[11px] font-normal text-zinc-400">toca para volver a hoy</span>}
          </button>
          <button className="rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mes siguiente">
            <Icon name="right" />
          </button>
        </div>
        <div className="flex items-center">
          <AlertsBell />
          <button className="rounded-full p-2 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800" onClick={toggleHidden} aria-label={hidden ? "Mostrar montos" : "Ocultar montos"}>
            <Icon name={hidden ? "eyeOff" : "eye"} />
          </button>
        </div>
      </header>

      <AccountPanel open={account} onClose={() => setAccount(false)} />
      <Toaster />
      <main className="px-4 pt-2">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 print:hidden [.keyboard-open_&]:hidden border-t border-zinc-200/70 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition ${isActive ? "text-zinc-900 dark:text-white" : "text-zinc-400"}`
              }
            >
              <Icon name={t.icon} className="size-[22px]" />
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
