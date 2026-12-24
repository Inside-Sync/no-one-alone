import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Tests expect Vietnam clock times and CI runs in UTC. Set here, before vitest starts its workers: later is too late.
if (process.env.VITEST) process.env.TZ = "Asia/Ho_Chi_Minh";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    // Same-origin `/api/**` as on Firebase Hosting. Default: core-api on localhost:8080;
    // API_PROXY (e.g. https://noonealone.insidesync.ai in .env.local) targets a deployed one.
    proxy: {
      "/api": { target: loadEnv(mode, process.cwd(), "").API_PROXY || "http://localhost:8080", changeOrigin: true },
      // The Safety calls page (VITE_INSIDESYNC_API_URL=/insidesync-api): the InsideSync backend, whose routes live under /api.
      // INSIDESYNC_API_PROXY targets another one; default a local backend on 127.0.0.1:8080.
      "/insidesync-api": {
        target: loadEnv(mode, process.cwd(), "").INSIDESYNC_API_PROXY || "http://127.0.0.1:8080",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/insidesync-api/, "/api"),
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    globals: true,
    // Unit tests always use the mock, whatever .env.local selects for the dev server.
    env: { VITE_DATA_SOURCE: "mock" },
  },
}));
