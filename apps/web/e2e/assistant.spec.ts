import { expect, test, type Page } from "@playwright/test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** The real server over its real connection, working in a real editor. */
const CLI = resolve(import.meta.dirname, "../../../packages/cli/dist/viewport.js");
/** Set to an address to install the package from there, as people do. */
const PACKAGE = process.env.MCP_PACKAGE;

type Result = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
async function assistant(origin: string) {
  const client = new Client({ name: "test-assistant", version: "1.0.0" });
  const own = ["mcp", "--editor", origin];
  const run = PACKAGE ? (process.platform === "win32" ? { command: "cmd", args: ["/c", "npx", "-y", PACKAGE, ...own] } : { command: "npx", args: ["-y", PACKAGE, ...own] }) : { command: process.execPath, args: [CLI, ...own] };
  await client.connect(new StdioClientTransport({ ...run, env: { ...(process.env as Record<string, string>), VIEWPORT_NO_BROWSER: "1" } }));
  const call = async (name: string, args: object = {}) => (await client.callTool({ name, arguments: args as Record<string, unknown> })) as unknown as Result;
  const ok = async (name: string, args: object = {}) => {
    const r = await call(name, args);
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    return JSON.parse(r.content[0]!.text!);
  };
  return { client, call, ok };
}
const nodes = (page: Page) => page.evaluate(() => Object.keys((window as any).__viewport.doc.nodes).length);

test.skip(!PACKAGE && !existsSync(CLI), "Build the command line first.");
test.setTimeout(90_000);

test("an assistant is let in, draws in the open design, asks before deleting, and can be shut out", async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = new URL(baseURL!).origin;
  const { client, call, ok } = await assistant(origin);
  try {
    // Before anybody allows it, there is nothing to work on.
    expect((await ok("get_viewport_status")).editor.connected).toBe(false);
    expect((await call("draw_strokes", { parentId: "x", strokes: [{ color: "#112233", points: [[0, 0]] }] })).content[0]!.text).toContain("open_editor");
    const { address } = await ok("open_editor", { open: false, wait: 0 });

    await page.goto(address.replace("/app/#", "/app/?new&name=Shared#"));
    const dialog = page.getByRole("dialog", { name: "Assistant" });
    await expect(dialog).toContainText("wants to work on “Shared”");
    // The secret is gone from the address bar, and nothing is connected yet.
    expect(page.url()).not.toContain("assistant");
    expect((await ok("get_viewport_status")).editor.connected).toBe(false);
    await dialog.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByRole("button", { name: "test-assistant connected" })).toBeVisible();

    const open = await ok("open_editor");
    expect(open).toMatchObject({ connected: true, design: "Shared", permission: "change" });
    const { nodeId: screen } = await ok("add_layer", { type: "frame", props: { name: "Canvas", width: 800, height: 600, fill: "#FFF4DC", direction: "none" } });
    await ok("save_checkpoint", { name: "empty" });
    const start = await nodes(page);
    const { layerId } = await ok("draw_strokes", { parentId: screen, layer: "Sun", strokes: [
      { brush: "fill", color: "#FFC60A", points: [[400, 200], [500, 300], [400, 400], [300, 300]] },
      { brush: "paint", color: "#FB4903", size: 30, points: [[100, 500], [400, 460], [700, 520]] },
      { brush: "chalk", color: "#5C4ADE", size: 24, points: [[120, 120], [240, 90]] },
    ] });
    await ok("draw_shapes", { parentId: screen, layer: "Sun", shapes: [{ path: "M0 0 L80 0 L40 60 Z", fill: "#2FCF86", name: "Hill" }] });
    expect(await page.evaluate((id) => (window as any).__viewport.doc.nodes[id].children.length, layerId)).toBe(4);
    expect((await ok("erase_strokes", { parentId: screen, strokes: [{ size: 40, points: [[400, 180], [400, 420]] }] })).shapesChanged).toBeGreaterThan(0);
    const shot = await call("get_screenshot", { nodeId: screen });
    expect(shot.content[0]!.type).toBe("image");

    // What it did can be taken back, and only when nobody else has worked on it since.
    await ok("restore_checkpoint", { name: "empty" });
    expect(await nodes(page)).toBe(start);
    await ok("draw_shapes", { parentId: screen, shapes: [{ path: "M0 0 L80 0 L40 60 Z", fill: "#2FCF86" }] });
    await page.evaluate(() => { const e = (window as any).__viewport; e.transact("Rename project", [{ op: "renameDocument", name: "Mine" }]); });
    expect((await call("undo_change")).content[0]!.text).toContain("changed the design since");

    // Somebody's own layer goes only when they say so.
    const own = await page.evaluate(() => { const e = (window as any).__viewport; const canvas = e.doc.nodes[e.doc.nodes[e.state.pageId].children[0]]; e.transact("Add", [{ op: "create", node: { ...structuredClone(canvas), id: "theirs", name: "Theirs", children: [] } }]); return "theirs"; });
    const refused = call("delete_layer", { nodeId: own });
    await page.getByRole("alertdialog").getByRole("button", { name: "Keep" }).click();
    expect((await refused).isError).toBe(true);
    const allowed = ok("delete_layer", { nodeId: own });
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await allowed;

    // The panel tells what is true, and a test really goes there and back.
    await page.getByRole("button", { name: "test-assistant connected" }).click();
    await dialog.getByRole("button", { name: "Test the connection" }).click();
    await expect(dialog.getByText(/It works\. An answer came back in \d+ ms/)).toBeVisible();
    await expect(dialog).toContainText("Refused: The person did not allow you to delete");
    await dialog.getByRole("button", { name: "Take access back" }).click();
    await expect(dialog).toContainText("The old address no longer works");
    expect((await call("get_document_summary", { documentId: "live" })).isError).toBe(true);
    const after = await ok("open_editor", { open: false, wait: 0 });
    expect(after.address).not.toBe(address);
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});

