/**
 * Writes the copyright and licence notices of everything shipped, so that they travel with the
 * built site. Runs as part of the web build and serves them at /licences.txt.
 *
 * It reads the installed packages itself: `pnpm licenses` needs the package store, which a
 * build machine with a restored cache may not have.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

/** Where a package is installed, as seen from the folder that asks for it. */
function find(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, "node_modules", name);
    if (existsSync(join(at, "package.json"))) return realpathSync(at);
    if (dir === dirname(dir)) return null;
  }
}

const found = new Map();
const visit = (from) => {
  const own = manifest(from);
  for (const name of Object.keys({ ...own.dependencies, ...own.optionalDependencies, ...own.peerDependencies })) {
    // What is not installed is not shipped.
    const dir = find(name, from);
    if (!dir) continue;
    const info = manifest(dir);
    const key = `${info.name} ${info.version}`;
    if (found.has(key)) continue;
    // The project's own packages are followed, not listed.
    if (!info.name.startsWith("@viewport/")) found.set(key, { info, dir });
    visit(dir);
  }
};
for (const project of [".", "apps/web", "packages/engine"]) visit(join(root, project));

const missing = [];
const sections = [...found.keys()].sort((a, b) => a.localeCompare(b)).map((key) => {
  const { info, dir } = found.get(key);
  const texts = readdirSync(dir)
    .filter((f) => /^(licen[cs]e|notice|copying)/i.test(f))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n").trim());
  if (!texts.length) missing.push(info.name);
  return [`${key} (${info.license})`, info.homepage, ...texts].filter(Boolean).join("\n\n");
});

const head = "Viewport is open source under the Apache License 2.0: https://github.com/Pieter1821/viewport\n\nIt is built with the work below, each under its own licence.";
const rule = `\n\n${"-".repeat(72)}\n\n`;
writeFileSync(join(root, "apps/web/public/licences.txt"), [head, ...sections].join(rule) + "\n");
console.log(`Notices for ${found.size} packages written.${missing.length ? ` No licence file in: ${missing.join(", ")}.` : ""}`);
