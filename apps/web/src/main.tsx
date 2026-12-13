import { useEffect } from "react";
import { App } from "@capacitor/app";
import { currentMonth } from "./lib/dates";
import { isNative } from "./lib/native";
import { parseAmount, quickLink } from "./lib/quickAdd";
import { fractionDigits } from "./lib/money";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import "./index.css";
import { AppProvider, useApp } from "./lib/app";
import { setupKeyboard } from "./lib/native";
import { applyTheme } from "./lib/theme";
import { Layout } from "./components/Layout";
import { Splash } from "./components/Splash";
import { Login } from "./pages/Login";
import { Home } from "./pages/Home";
import { Incomes } from "./pages/Incomes";
import { Expenses } from "./pages/Expenses";
import { Budget } from "./pages/Budget";
import { Savings } from "./pages/Savings";
import { History } from "./pages/History";
import { MonthSummary } from "./pages/MonthSummary";
import { Privacy } from "./pages/Privacy";

let launchHandled = false;

function Router() {
  const { user, loading, bootError, retry } = useApp();
  const navigate = useNavigate();
  const { setMonth } = useApp();
  useEffect(() => {
    if (!isNative || !user) return;
    let active = true;
    function open(raw: string) {
      if (!active) return;
      const url = new URL(raw);
      if (url.protocol !== "finanzaswidget:") return;
      setMonth(currentMonth());
      // gasto?categoria=…&importe=…&comercio=… (widget, Siri o la automatización de Wallet en Atajos)
      if (url.host === "gasto") {
        const digits = fractionDigits(user?.currency ?? "EUR");
        navigate("/gastos", {
          state: {
            widgetCategory: url.searchParams.get("categoria") ?? "",
            widgetAmount: parseAmount(url.searchParams.get("importe"), digits),
            widgetNote: url.searchParams.get("comercio") ?? "",
          },
        });
      } else if (url.host === "presupuestos") navigate("/presupuesto");
    }
    const takePending = () => void quickLink.take().then(r => { if (r.url) open(r.url); }).catch(() => {});
    const listener = App.addListener("appUrlOpen", event => open(event.url));
    const pending = quickLink.addListener("pending", takePending);
    const resumed = App.addListener("appStateChange", ({ isActive }) => { if (isActive) takePending(); });
    takePending();
    if (!launchHandled) void App.getLaunchUrl().then(result => {
      if (active && !launchHandled) {
        launchHandled = true;
        if (result) open(result.url);
      }
    });
    return () => {
      active = false;
      for (const l of [listener, pending, resumed]) void l.then(x => x.remove());
    };
  }, [user?.id, user?.currency, setMonth, navigate]);
  const { pathname } = useLocation();
  if (pathname === "/privacidad") return <Privacy />;
  if (loading || bootError) return <Splash error={bootError && !loading} onRetry={retry} />;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="ingresos" element={<Incomes />} />
        <Route path="gastos" element={<Expenses />} />
        <Route path="presupuesto" element={<Budget />} />
        <Route path="ajustes" element={<Navigate to="/" replace />} />
        <Route path="ahorro" element={<Savings />} />
        <Route path="historial" element={<History />} />
        <Route path="resumen/:month" element={<MonthSummary />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

setupKeyboard();
applyTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppProvider>
      <BrowserRouter>
        <Router />
      </BrowserRouter>
    </AppProvider>
  </StrictMode>,
);
