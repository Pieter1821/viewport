// Bundle the CLI into one ESM file and copy the resvg WebAssembly beside it.
import { build } from "esbuild";
import { copyFileSync, cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/viewport.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  legalComments: "linked",
});
copyFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"), "dist/resvg.wasm");
cpSync("../engine/recipes", "dist/recipes", { recursive: true });
console.log("built dist/viewport.js");
