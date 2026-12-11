import { api } from "./api";
import { useApp } from "./app";
import { useAsync } from "../components/ui";
import type { SummaryV2 } from "./types";

/** ¿Está cerrado el mes que estoy viendo? */
export function useMonthClosed() {
  const { month } = useApp();
  const { data } = useAsync(() => api.get<SummaryV2>("/summary", { params: { month } }).then((r) => Boolean(r.data.closed)), [month]);
  return data ?? false;
}
