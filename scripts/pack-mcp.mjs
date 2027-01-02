/**
 * Puts the MCP server on the website, ready to install: a package that npx can run from its address, and a bundle that
 * Claude Desktop installs when it is opened. Run by the website's build, after the command line has been built.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const cli = join(root, "packages/cli");
const out = join(root, "apps/web/public/install");
execFileSync(process.execPath, ["build.mjs"], { cwd: cli, stdio: "inherit" });

const { version } = JSON.parse(readFileSync(join(cli, "package.json"), "utf8"));
const about = { description: "Draw and design in Viewport with your AI assistant, while you watch.", license: "Apache-2.0", homepage: "https://viewport-design.vercel.app" };
const stage = mkdtempSync(join(tmpdir(), "viewport-pack-"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
try {
  // For npx
  const pack = join(stage, "package");
  cpSync(join(cli, "dist"), join(pack, "dist"), { recursive: true });
  copyFileSync(join(root, "LICENSE"), join(pack, "LICENSE"));
  const notices = join(root, "apps/web/public/licences.txt");
  if (existsSync(notices)) copyFileSync(notices, join(pack, "THIRD-PARTY-LICENCES.txt"));
  writeFileSync(join(pack, "package.json"), JSON.stringify({ name: "viewport-design", version, type: "module", bin: { viewport: "dist/viewport.js" }, files: ["dist", "THIRD-PARTY-LICENCES.txt"], engines: { node: ">=22" }, ...about }, null, 2));
  // On Windows npm is a script, which only a shell can start. Nothing here comes from outside.
  const name = execFileSync("npm pack --silent --ignore-scripts", { cwd: pack, shell: true, encoding: "utf8" }).trim().split("\n").at(-1).trim();
  renameSync(join(pack, name), join(stage, name));
  copyFileSync(join(stage, name), join(out, "viewport.tgz"));

  // For Claude Desktop, which brings its own Node
  const manifest = {
    manifest_version: "0.3",
    name: "viewport",
    display_name: "Viewport",
    version,
    description: about.description,
    author: { name: "Viewport contributors", url: about.homepage },
    homepage: about.homepage,
    documentation: `${about.homepage}/docs/mcp/`,
    license: about.license,
    server: { type: "node", entry_point: "dist/viewport.js", mcp_config: { command: "node", args: ["${__dirname}/dist/viewport.js", "mcp"] } },
    tools_generated: true,
    compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: ">=22" } },
  };
  writeFileSync(join(pack, "manifest.json"), JSON.stringify(manifest, null, 2));
  const files = readdirSync(pack, { recursive: true }).map(String).filter((f) => statSync(join(pack, f)).isFile());
  writeFileSync(join(out, "viewport.mcpb"), zip(files.map((f) => ({ name: f.replaceAll("\\", "/"), data: readFileSync(join(pack, f)) }))));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
for (const f of readdirSync(out)) console.log(`install/${f}: ${(statSync(join(out, f)).size / 1024).toFixed(0)} KB`);

function zip(files) {
  const parts = [];
  const index = [];
  let at = 0;
  for (const { name, data } of files) {
    const title = Buffer.from(name);
    const small = deflateRawSync(data);
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(0x800, 2); // names are UTF-8
    head.writeUInt16LE(8, 4);
    head.writeUInt16LE(0x21, 8); // 1 January 1980, so that the same files always make the same bundle
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(small.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(title.length, 22);
    const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), head, title, small]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), head, tail, title);
    parts.push(local);
    at += local.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
