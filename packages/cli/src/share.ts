import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { buildReviewPage } from "@viewport/engine";
import { readDocumentFile, writeFileAtomic } from "./files";

/**
 * Serve one document as a client review link. The address holds a random
 * token, so only people who were sent the link can open it. Feedback is saved
 * next to the document; nothing leaves this machine.
 */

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
export interface Review {
  token: string;
  comments: Comment[];
  decision: Decision | null;
}

const MAX_BODY = 16 * 1024;
const MAX_COMMENTS = 1000;

export const reviewPath = (documentPath: string) => `${documentPath}.review.json`;

export function loadReview(documentPath: string): Review {
  const path = reviewPath(documentPath);
  if (!existsSync(path)) return { token: randomBytes(18).toString("base64url"), comments: [], decision: null };
  return JSON.parse(readFileSync(path, "utf8")) as Review;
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

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size <= MAX_BODY) chunks.push(c);
    });
    req.on("end", () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  res.end(body);
}
const json = (res: ServerResponse, status: number, value: unknown) => send(res, status, "application/json", JSON.stringify(value));

export function createShareServer(documentPath: string): { server: Server; path: string } {
  const review = loadReview(documentPath);
  const save = () => writeFileAtomic(reviewPath(documentPath), JSON.stringify(review, null, 2));
  save();
  const path = `/s/${review.token}`;
  const publicView = () => ({ comments: review.comments, decision: review.decision });

  const server = createServer(async (req, res) => {
    try {
      const url = (req.url ?? "").split("?")[0];
      if (url === path && req.method === "GET") {
        // Read on every visit, so the client sees the designer's latest save.
        const html = buildReviewPage(readDocumentFile(documentPath), { feedbackUrl: `${path}/feedback` });
        return send(res, 200, "text/html", html);
      }
      if (url === `${path}/feedback`) {
        if (req.method === "GET") return json(res, 200, publicView());
        if (req.method === "POST") {
          // Refuses cross-site form posts, which cannot send this content type.
          if (!req.headers["content-type"]?.startsWith("application/json")) return json(res, 415, { error: "Send JSON." });
          const body = await readBody(req);
          if (body === null) return json(res, 413, { error: "Too large." });
          let entry: Comment | Decision | null = null;
          try {
            entry = parseEntry(JSON.parse(body));
          } catch {
            /* not JSON */
          }
          if (!entry) return json(res, 400, { error: "Invalid feedback." });
          if (entry.type === "decision") review.decision = entry;
          else if (review.comments.length >= MAX_COMMENTS) return json(res, 429, { error: "Comment limit reached." });
          else review.comments.push(entry);
          save();
          return json(res, 200, publicView());
        }
      }
      send(res, 404, "text/plain", "Not found");
    } catch {
      // Details stay here; the visitor is not told about files on this machine.
      send(res, 500, "text/plain", "Could not load this design.");
    }
  });
  return { server, path };
}
