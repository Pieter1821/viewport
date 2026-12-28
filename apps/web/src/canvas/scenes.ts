import { sceneRuntime, type ViewportDocument, type ViewportNode } from "@viewport/engine";

/**
 * The editor's canvas is 2D, so a WebGL layer is shown as a still of itself. Each still gets its own
 * context and gives it back, because a browser allows only a handful at once.
 */
const runtime = sceneRuntime();
const stills = new Map<string, HTMLCanvasElement | "drawing">();
const latest = new Map<string, HTMLCanvasElement>();
let onReady: () => void = () => {};
export function setSceneCallback(fn: () => void) {
  onReady = fn;
}

const keyOf = (n: ViewportNode) => `${n.id}|${JSON.stringify(n.scene)}|${Math.round(n.width)}x${Math.round(n.height)}`;

async function draw(doc: ViewportDocument, n: ViewportNode): Promise<HTMLCanvasElement> {
  const scale = Math.min(1, 1024 / Math.max(1, n.width, n.height));
  const gl = document.createElement("canvas");
  gl.width = Math.max(1, Math.round(n.width * scale));
  gl.height = Math.max(1, Math.round(n.height * scale));
  const view = await runtime.create(gl, n.scene!, doc.assets[n.scene!.assetId ?? ""]?.data);
  view.draw(0);
  const still = document.createElement("canvas");
  still.width = gl.width;
  still.height = gl.height;
  still.getContext("2d")!.drawImage(gl, 0, 0);
  view.lose();
  return still;
}

async function prepare(doc: ViewportDocument, n: ViewportNode) {
  const key = keyOf(n);
  if (stills.has(key)) return;
  stills.set(key, "drawing");
  try {
    const still = await draw(doc, n);
    stills.set(key, still);
    latest.set(n.id, still);
    if (stills.size > 60) stills.delete(stills.keys().next().value!);
    onReady();
  } catch {
    // A file that cannot be read stays blank; publishing says why in the layer's title.
  }
}

/** The picture of a layer, or the last one there was while a new one is made. */
export function sceneStill(doc: ViewportDocument, n: ViewportNode): HTMLCanvasElement | undefined {
  const found = stills.get(keyOf(n));
  if (found && found !== "drawing") return found;
  void prepare(doc, n);
  return latest.get(n.id);
}

/** Before a picture is exported, so that it is not exported without its 3D. */
export async function scenesReady(doc: ViewportDocument, id: string): Promise<void> {
  const n = doc.nodes[id]!;
  if (n.scene && !(stills.get(keyOf(n)) instanceof HTMLCanvasElement)) {
    stills.delete(keyOf(n));
    await prepare(doc, n);
  }
  for (const child of n.children) await scenesReady(doc, child);
}
