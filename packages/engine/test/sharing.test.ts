import { afterEach, describe, expect, it, vi } from "vitest";
import { applyOps, buildSampleDocument, forSharing, memoryStore, serializeDocument, shareHandler, visitorOf, createNode, estimateMeasurer } from "../src";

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

describe("the publishing limit", () => {
  afterEach(() => void vi.useRealTimers());
  const from = (address: string, extra: Record<string, string> = {}) => ({ ...json, "X-Forwarded-For": address, ...extra });
  const text = serializeDocument(sample());
  const publish = async (handle: ReturnType<typeof shareHandler>, address: string) => (await call(handle, "", "POST", text, from(address))).status;

  it("is shared by every server and survives a restart", async () => {
    const store = memoryStore();
    // A new handler is a server that has just started.
    for (let i = 0; i < 30; i++) expect(await publish(shareHandler(store), "203.0.113.5")).toBe(201);
    expect(await publish(shareHandler(store), "203.0.113.5")).toBe(429);
    expect(await publish(shareHandler(store), "203.0.113.6")).toBe(201);
  });

  it("counts updates too, and ends after an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const store = memoryStore();
    const { id, key } = (await (await call(shareHandler(store), "", "POST", text, from("203.0.113.5"))).json()) as { id: string; key: string };
    const update = async () => (await call(shareHandler(store), `?id=${id}`, "PUT", text, from("203.0.113.5", { Authorization: `Bearer ${key}` }))).status;
    for (let i = 0; i < 29; i++) expect(await update()).toBe(200);
    expect(await update()).toBe(429);
    vi.advanceTimersByTime(3_600_001);
    expect(await update()).toBe(200);
  });

  it("is not passed by many requests at the same moment", async () => {
    const store = memoryStore();
    const answers = await Promise.all(Array.from({ length: 45 }, () => publish(shareHandler(store), "203.0.113.5")));
    const made = answers.filter((a) => a === 201).length;
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThanOrEqual(30);
    expect(answers.every((a) => a === 201 || a === 429)).toBe(true);
  });

  it("does not count what was refused, and does not store addresses", async () => {
    const files = new Map<string, string>();
    const inner = memoryStore();
    const store = { ...inner, write: (path: string, body: string, etag: string | null) => (files.set(path, body), inner.write(path, body, etag)) };
    expect((await call(shareHandler(store), "", "POST", "{}", from("203.0.113.5"))).status).toBe(400);
    expect(files.size).toBe(0);
    await publish(shareHandler(store), "203.0.113.5");
    expect([...files].some(([path]) => path.startsWith("limits/"))).toBe(true);
    expect(JSON.stringify([...files])).not.toContain("203.0.113.5");
  });

  it("treats one IPv6 network as one visitor", () => {
    expect(visitorOf("2001:db8:1:2:aaaa::1")).toBe(visitorOf("2001:0DB8:1:2:bbbb:0:0:9"));
    expect(visitorOf("2001:db8::1")).toBe("2001:db8:0:0");
    expect(visitorOf("2001:db8:1:3::1")).not.toBe(visitorOf("2001:db8:1:2::1"));
    expect(visitorOf("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(visitorOf("")).toBe("unknown");
  });
});
