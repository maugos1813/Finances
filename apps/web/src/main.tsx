import { useEffect } from "react";
import { App } from "@capacitor/app";
import { currentMonth } from "./lib/dates";
import { isNative } from "./lib/native";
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
      const category = url.searchParams.get("categoria");
      if (url.host === "gasto" && category) navigate("/gastos", { state: { widgetCategory: category } });
      else if (url.host === "presupuestos") navigate("/presupuesto");
    }
    const listener = App.addListener("appUrlOpen", event => open(event.url));
    if (!launchHandled) void App.getLaunchUrl().then(result => {
      if (active && !launchHandled) {
        launchHandled = true;
        if (result) open(result.url);
      }
    });
    return () => { active = false; void listener.then(l => l.remove()); };
  }, [user?.id, setMonth, navigate]);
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
