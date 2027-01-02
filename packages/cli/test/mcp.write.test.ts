import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { runCli } from "../src/cli";

/** An agent's whole job over the real connection: set up, design, look, check, publish. */

const CLI = resolve(__dirname, "../dist/viewport.js");
let dir: string;
let client: Client;

type Result = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as unknown as Result;
const ok = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await call(name, args);
  expect(r.isError, r.content[0]?.text).toBeFalsy();
  return JSON.parse(r.content[0]!.text!);
};

beforeAll(async () => {
  execFileSync(process.execPath, ["build.mjs"], { cwd: resolve(__dirname, "..") });
  dir = mkdtempSync(join(tmpdir(), "viewport-agent-"));
  execFileSync(process.execPath, [CLI, "agent", "init", dir]);
  // Connect with exactly what was written for the agent.
  const config = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")).mcpServers.viewport;
  client = new Client({ name: "viewport-agent-test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: config.args }));
}, 60_000);

afterAll(async () => {
  await client?.close();
  rmSync(dir, { recursive: true, force: true });
});

test("setup writes instructions for both agents and keeps existing files", () => {
  for (const f of ["AGENTS.md", "CLAUDE.md", ".mcp.json", ".codex/config.toml", ".grok/config.toml", ".vscode/mcp.json", ".claude/skills/viewport-website/SKILL.md"]) expect(existsSync(join(dir, f)), f).toBe(true);
  writeFileSync(join(dir, "AGENTS.md"), "mine");
  execFileSync(process.execPath, [CLI, "agent", "init", dir]);
  expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe("mine");
});

test("the docs name every tool, every setting and every command", async () => {
  const page = (name: string) => readFileSync(resolve(__dirname, `../../../apps/web/guide/pages/${name}.md`), "utf8");
  const docs = page("mcp-tools");
  const { tools } = await client.listTools();
  for (const tool of tools) {
    const row = docs.split("\n").find((line) => line.startsWith(`| \`${tool.name}\` |`));
    expect(row, tool.name).toBeDefined();
    for (const setting of Object.keys(tool.inputSchema.properties ?? {})) expect(row, `${tool.name} ${setting}`).toContain(`\`${setting}\``);
  }
  expect(docs.match(/^\| `[a-z]+_[a-z_]+` \|/gm)).toHaveLength(tools.length);
  const props = (tools.find((t) => t.name === "update_layer")!.inputSchema.properties as Record<string, { properties: object }>).props!.properties;
  for (const name of Object.keys(props)) expect(docs, name).toContain(`\`${name}\``);

  let help = "";
  await runCli(["--help"], { out: (s) => (help += s), err: () => {} });
  const commands = [...help.matchAll(/^ {2}viewport ([a-z-]+(?: [a-z]+)?)/gm)].map((m) => m[1]!);
  expect(commands.length).toBeGreaterThan(10);
  for (const command of commands) expect(page("command-line"), command).toContain(`viewport ${command}`);
});

test("an agent can design, look at, check and publish a website", async () => {
  const made = await ok("create_document", { file: "bakery", name: "Oven Street" });
  const { nodeId: screen } = await ok("add_layer", { type: "frame", props: { name: "Home", height: 800, fill: "#FFFFFF" } });
  await ok("add_component", { parentId: screen, component: "navbar" });
  const { nodeId: title } = await ok("add_layer", { parentId: screen, type: "text", props: { text: "Bread from five in the morning", fontSize: 64, fill: "#EEEEEE" } });

  const before = await ok("check_quality");
  expect(before.findings.map((f: { problem: string }) => f.problem).join("\n")).toMatch(/Low contrast[\s\S]*/);
  await ok("update_layer", { nodeId: title, props: { fill: "#111111", width: 900 } });
  const after = await ok("check_quality");
  expect(after.findings.filter((f: { nodeId: string }) => f.nodeId === title)).toEqual([]);

  for (const device of ["desktop", "phone"]) {
    const shot = await call("get_screenshot", { nodeId: screen, device, maxSize: 2048 });
    writeFileSync(join(process.env.SHOTS ?? dir, `agent-${device}.png`), Buffer.from(shot.content[0]!.data!, "base64"));
    expect(shot.content[0]!.type).toBe("image");
    expect(shot.content[1]!.text).toContain(device === "phone" ? "390x" : "1440x");
  }

  await ok("publish_site", { file: "index" });
  expect(readFileSync(join(dir, "index.html"), "utf8")).toContain("Oven Street");
  expect(made.file).toBe("bakery.viewport");
}, 60_000);

test("it cannot reach outside its folder or write over other people's pages", async () => {
  expect((await call("create_document", { file: "../escape" })).isError).toBe(true);
  expect((await call("publish_site", { file: "../escape" })).isError).toBe(true);
  writeFileSync(join(dir, "about.html"), "<h1>hand written</h1>");
  expect((await call("publish_site", { file: "about" })).isError).toBe(true);
  expect(readFileSync(join(dir, "about.html"), "utf8")).toBe("<h1>hand written</h1>");
  expect((await call("update_layer", { nodeId: "nope", props: { x: 1 } })).isError).toBe(true);
});

test("animations, loose shapes and copied files work", async () => {
  const { nodeId } = await ok("add_layer", { documentId: "bakery", type: "rectangle", props: { name: "Loose", enter: "rise" } });
  await ok("update_layer", { documentId: "bakery", nodeId, props: { loop: "float", delay: 200 } });
  expect((await call("add_picture", { documentId: "bakery", parentId: nodeId, file: "missing.png", source: "mine", width: 10 })).content[0]!.text).not.toContain(dir);
  expect((await call("publish_site", { documentId: "bakery", file: "index.html:x" })).isError).toBe(true);

  // A copy has the same document id; asking for it by name must change the copy, not the original.
  writeFileSync(join(dir, "copy.viewport"), readFileSync(join(dir, "bakery.viewport")));
  await ok("update_layer", { documentId: "copy", nodeId, props: { name: "Only in the copy" } });
  expect(readFileSync(join(dir, "bakery.viewport"), "utf8")).not.toContain("Only in the copy");
});

test("an agent can add a whole section in one call, or nothing", async () => {
  await ok("create_document", { file: "whole" });
  const section = {
    type: "frame",
    props: { name: "Home", width: 1280, height: 600, direction: "vertical", gap: 16 },
    children: [{ component: "navbar" }, { type: "text", props: { name: "Title", text: "Sixty loaves", fontSize: 64 } }],
  };
  const { added } = await ok("add_layers", { documentId: "whole", layers: [section] });
  expect(added[0].name).toBe("Home");
  expect(added[0].children.map((c: { name: string }) => c.name)).toEqual(["Navbar", "Title"]);

  const wrong = { type: "text", props: { text: "x" }, children: [{ type: "rectangle" }] };
  expect((await call("add_layers", { documentId: "whole", parentId: added[0].nodeId, layers: [{ type: "rectangle", props: { name: "Kept?" } }, wrong] })).isError).toBe(true);
  expect((await call("add_layers", { documentId: "whole", layers: [{ props: {} }] })).isError).toBe(true);
  const saved = readFileSync(join(dir, "whole.viewport"), "utf8");
  expect(saved).not.toContain("Kept?");
});

test("an agent can publish a site of several pages", async () => {
  await ok("create_document", { file: "shop" });
  const home = (await ok("add_layer", { documentId: "shop", type: "frame", props: { name: "Home", height: 800 } })).nodeId;
  const contact = (await ok("add_layer", { documentId: "shop", type: "frame", props: { name: "Contact", height: 800 } })).nodeId;
  await ok("add_component", { documentId: "shop", parentId: home, component: "navbar" });
  await ok("add_component", { documentId: "shop", parentId: contact, component: "contact" });
  // One page of the set was written by hand: nothing is replaced.
  writeFileSync(join(dir, "contact.html"), "<h1>mine</h1>");
  expect((await call("publish_site", { documentId: "shop", file: "shop" })).isError).toBe(true);
  expect(existsSync(join(dir, "shop.html"))).toBe(false);
  rmSync(join(dir, "contact.html"));
  expect((await ok("publish_site", { documentId: "shop", file: "shop" })).pages).toContain("contact.html");
  expect(readFileSync(join(dir, "shop.html"), "utf8")).toContain('href="contact.html"');

  // The command line writes the same set beside the file named.
  const out = join(dir, "cli");
  mkdirSync(out);
  execFileSync(process.execPath, [CLI, "publish", join(dir, "shop.viewport"), "-o", join(out, "index.html")]);
  expect(existsSync(join(out, "contact.html"))).toBe(true);
});

test("a cloud assistant can reach the same server at its secret address, and nowhere else", async () => {
  const child = spawn(process.execPath, [CLI, "mcp", "--dir", dir, "--http", "--port", "0"]);
  try {
    const url = await new Promise<string>((done) => child.stdout.once("data", (d) => done(String(d).trim())));
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp\/[0-9a-f]{48}$/);
    const remote = new Client({ name: "viewport-http-test", version: "1.0.0" });
    await remote.connect(new StreamableHTTPClientTransport(new URL(url)));
    expect((await remote.listTools()).tools.map((t) => t.name)).toContain("get_document_summary");
    // Without --write it only reads.
    expect((await remote.listTools()).tools.map((t) => t.name)).not.toContain("add_layer");
    await remote.close();
    expect((await fetch(url.slice(0, -1), { method: "POST", body: "{}" })).status).toBe(404);
  } finally {
    child.kill();
  }
});
