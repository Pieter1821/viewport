import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, statSync, writeSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { parseDocument, serializeDocument, type ViewportDocument } from "@viewport/engine";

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

  constructor(opts: { files?: string[]; dir?: string }) {
    this.files = (opts.files ?? []).map((f) => resolve(f));
    if (opts.dir) this.dir = resolve(opts.dir);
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
    return this.paths().map((p) => {
      try {
        const d = this.load(p);
        return { id: d.id, name: d.name, file: basename(p), nodeCount: Object.keys(d.nodes).length, updatedAt: d.updatedAt };
      } catch (e) {
        return { file: basename(p), error: (e as Error).message.slice(0, 300) };
      }
    });
  }

  /** The file a document was read from. */
  pathOf(ref?: string): string {
    const doc = this.get(ref);
    const path = this.paths().find((p) => {
      try {
        return this.load(p).id === doc.id;
      } catch {
        return false;
      }
    });
    return path!;
  }

  /** Find a document by id, by file name, or the only document when there is one. */
  get(ref?: string): ViewportDocument {
    const paths = this.paths();
    if (!ref) {
      if (paths.length === 1) return this.load(paths[0]!);
      throw new Error(paths.length === 0 ? "No documents are available." : `Several documents are open; pass documentId. Use list_documents to see them.`);
    }
    for (const p of paths) {
      if (basename(p) === ref || basename(p, EXTENSION) === ref) return this.load(p);
      try {
        if (this.load(p).id === ref) return this.load(p);
      } catch {
        /* skip unreadable files */
      }
    }
    throw new Error(`Document "${ref}" not found. Use list_documents to see available documents.`);
  }
}
