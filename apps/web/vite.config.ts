import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { docs, docsEntries } from "./guide/plugin.ts";
import { memoryStore, shareHandler } from "../../packages/engine/src/sharing.ts";

/** While developing, client links are served from memory by the same code that runs online. */
function clientLinks(): Plugin {
  const handle = shareHandler(memoryStore());
  return {
    name: "viewport-client-links",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (/^\/r\/[0-9a-f]+$/.test(req.url ?? "")) req.url = "/r/index.html";
        if (!req.url?.startsWith("/api/share")) return next();
        const chunks: Uint8Array[] = [];
        for await (const chunk of req) chunks.push(chunk as Uint8Array);
        const init = { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? await new Blob(chunks as BlobPart[]).text() : undefined };
        const response = await handle(new Request(`http://localhost${req.url}`, init));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), clientLinks(), docs()],
  server: {
    port: 5199,
    strictPort: true,
    // Without this, a file read while it is still being saved can be served half empty
    // until the server restarts, and the app shows a blank page (seen on Windows).
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 20 } },
  },
  // The landing page is at the root, the editor at /app/ and the docs at /docs/.
  build: { target: "es2022", sourcemap: true, rollupOptions: { input: { site: "index.html", app: "app/index.html", review: "r/index.html", guide: "guide/index.html", lost: "404.html", ...docsEntries() } } },
});
