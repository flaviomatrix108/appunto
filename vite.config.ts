import { defineConfig } from "vite";

// Configurazione pensata per Tauri: porta fissa e niente schermo pulito,
// così gli errori di Rust restano visibili nel terminale.
export default defineConfig({
  root: "ui",
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/target/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2021",
    chunkSizeWarningLimit: 2000,
  },
});