test("an assistant draws the Mona Lisa in front of the person, who can look only when that is all they allowed", async ({ page, baseURL }) => {
  const { client, call, ok } = await assistant(new URL(baseURL!).origin);
  try {
    const { address } = await ok("open_editor", { open: false, wait: 0 });
    await page.goto(address.replace("/app/#", "/app/?new#"));
    const dialog = page.getByRole("dialog", { name: "Assistant" });
    await dialog.getByLabel("Look only").check();
    await dialog.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByRole("button", { name: "test-assistant connected" })).toBeVisible();
    expect((await call("draw_recipe", { recipe: "mona-lisa" })).content[0]!.text).toContain("not to change it");

    await page.getByRole("button", { name: "test-assistant connected" }).click();
    await dialog.getByRole("button", { name: "Disconnect" }).click();
    await expect(dialog).toContainText("Disconnected.");
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.goto("about:blank");
    await page.goto(address);
    await dialog.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByRole("button", { name: "test-assistant connected" })).toBeVisible();

    const begun = await ok("draw_recipe", { recipe: "mona-lisa" });
    await page.waitForTimeout(1500);
    const held = await ok("control_drawing", { action: "pause" });
    expect(held).toMatchObject({ state: "paused", stage: "Sky" });
    expect(held.done).toBeGreaterThan(0);
    expect(await ok("control_drawing", { action: "finish" })).toMatchObject({ state: "finished", done: begun.strokes });
    const shot = await call("get_screenshot", { nodeId: begun.nodeId, maxSize: 600 });
    await test.info().attach("mona-lisa", { body: Buffer.from(shot.content[0]!.data!, "base64"), contentType: "image/png" });
    await ok("control_drawing", { action: "remove" });
    expect(await page.evaluate((id) => !!(window as any).__viewport.doc.nodes[id], begun.nodeId)).toBe(false);
  } finally {
    await client.close();
  }
});

test("the settings to paste are ready for each program", async ({ page }) => {
  await page.goto("/app/?new");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Connect an assistant" }).click();
  const dialog = page.getByRole("dialog", { name: "Assistant" });
  for (const [name, key] of [["Claude", "mcpServers"], ["Claude Code", "mcpServers"], ["VS Code", "servers"], ["Cursor", "mcpServers"]] as const) {
    await dialog.getByRole("button", { name, exact: true }).click();
    const settings = JSON.parse(await dialog.locator("pre").innerText());
    expect(settings[key].viewport.args, name).toContain("mcp");
  }
  await dialog.getByRole("button", { name: "Codex" }).click();
  await expect(dialog.locator("pre")).toContainText("[mcp_servers.viewport]");
  await dialog.getByText("It gave me an address instead").click();
  await dialog.getByLabel("The address from your assistant").fill("https://example.com/");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toContainText("That is not an address from your assistant.");
});

test("the link cannot be used by another website, or without the secret", async ({ baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const { client, ok } = await assistant(origin);
  try {
    const [, port, token] = /assistant=(\d+)\.(\w+)/.exec((await ok("open_editor", { open: false, wait: 0 })).address)!;
    const ask = (headers: Record<string, string>) => fetch(`http://127.0.0.1:${port}/test`, { method: "POST", headers, body: "{}" }).then((r) => r.status);
    expect(await ask({ origin: "https://example.com", authorization: `Bearer ${token}` })).toBe(403);
    expect(await ask({ authorization: `Bearer ${token}` })).toBe(403);
    expect(await ask({ origin, authorization: "Bearer wrong" })).toBe(401);
    expect(await ask({ origin })).toBe(401);
    expect(await ask({ origin, authorization: `Bearer ${token}` })).toBe(409);
  } finally {
    await client.close();
  }
});
