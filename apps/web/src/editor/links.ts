import { forSharing, serializeDocument, type NodeId, type ViewportDocument } from "@viewport/engine";
import { withFonts } from "../fonts";

/** A link made from this browser. The key is what lets it be updated or deleted. */
export interface ClientLink {
  id: string;
  key: string;
  /** The design and page it shows. */
  docId?: string;
  pageId?: string;
  name: string;
  at: string;
}

const STORE = "viewport.links";
export const linkUrl = (link: ClientLink) => `${location.origin}/r/${link.id}`;

export function savedLinks(): ClientLink[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]") as ClientLink[];
  } catch {
    return [];
  }
}
const keep = (links: ClientLink[]) => localStorage.setItem(STORE, JSON.stringify(links));

async function send(url: string, method: string, key?: string, body?: string): Promise<{ id: string; key: string }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  const response = await fetch(url, { method, headers, body }).catch(() => null);
  const value = (await response?.json().catch(() => null)) as { id: string; key: string; error?: string } | null;
  if (!response?.ok || !value) throw Object.assign(new Error(value?.error ?? "Could not reach the link service. Check your connection."), { status: response?.status });
  return value;
}

/** This design's link, if it has been published from this browser before. */
export const linkFor = (doc: Readonly<ViewportDocument>, pageId: NodeId) => savedLinks().find((l) => l.docId === doc.id && l.pageId === pageId);

/** Put the design online. Publishing it again keeps the same address. */
export async function publishLink(doc: Readonly<ViewportDocument>, pageId: NodeId): Promise<ClientLink> {
  // Files are indented to be read; a third of a large design would be spaces. What is sent has none.
  const body = JSON.stringify(JSON.parse(serializeDocument(forSharing(withFonts(doc), pageId))));
  const about = { docId: doc.id, pageId, name: doc.name, at: new Date().toISOString() };
  const old = linkFor(doc, pageId);
  if (old) {
    try {
      await send(`/api/share?id=${old.id}`, "PUT", old.key, body);
      const link = { ...old, ...about };
      keep(savedLinks().map((l) => (l.id === old.id ? link : l)));
      return link;
    } catch (error) {
      // Deleted somewhere else: it gets a new address.
      if ((error as { status?: number }).status !== 404) throw error;
      keep(savedLinks().filter((l) => l.id !== old.id));
    }
  }
  const made = await send("/api/share", "POST", undefined, body);
  const link = { id: made.id, key: made.key, ...about };
  keep([link, ...savedLinks()]);
  return link;
}

export async function deleteLink(link: ClientLink): Promise<void> {
  try {
    await send(`/api/share?id=${link.id}`, "DELETE", link.key);
  } catch (error) {
    // Already gone is as good as deleted.
    if ((error as { status?: number }).status !== 404) throw error;
  }
  keep(savedLinks().filter((l) => l.id !== link.id));
}
