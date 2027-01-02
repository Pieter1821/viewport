import { fontAssets } from "./fonts";
import { DOCUMENT_FORMAT, SCHEMA_VERSION, type ViewportDocument } from "./model";
import { ValidationError, validateDocument } from "./validate";

/**
 * Native file format: one UTF-8 JSON file (".viewport"), pretty-printed so it
 * diffs well in git and is easy for people and agents to read. Assets are
 * embedded as base64 for now; a zip container for large assets is planned.
 */

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

/** migrations[n] upgrades schemaVersion n to n + 1. */
const migrations: Record<number, Migration> = {};

export function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let doc = raw;
  let v = typeof doc.schemaVersion === "number" ? doc.schemaVersion : 0;
  if (v > SCHEMA_VERSION) {
    throw new ValidationError([
      { path: "schemaVersion", message: `file uses schema ${v}, this build supports up to ${SCHEMA_VERSION}. Update Viewport.` },
    ]);
  }
  while (v < SCHEMA_VERSION) {
    const m = migrations[v];
    if (!m) throw new ValidationError([{ path: "schemaVersion", message: `no migration from schema ${v}` }]);
    doc = m(doc);
    v++;
    doc.schemaVersion = v;
  }
  return doc;
}

export function serializeDocument(doc: ViewportDocument): string {
  return JSON.stringify({ ...doc, assets: usedAssets(doc) }, null, 2) + "\n";
}

/** Deleted and recoloured pictures stay in memory for undo, but are not written to the file. */
function usedAssets(doc: ViewportDocument): ViewportDocument["assets"] {
  const references = JSON.stringify(doc.nodes);
  const fonts = new Set(fontAssets(doc).map((a) => a.id));
  return Object.fromEntries(Object.entries(doc.assets).filter(([id]) => fonts.has(id) || references.includes(`"${id}"`)));
}

/** Parse, migrate and validate. Throws ValidationError with every issue found. */
export function parseDocument(text: string): ViewportDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new ValidationError([{ path: "", message: `not valid JSON: ${(err as Error).message}` }]);
  }
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== DOCUMENT_FORMAT) {
    throw new ValidationError([{ path: "format", message: `not a Viewport document (expected format "${DOCUMENT_FORMAT}")` }]);
  }
  const doc = migrate(raw as Record<string, unknown>) as unknown as ViewportDocument;
  doc.assets ??= {};
  doc.tokens ??= {};
  const issues = validateDocument(doc);
  if (issues.length) throw new ValidationError(issues);
  return doc;
}
