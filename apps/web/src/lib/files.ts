import { api } from "./api";
import { isNative } from "./native";

/**
 * Abre un comprobante. `path` es "/tithes/ID" o "/expenses/ID".
 * En el iPhone se abre en una hoja del navegador del sistema.
 */
export async function openReceipt(path: string) {
  if (!isNative) return void window.open(`/api${path}/receipt`, "_blank", "noopener");
  const { Browser } = await import("@capacitor/browser");
  const { data } = await api.get<{ url: string }>(`${path}/receipt`, { params: { format: "json" } });
  await Browser.open({ url: data.url, presentationStyle: "popover" });
}

/** En el iPhone: descarga el CSV del año y abre el menú Compartir (Archivos, Mail, WhatsApp…). */
export async function shareYearCsv(year: number) {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { data } = await api.get<string>("/export", { params: { year }, responseType: "text" });
  const { uri } = await Filesystem.writeFile({ path: `finanzas-${year}.csv`, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: `Finanzas ${year}`, files: [uri] });
}
