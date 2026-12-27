import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSampleDocument } from "@viewport/engine";
import { saveDocumentFile } from "../src/files";
import { createShareServer, reviewPath } from "../src/share";

describe("share server", () => {
  const dir = mkdtempSync(join(tmpdir(), "viewport-share-"));
  const file = join(dir, "card.viewport");
  saveDocumentFile(file, buildSampleDocument());
  const { server, path } = createShareServer(file);
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const post = (body: string, type = "application/json") => fetch(`${base}${path}/feedback`, { method: "POST", headers: { "Content-Type": type }, body });

  it("serves the design only at the secret address", async () => {
    const ok = await fetch(base + path);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("Desktop");
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/s/guess`)).status).toBe(404);
  });

  it("saves comments and decisions next to the document", async () => {
    await post(JSON.stringify({ type: "comment", frame: "f1", x: 0.5, y: 0.25, author: "Sam", text: "Bigger button", extra: "dropped" }));
    await post(JSON.stringify({ type: "decision", approved: true, author: "Sam" }));
    const saved = JSON.parse(readFileSync(reviewPath(file), "utf8"));
    expect(saved.comments).toHaveLength(1);
    expect(saved.comments[0].extra).toBeUndefined();
    expect(saved.decision.approved).toBe(true);
    const seen = (await (await fetch(`${base}${path}/feedback`)).json()) as Record<string, unknown>;
    expect(seen.token).toBeUndefined();
  });

  it("refuses bad or oversized input", async () => {
    expect((await post("{}")).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect((await post("{}", "text/plain")).status).toBe(415);
    expect((await post("x".repeat(20_000))).status).toBe(413);
  });

  it("keeps the same link after a restart", () => {
    expect(createShareServer(file).path).toBe(path);
  });
});
