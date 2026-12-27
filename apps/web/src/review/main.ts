import { buildReviewPage, parseDocument } from "@viewport/engine";
import { createCanvasMeasurer } from "../canvas/renderer";

/** The page a client opens. The design is drawn here, in a frame sealed off from this site. */
const id = location.pathname.split("/").filter(Boolean)[1] ?? "";
const api = `/api/share?id=${encodeURIComponent(id)}`;
const status = document.getElementById("status")!;

async function ask<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const value = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(value.error ?? "Something went wrong.");
  return value;
}

async function open() {
  const { document: text } = await ask<{ document: string }>(api);
  const doc = parseDocument(text);
  await document.fonts.ready;
  const frame = document.createElement("iframe");
  frame.title = doc.name;
  // Scripts and its own comment form only: the frame cannot read or change anything belonging to this site.
  frame.sandbox.add("allow-scripts", "allow-forms");
  const tell = (message: object) => frame.contentWindow?.postMessage({ viewport: "feedback", ...message }, "*");
  addEventListener("message", async (event) => {
    if (event.source !== frame.contentWindow) return;
    try {
      if (event.data?.viewport === "ready") tell({ state: await ask(`${api}&feedback`) });
      if (event.data?.viewport === "entry") {
        const state = await ask(`${api}&feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event.data.entry) });
        tell({ state, note: "Sent." });
      }
    } catch (error) {
      tell({ note: (error as Error).message });
    }
  });
  frame.srcdoc = buildReviewPage(doc, { measurer: createCanvasMeasurer(), bridge: true });
  document.title = `${doc.name}: review`;
  status.replaceWith(frame);
}

open().catch((error: Error) => {
  status.textContent = error.message;
});
