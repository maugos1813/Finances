import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // En desarrollo, /api va al servidor Express (mismo origen: cookies y Face ID funcionan igual que en producción)
    proxy: { "/api": "http://localhost:3000" },
  },
});
