import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5199,
    strictPort: true,
    // Without this, a file read while it is still being saved can be served half empty
    // until the server restarts, and the app shows a blank page (seen on Windows).
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 20 } },
  },
  // The landing page is at the root; the editor is at /app/.
  build: { target: "es2022", sourcemap: true, rollupOptions: { input: { site: "index.html", app: "app/index.html" } } },
});
