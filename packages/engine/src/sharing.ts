/**
 * Client links: what leaves the designer's computer, what a client may send
 * back, and the small web service in between. The service stores checked
 * Viewport designs and comments, never pages, so it cannot be used to host
 * anything else.
 */
import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import { parseDocument, serializeDocument } from "./serialize";

export interface Comment {
  type: "comment";
  frame: string;
  x: number;
  y: number;
  author: string;
  text: string;
  at: string;
}
export interface Decision {
  type: "decision";
  approved: boolean;
  author: string;
  at: string;
}
export interface Feedback {
  comments: Comment[];
  decision: Decision | null;
}

export const MAX_SHARE_BYTES = 4_000_000;
const MAX_ENTRY_BYTES = 16 * 1024;
const MAX_COMMENTS = 200;

/** Only what a client is meant to see: one page, its visible layers and no designer notes. */
export function forSharing(doc: Readonly<ViewportDocument>, pageId: NodeId = doc.pageIds[0]!): ViewportDocument {
  const page = doc.nodes[pageId];
  if (!page) throw new Error(`Page ${pageId} does not exist`);
  const nodes: Record<NodeId, ViewportNode> = {};
  const keep = (id: NodeId) => {
    const { annotation: _note, states: _states, interactions: _links, ...node } = doc.nodes[id]!;
    node.children = node.children.filter((c) => doc.nodes[c]!.visible);
    nodes[id] = node;
    node.children.forEach(keep);
  };
  keep(pageId);
  // Serialising drops the pictures that nothing left refers to.
  return JSON.parse(serializeDocument({ ...doc, pageIds: [pageId], nodes })) as ViewportDocument;
}

/** Accept only the known fields, with sane sizes. Returns null for anything else. */
export function parseEntry(body: unknown): Comment | Decision | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const unit = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1 ? v : null);
  const author = text(b.author, 80);
  if (!author) return null;
  const at = new Date().toISOString();
  if (b.type === "decision" && typeof b.approved === "boolean") return { type: "decision", approved: b.approved, author, at };
  if (b.type === "comment") {
    const frame = text(b.frame, 80);
    const comment = text(b.text, 2000);
    const x = unit(b.x);
    const y = unit(b.y);
    if (frame && comment && x !== null && y !== null) return { type: "comment", frame, x, y, author, text: comment, at };
  }
  return null;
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
 *  DELETE ?id=  + key     remove the link and its comments
 *  GET    ?id=&feedback   comments and decision
 *  POST   ?id=&feedback   add one
 */
export function shareHandler(store: ShareStore): (request: Request) => Promise<Response> {
  const designs = limiter(30, 3_600_000);
  const entries = limiter(40, 600_000);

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
      const feedbackPath = `shares/${id}/feedback.json`;
      const saved = async () => {
        const file = await store.read(designPath);
        return file && { etag: file.etag, ...(JSON.parse(file.text) as { keyHash: string; document: string }) };
      };

      if (url.searchParams.has("feedback")) {
        if (method !== "GET" && method !== "POST") return refuse(405, "Not allowed.");
        let entry: Comment | Decision | null = null;
        if (method === "POST") {
          if (!entries(who)) return refuse(429, "Too many comments just now. Try again later.");
          const text = await body(request, MAX_ENTRY_BYTES);
          if (typeof text !== "string") return text;
          try {
            entry = parseEntry(JSON.parse(text));
          } catch {
            /* not JSON */
          }
          if (!entry) return refuse(400, "Invalid feedback.");
        }
        // Two people may write at once, so a lost race is read again.
        for (let attempt = 0; attempt < 4; attempt++) {
          const file = await store.read(feedbackPath);
          if (!file && !(await saved())) return refuse(404, "This link does not exist.");
          const feedback: Feedback = file ? (JSON.parse(file.text) as Feedback) : { comments: [], decision: null };
          if (!entry) return reply(200, feedback);
          if (entry.type === "decision") feedback.decision = entry;
          else if (feedback.comments.length >= MAX_COMMENTS) return refuse(429, "Comment limit reached.");
          else feedback.comments.push(entry);
          if (await store.write(feedbackPath, JSON.stringify(feedback), file?.etag ?? null)) return reply(200, feedback);
        }
        return refuse(409, "Somebody else was writing. Try again.");
      }

      const share = await saved();
      if (!share) return refuse(404, "This link does not exist.");
      if (method === "GET") return reply(200, { document: share.document });
      if (method !== "PUT" && method !== "DELETE") return refuse(405, "Not allowed.");
      const key = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
      if ((await hash(key)) !== share.keyHash) return refuse(403, "Only the person who made this link can change it.");
      if (method === "DELETE") {
        await store.remove([designPath, feedbackPath]);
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
