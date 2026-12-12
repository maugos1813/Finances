import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.maugos.finanzas",
  appName: "Finanzas",
  webDir: "dist",
  ios: {
    // La app maneja las zonas seguras (notch, barra inferior) con CSS env(safe-area-inset-*)
    contentInset: "never",
    backgroundColor: "#09090b",
    scheme: "Finanzas",
  },
  plugins: {
    // Con el teclado abierto la vista se achica en vez de desplazarse (ver setupKeyboard)
    Keyboard: { resize: "native" },
    SplashScreen: { launchShowDuration: 600, backgroundColor: "#09090b", showSpinner: false },
  },
};

export default config;
