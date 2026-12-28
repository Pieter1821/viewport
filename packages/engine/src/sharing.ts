/**
 * Client links: what leaves the designer's computer, and the small web service
 * that keeps it. The service stores checked Viewport designs, never pages, so
 * it cannot be used to host anything else.
 */
import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import { parseDocument, serializeDocument } from "./serialize";

export const MAX_SHARE_BYTES = 4_000_000;
/**
 * Only what a client is meant to see or can reach: one page and its layers,
 * without designer notes. A hidden layer is kept only when a click or other
 * state shows it, such as a menu or an answer that opens.
 */
export function forSharing(doc: Readonly<ViewportDocument>, pageId: NodeId = doc.pageIds[0]!): ViewportDocument {
  const page = doc.nodes[pageId];
  if (!page) throw new Error(`Page ${pageId} does not exist`);
  const shown = new Set(Object.values(doc.nodes).flatMap((n) => (n.states ?? []).flatMap((s) => Object.entries(s.changes).filter(([, c]) => c.visible === true).map(([id]) => id))));
  const nodes: Record<NodeId, ViewportNode> = {};
  const keep = (id: NodeId) => {
    const { annotation: _note, ...node } = doc.nodes[id]!;
    node.children = node.children.filter((c) => doc.nodes[c]!.visible || shown.has(c));
    nodes[id] = node;
    node.children.forEach(keep);
  };
  keep(pageId);
  // A state may not speak of a layer that was left out.
  for (const node of Object.values(nodes)) {
    if (node.states) node.states = node.states.map((s) => ({ ...s, changes: Object.fromEntries(Object.entries(s.changes).filter(([id]) => nodes[id])) }));
  }
  // Serialising drops the pictures that nothing left refers to.
  return JSON.parse(serializeDocument({ ...doc, pageIds: [pageId], nodes })) as ViewportDocument;
}

/** Where links are kept. `ifMatch` is the version being replaced, or null for a new file. */
export interface ShareStore {
  read(path: string): Promise<{ text: string; etag: string } | null>;
  /** False when somebody else wrote first. */
  write(path: string, text: string, ifMatch: string | null): Promise<boolean>;
  remove(paths: string[]): Promise<void>;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const random = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const hash = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));

const reply = (status: number, value: unknown) =>
  new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" } });
const refuse = (status: number, error: string) => reply(status, { error });

/** A limit per visitor. It lives in one server's memory, so it slows abuse and does not stop it. */
function limiter(max: number, windowMs: number) {
  const seen = new Map<string, number[]>();
  return (who: string) => {
    const now = Date.now();
    const recent = (seen.get(who) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    seen.set(who, recent);
    return recent.length <= max;
  };
}

/**
 * The service behind `/api/share`:
 *
 *  POST                   make a link from a design; returns its code and the key that controls it
 *  GET    ?id=            the design
 *  PUT    ?id=  + key     replace the design, keeping the link
 *  DELETE ?id=  + key     remove the link
 */
export function shareHandler(store: ShareStore): (request: Request) => Promise<Response> {
  const designs = limiter(30, 3_600_000);

  const body = async (request: Request, max: number): Promise<string | Response> => {
    // Another site cannot send this content type without permission, which is never given.
    if (!request.headers.get("content-type")?.startsWith("application/json")) return refuse(415, "Send JSON.");
    const text = await request.text();
    return new TextEncoder().encode(text).length > max ? refuse(413, "This design is too large to share. Try smaller pictures.") : text;
  };

  const design = (text: string): string | null => {
    try {
      return serializeDocument(forSharing(parseDocument(text)));
    } catch {
      return null;
    }
  };

  return async (request) => {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const who = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const method = request.method;
    try {
      if (!id) {
        if (method !== "POST") return refuse(405, "Not allowed.");
        if (!designs(who)) return refuse(429, "Too many links just now. Try again later.");
        const text = await body(request, MAX_SHARE_BYTES);
        if (typeof text !== "string") return text;
        const document = design(text);
        if (!document) return refuse(400, "That is not a Viewport design.");
        const made = { id: random(12), key: random(24) };
        await store.write(`shares/${made.id}/design.json`, JSON.stringify({ keyHash: await hash(made.key), document }), null);
        return reply(201, made);
      }
      if (!/^[0-9a-f]{24}$/.test(id)) return refuse(404, "This link does not exist.");
      const designPath = `shares/${id}/design.json`;
      const saved = async () => {
        const file = await store.read(designPath);
        return file && { etag: file.etag, ...(JSON.parse(file.text) as { keyHash: string; document: string }) };
      };

      const share = await saved();
      if (!share) return refuse(404, "This link does not exist.");
      if (method === "GET") return reply(200, { document: share.document });
      if (method !== "PUT" && method !== "DELETE") return refuse(405, "Not allowed.");
      const key = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
      if ((await hash(key)) !== share.keyHash) return refuse(403, "Only the person who made this link can change it.");
      if (method === "DELETE") {
        await store.remove([designPath]);
        return reply(200, {});
      }
      if (!designs(who)) return refuse(429, "Too many changes just now. Try again later.");
      const text = await body(request, MAX_SHARE_BYTES);
      if (typeof text !== "string") return text;
      const document = design(text);
      if (!document) return refuse(400, "That is not a Viewport design.");
      if (!(await store.write(designPath, JSON.stringify({ keyHash: share.keyHash, document }), share.etag))) return refuse(409, "The link changed meanwhile. Try again.");
      return reply(200, {});
    } catch {
      return refuse(500, "Something went wrong. Try again.");
    }
  };
}

/** Kept in memory: for development and tests. */
export function memoryStore(): ShareStore {
  const files = new Map<string, { text: string; etag: string }>();
  return {
    read: async (path) => files.get(path) ?? null,
    write: async (path, text, ifMatch) => {
      if ((files.get(path)?.etag ?? null) !== ifMatch) return false;
      files.set(path, { text, etag: random(8) });
      return true;
    },
    remove: async (paths) => paths.forEach((p) => files.delete(p)),
  };
}
