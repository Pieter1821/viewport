import { forSharing, serializeDocument, type NodeId, type ViewportDocument } from "@viewport/engine";

/** A link made from this browser. The key is what lets it be updated or deleted. */
export interface ClientLink {
  id: string;
  key: string;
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

const copyOf = (doc: Readonly<ViewportDocument>, pageId: NodeId) => serializeDocument(forSharing(doc, pageId));

export async function createLink(doc: Readonly<ViewportDocument>, pageId: NodeId): Promise<ClientLink> {
  const made = await send("/api/share", "POST", undefined, copyOf(doc, pageId));
  const link = { id: made.id, key: made.key, name: doc.name, at: new Date().toISOString() };
  keep([link, ...savedLinks()]);
  return link;
}

export async function updateLink(link: ClientLink, doc: Readonly<ViewportDocument>, pageId: NodeId): Promise<void> {
  await send(`/api/share?id=${link.id}`, "PUT", link.key, copyOf(doc, pageId));
  keep(savedLinks().map((l) => (l.id === link.id ? { ...l, name: doc.name, at: new Date().toISOString() } : l)));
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
