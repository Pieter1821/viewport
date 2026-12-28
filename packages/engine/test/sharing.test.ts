import { describe, expect, it } from "vitest";
import { applyOps, buildSampleDocument, forSharing, memoryStore, serializeDocument, shareHandler, createNode, estimateMeasurer } from "../src";

const json = { "Content-Type": "application/json" };
const call = (handle: ReturnType<typeof shareHandler>, query: string, method = "GET", body?: unknown, headers: Record<string, string> = json) =>
  handle(new Request(`http://x/api/share${query}`, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }));

const sample = () => buildSampleDocument(estimateMeasurer);

describe("client links", () => {
  it("shares only what a client should see", () => {
    const doc = sample();
    const page = doc.pageIds[0]!;
    const secret = createNode("text", { parentId: page, characters: "our margin is 40%", visible: false });
    applyOps(doc, [{ op: "create", node: secret }]);
    doc.nodes[doc.nodes[page]!.children[0]!]!.annotation = "client is slow to pay";
    const sent = serializeDocument(forSharing(doc));
    expect(sent).not.toContain("40%");
    expect(sent).not.toContain("slow to pay");
    expect(Object.keys(forSharing(doc).nodes).length).toBeGreaterThan(1);
  });

  it("keeps what a click reveals, so menus and answers still open", () => {
    const doc = sample();
    const page = doc.pageIds[0]!;
    const frame = createNode("frame", { parentId: page, width: 200, height: 100 });
    const answer = createNode("text", { parentId: frame.id, characters: "Yes, on Sundays", visible: false });
    applyOps(doc, [{ op: "create", node: frame }, { op: "create", node: answer }]);
    doc.nodes[frame.id]!.states = [{ name: "Open", changes: { [answer.id]: { visible: true } } }];
    expect(forSharing(doc).nodes[answer.id]?.characters).toBe("Yes, on Sundays");
  });

  it("makes a link and lets only its maker change or delete it", async () => {
    const handle = shareHandler(memoryStore());
    const made = await call(handle, "", "POST", serializeDocument(sample()));
    expect(made.status).toBe(201);
    const { id, key } = (await made.json()) as { id: string; key: string };

    const read = (await (await call(handle, `?id=${id}`)).json()) as Record<string, unknown>;
    expect(Object.keys(read)).toEqual(["document"]);

    const wrong = { ...json, Authorization: "Bearer nope" };
    expect((await call(handle, `?id=${id}`, "DELETE", undefined, wrong)).status).toBe(403);
    expect((await call(handle, `?id=${id}`, "PUT", serializeDocument(sample()), wrong)).status).toBe(403);
    const mine = { ...json, Authorization: `Bearer ${key}` };
    expect((await call(handle, `?id=${id}`, "PUT", serializeDocument(sample()), mine)).status).toBe(200);
    expect((await call(handle, `?id=${id}`, "DELETE", undefined, mine)).status).toBe(200);
    expect((await call(handle, `?id=${id}`)).status).toBe(404);
  });

  it("stores designs and nothing else", async () => {
    const handle = shareHandler(memoryStore());
    expect((await call(handle, "", "POST", "<html><script>alert(1)</script>")).status).toBe(400);
    expect((await call(handle, "", "POST", { hello: "world" })).status).toBe(400);
    expect((await call(handle, "", "POST", "x", { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await call(handle, "", "POST", "x".repeat(4_000_001))).status).toBe(413);
    expect((await call(handle, "?id=../../etc")).status).toBe(404);
  });
});
