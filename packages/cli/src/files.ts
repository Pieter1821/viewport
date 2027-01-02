import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, statSync, writeSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { parseDocument, serializeDocument, type ViewportDocument } from "@viewport/engine";
import type { LiveLink } from "./live";

export const EXTENSION = ".viewport";

/** Crash-safe write: temp file in the same folder, fsync, then atomic rename. */
export function writeFileAtomic(path: string, text: string) {
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  const fd = openSync(tmp, "w");
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}

export function readDocumentFile(path: string): ViewportDocument {
  return parseDocument(readFileSync(path, "utf8"));
}

export function saveDocumentFile(path: string, doc: ViewportDocument) {
  writeFileAtomic(path, serializeDocument(doc));
}

interface CacheEntry {
  mtimeMs: number;
  size: number;
  doc: ViewportDocument;
}

/**
 * Read-side document source for the CLI and MCP server. Files are re-read
 * only when they change on disk, so edits saved by the web app show up on the
 * next call without restarting the server.
 */
export class DocumentSource {
  private cache = new Map<string, CacheEntry>();
  private files: string[];
  private dir?: string;
  /** The link to an editor in the browser, when this server may have one. */
  live?: LiveLink;

  constructor(opts: { files?: string[]; dir?: string }) {
    this.files = (opts.files ?? []).map((f) => resolve(f));
    if (opts.dir) this.dir = resolve(opts.dir);
  }

  /** Whether `ref` means the design open in the editor: by name, by id, or because it is the only one. */
  isLive(ref?: string): boolean {
    const doc = this.live?.current;
    if (ref === "live") {
      if (!this.live?.connected) throw new Error("No editor is connected. Use open_editor first.");
      return true;
    }
    return !!doc && (ref ? ref === doc.id : this.paths().length === 0);
  }
  /** Bring what is held of the open design up to date. Called before every tool. */
  async refresh() {
    if (this.live?.connected) await this.live.document();
  }

  /** Absolute paths of all documents this source serves. */
  paths(): string[] {
    const out = new Set(this.files);
    if (this.dir) {
      for (const entry of readdirSync(this.dir, { withFileTypes: true })) {
        if (entry.isFile() && extname(entry.name) === EXTENSION) out.add(join(this.dir, entry.name));
      }
    }
    return [...out].sort();
  }

  load(path: string): ViewportDocument {
    const st = statSync(path);
    const hit = this.cache.get(path);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.doc;
    const doc = readDocumentFile(path);
    this.cache.set(path, { mtimeMs: st.mtimeMs, size: st.size, doc });
    return doc;
  }

  /** All documents with their file names (never full paths). Unreadable files are reported, not thrown. */
  list(): { id?: string; name?: string; file: string; nodeCount?: number; updatedAt?: string; error?: string }[] {
    const open = this.live?.current;
    const live = open ? [{ id: open.id, name: open.name, file: "live", nodeCount: Object.keys(open.nodes).length, updatedAt: open.updatedAt }] : [];
    return [...live, ...this.paths().map((p) => {
      try {
        const d = this.load(p);
        return { id: d.id, name: d.name, file: basename(p), nodeCount: Object.keys(d.nodes).length, updatedAt: d.updatedAt };
      } catch (e) {
        return { file: basename(p), error: (e as Error).message.slice(0, 300) };
      }
    })];
  }

  /** Find a document by id, by file name, or the only document when there is one. */
  get(ref?: string): ViewportDocument {
    return this.isLive(ref) ? this.live!.current! : this.load(this.pathOf(ref));
  }

  /** The file `ref` means. A file name wins over an id, so a copy of a file is edited as itself. */
  pathOf(ref?: string): string {
    const paths = this.paths();
    if (!ref) {
      if (paths.length === 1 && !this.live?.connected) return paths[0]!;
      throw new Error(paths.length === 0 ? (this.live ? "No design is open. Use open_editor to work on the one in the person's browser." : "No documents are available.") : `Several documents are open; pass documentId. Use list_documents to see them.`);
    }
    const named = paths.find((p) => basename(p) === ref || basename(p, EXTENSION) === ref);
    if (named) return named;
    const byId = paths.find((p) => {
      try {
        return this.load(p).id === ref;
      } catch {
        return false; // skip unreadable files
      }
    });
    if (byId) return byId;
    throw new Error(`Document "${ref}" not found. Use list_documents to see available documents.`);
  }
}
