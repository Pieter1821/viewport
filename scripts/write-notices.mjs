/**
 * Writes the copyright and licence notices of everything shipped, so that they travel with the
 * built site. Runs as part of the web build and serves them at /licences.txt.
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const found = JSON.parse(execSync("pnpm licenses list --prod --json", { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
const packages = Object.entries(found)
  .flatMap(([license, list]) => list.map((p) => ({ ...p, license })))
  .sort((a, b) => a.name.localeCompare(b.name));

const missing = [];
const sections = packages.map(({ name, license, versions, paths, homepage }) => {
  const dir = paths[0];
  const texts = readdirSync(dir)
    .filter((f) => /^(licen[cs]e|notice|copying)/i.test(f))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n").trim());
  if (!texts.length) missing.push(name);
  return [`${name} ${versions.join(", ")} (${license})`, homepage, ...texts].filter(Boolean).join("\n\n");
});

const head = "Viewport is open source under the Apache License 2.0: https://github.com/Pieter1821/viewport\n\nIt is built with the work below, each under its own licence.";
const rule = `\n\n${"-".repeat(72)}\n\n`;
writeFileSync(new URL("../apps/web/public/licences.txt", import.meta.url), [head, ...sections].join(rule) + "\n");
console.log(`Notices for ${packages.length} packages written.${missing.length ? ` No licence file in: ${missing.join(", ")}.` : ""}`);
