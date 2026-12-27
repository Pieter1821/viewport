/** Bundles the online service with the engine code it needs, so the function loads one file. */
export default {
  root: new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
  publicDir: false,
  build: { ssr: "server/share.ts", outDir: "server-dist", target: "node22", rollupOptions: { external: ["@vercel/blob"] } },
};
