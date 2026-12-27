import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { buildSampleDocument, createNode, serializeDocument, type ViewportDocument } from "@viewport/engine";
import { runCli } from "../src/cli";

/**
 * Contract tests: launch the built CLI as an MCP server over stdio, exactly as
 * an MCP client such as a coding agent would, and call its tools through the official client.
 */

const CLI = resolve(__dirname, "../dist/viewport.js");
let dir: string;
let file: string;
let doc: ViewportDocument;
let client: Client;

const text = (r: { content: unknown }) => (r.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text).join("\n");
const byName = (name: string) => Object.values(doc.nodes).find((n) => n.name === name)!;

beforeAll(async () => {
  execFileSync(process.execPath, ["build.mjs"], { cwd: resolve(__dirname, "..") });
  dir = mkdtempSync(join(tmpdir(), "viewport-mcp-"));
  file = join(dir, "card.viewport");
  doc = buildSampleDocument();
  writeFileSync(file, serializeDocument(doc));
  client = new Client({ name: "viewport-contract-test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp", "--doc", file] }));
}, 60_000);

afterAll(async () => {
  await client?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("MCP server", () => {
  test("lists read-only tools, resources and prompts", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of ["get_document_summary", "get_document_tree", "get_node", "get_node_css", "search_nodes", "get_design_tokens", "export_svg", "get_screenshot", "generate_design_md"]) {
      expect(names).toContain(n);
    }
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain("implement-frame");
  });

  test("summary and tree describe the document without leaking paths", async () => {
    const summary = JSON.parse(text(await client.callTool({ name: "get_document_summary", arguments: {} })));
    expect(summary.name).toBe("Sample: pricing card");
    const list = text(await client.callTool({ name: "list_documents", arguments: {} }));
    expect(list).toContain("card.viewport");
    expect(list).not.toContain(dir);
    const tree = JSON.parse(text(await client.callTool({ name: "get_document_tree", arguments: { depth: 1 } })));
    expect(tree.tree.children[0].name).toBe("Desktop");
    expect(tree.truncated).toBe(true);
  });

  test("developer inspect returns CSS with token variables", async () => {
    const r = JSON.parse(text(await client.callTool({ name: "get_node_css", arguments: { nodeId: byName("Pricing card").id } })));
    expect(r.css).toContain("display: flex");
    expect(r.css).toContain("var(--color-surface-default, #FFFFFF)");
    expect(r.annotation).toMatch(/320px/);
  });

  test("screenshot returns a PNG image", async () => {
    const r = await client.callTool({ name: "get_screenshot", arguments: { nodeId: byName("Pricing card").id, maxSize: 400 } });
    const img = (r.content as { type: string; data?: string; mimeType?: string }[]).find((c) => c.type === "image")!;
    expect(img.mimeType).toBe("image/png");
    const bytes = Buffer.from(img.data!, "base64");
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  });

  test("errors are reported as tool errors, not crashes", async () => {
    const r = await client.callTool({ name: "get_node", arguments: { nodeId: "does-not-exist" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/not found/);
  });

  test("picks up edits saved to disk without restarting", async () => {
    const extra = createNode("rectangle", { parentId: byName("Desktop").id, name: "Added later" });
    const next = structuredClone(doc);
    next.nodes[extra.id] = extra;
    next.nodes[byName("Desktop").id]!.children.push(extra.id);
    writeFileSync(file, serializeDocument(next));
    const r = JSON.parse(text(await client.callTool({ name: "search_nodes", arguments: { query: "added later" } })));
    expect(r.total).toBe(1);
  });

  test("DESIGN.md resource and tool agree", async () => {
    const t = text(await client.callTool({ name: "generate_design_md", arguments: {} }));
    expect(t).toContain("## Colors");
    expect(t).toContain('primary: "#4F46E5"');
    const res = await client.readResource({ uri: `viewport://doc/${doc.id}/design.md` });
    expect((res.contents[0] as { text: string }).text).toContain("## Colors");
  });
});

describe("CLI", () => {
  test("machine-readable output and safe failures", async () => {
    let out = "";
    let err = "";
    const io = { out: (s: string) => (out += s), err: (s: string) => (err += s) };
    expect(await runCli(["info", file, "--json"], io)).toBe(0);
    expect(JSON.parse(out).name).toBe("Sample: pricing card");
    expect(await runCli(["new", file], io)).toBe(1);
    expect(err).toMatch(/not overwriting/);
    const bad = join(dir, "bad.viewport");
    writeFileSync(bad, "{oops");
    out = "";
    expect(await runCli(["validate", bad], io)).toBe(1);
    expect(out).toMatch(/not valid JSON/);
    expect(await runCli(["frobnicate"], io)).toBe(2);
  });
});
