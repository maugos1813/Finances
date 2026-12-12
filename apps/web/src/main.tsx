import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import "./index.css";
import { AppProvider, useApp } from "./lib/app";
import { setupKeyboard } from "./lib/native";
import { Layout } from "./components/Layout";
import { Splash } from "./components/Splash";
import { Login } from "./pages/Login";
import { Home } from "./pages/Home";
import { Incomes } from "./pages/Incomes";
import { Expenses } from "./pages/Expenses";
import { Settings } from "./pages/Settings";
import { Budget } from "./pages/Budget";
import { Savings } from "./pages/Savings";
import { History } from "./pages/History";
import { Privacy } from "./pages/Privacy";

function Router() {
  const { user, loading, bootError, retry } = useApp();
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
        <Route path="ajustes" element={<Settings />} />
        <Route path="ahorro" element={<Savings />} />
        <Route path="historial" element={<History />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

setupKeyboard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppProvider>
      <BrowserRouter>
        <Router />
      </BrowserRouter>
    </AppProvider>
  </StrictMode>,
);
