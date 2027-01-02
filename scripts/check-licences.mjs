/**
 * Fails when a shipped dependency has a licence the project does not accept.
 * With --write, also refreshes the list shown inside the app.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const ALLOWED = ["MIT", "ISC", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "0BSD"];
/** Accepted for one package each, with the reason written down in LICENSING.md. */
const FONTS = ["antonio", "caveat", "dm-sans", "inter", "jetbrains-mono", "lora", "manrope", "outfit", "playfair-display", "space-grotesk"];
const EXCEPTIONS = { ...Object.fromEntries(FONTS.map((f) => [`@fontsource-variable/${f}`, "OFL-1.1"])), "@resvg/resvg-wasm": "MPL-2.0" };

const found = JSON.parse(execSync("pnpm licenses list --prod --json", { encoding: "utf8" }));
const all = Object.entries(found).flatMap(([license, packages]) => packages.map((p) => ({ name: p.name, license, homepage: p.homepage ?? "" })));
const refused = all.filter((p) => !ALLOWED.includes(p.license) && EXCEPTIONS[p.name] !== p.license);
if (refused.length) {
  console.error(`Licences that are not allowed (see LICENSING.md):\n${refused.map((p) => `  ${p.name}: ${p.license}`).join("\n")}`);
  process.exit(1);
}
if (process.argv.includes("--write")) writeFileSync(new URL("../apps/web/src/licences.json", import.meta.url), JSON.stringify(all.sort((a, b) => a.name.localeCompare(b.name)), null, 2) + "\n");
console.log(`${all.length} shipped dependencies, all accepted.`);
