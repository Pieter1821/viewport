/** What the editor does with ready-made components: variants, logos and picture placeholders. */
import { modelAsset } from "@viewport/engine";
import { buildOps, createNode, hitTestPath, INSERTABLES, newId, restyle, type Asset, type Insertable, type NodeId, type Op, type ViewportDocument, type ViewportNode } from "@viewport/engine";

type Spec = ReturnType<Insertable["spec"]>;
type Doc = Readonly<ViewportDocument>;

// ---------- variants

/** The component a layer belongs to: itself or the nearest one above it. */
export function componentOf(doc: Doc, id: NodeId) {
  for (let n = doc.nodes[id]; n; n = n.parentId ? doc.nodes[n.parentId] : undefined!) {
    const item = n.component && INSERTABLES.find((i) => i.key === n!.component!.key);
    if (item) return { node: n, item, meta: n.component! };
  }
  return null;
}

/** Walk layers with a path of names, so two builds of a component can be matched up. */
function walk<T>(root: T, name: (t: T) => string, kids: (t: T) => T[], visit: (path: string, t: T) => void, path = "") {
  visit(path, root);
  const seen = new Map<string, number>();
  for (const k of kids(root)) {
    const n = name(k);
    const i = seen.get(n) ?? 0;
    seen.set(n, i + 1);
    walk(k, name, kids, visit, `${path}/${n}#${i}`);
  }
}
const walkSpec = (spec: Spec, visit: (path: string, s: Spec) => void) => walk(spec, (s) => s.props.name ?? "", (s) => s.kids, visit);

/** Swap a placed component for another variant or style, keeping its place and any words you typed. */
export function variantOps(doc: Doc, id: NodeId, change: { variant?: Record<string, string>; style?: string }): Op[] {
  const found = componentOf(doc, id);
  if (!found) return [];
  const { node, item, meta } = found;
  const next = { key: meta.key, variant: { ...meta.variant, ...change.variant }, style: change.style ?? meta.style };

  const before = new Map<string, string>();
  walkSpec(item.spec(meta.variant), (path, s) => s.props.characters !== undefined && before.set(path, s.props.characters));
  const typed = new Map<string, string>();
  const links = new Map<string, ViewportNode["link"]>();
  const moves = new Map<string, ViewportNode["animation"]>();
  walk<ViewportNode>(node, (n) => n.name, (n) => n.children.map((c) => doc.nodes[c]!), (path, n) => {
    if (n.link) links.set(path, n.link);
    if (n.animation) moves.set(path, n.animation);
    if (n.characters !== undefined && n.characters !== before.get(path)) typed.set(path, n.characters);
  });

  const spec = restyle(item.spec(next.variant), next.style);
  walkSpec(spec, (path, s) => {
    if (typed.has(path)) s.props.characters = typed.get(path);
    if (links.has(path)) s.props.link = links.get(path);
    if (moves.has(path)) s.props.animation = moves.get(path);
  });
  spec.props.startScreen = node.startScreen;
  spec.props.reusable = node.reusable;
  spec.props.component = next;
  spec.props.name = node.name;
  spec.props.positioning = node.positioning;
  // Widths and heights that were fitted to a page stay fitted.
  if (item.section) spec.props.width = node.width;
  if (item.place === "left") spec.props.height = node.height;

  const index = doc.nodes[node.parentId!]!.children.indexOf(node.id);
  return [{ op: "delete", id: node.id }, ...buildOps(spec, node.parentId!, { x: node.x, y: node.y, index, id: node.id }).ops];
}

// ---------- logos and pictures

export const isLogoSlot = (doc: Doc, n: ViewportNode) => n.name === "Logo" && doc.nodes[n.parentId ?? ""]?.name === "Brand";
export const isPictureSlot = (n: ViewportNode) => ["Picture goes here", "Product picture", "Picture", "Photo"].includes(n.name) || /^Logo \d+$/.test(n.name);

/** The logo already in use, so parts added later wear it too. */
export function brandLogo(doc: Doc): Asset | null {
  const used = Object.values(doc.nodes).find((n) => n.type === "image" && isLogoSlot(doc, n));
  return used?.assetId ? (doc.assets[used.assetId] ?? null) : null;
}

/** A layer standing where another one stood, showing a picture. */
function replace(doc: Doc, old: ViewportNode, assetId: string, width: number, height: number, cornerRadius: ViewportNode["cornerRadius"] = 0): Op[] {
  const index = doc.nodes[old.parentId!]!.children.indexOf(old.id);
  const node = createNode("image", { id: old.id, parentId: old.parentId, name: old.name, x: old.x, y: old.y, width, height, assetId, cornerRadius, positioning: old.positioning, link: old.link, animation: old.animation, source: old.source, reusable: old.reusable });
  return [{ op: "delete", id: old.id }, { op: "create", node, index }];
}

const WIDEST = 320;

/** How tall the logo is now, so every spot and every new part match. */
export function logoHeight(doc: Doc): number {
  const heights = Object.values(doc.nodes).filter((n) => n.type === "image" && isLogoSlot(doc, n)).map((n) => n.height);
  return heights.length ? Math.max(...heights) : 40;
}

/** Put the logo in every brand slot, or only those inside `within`. Wide logos replace the brand name too. */
export function logoOps(doc: Doc, asset: Asset, within?: NodeId, height = logoHeight(doc)): Op[] {
  const inside = (n: ViewportNode) => {
    for (let c: ViewportNode | undefined = n; c; c = c.parentId ? doc.nodes[c.parentId] : undefined) if (c.id === within) return true;
    return !within;
  };
  const ratio = asset.width / asset.height;
  return Object.values(doc.nodes)
    .filter((n) => isLogoSlot(doc, n) && inside(n))
    .flatMap((slot) => {
      const name = doc.nodes[slot.parentId!]!.children.map((c) => doc.nodes[c]!).find((c) => c.name === "Name");
      return [
        ...replace(doc, slot, asset.id, Math.min(WIDEST, Math.round(height * ratio)), Math.min(height, Math.round(WIDEST / ratio))),
        // A wide logo already spells the name.
        ...(name ? [{ op: "update" as const, id: name.id, set: { visible: ratio < 2 } }] : []),
      ];
    });
}

/** Fill a placeholder with a picture, at the placeholder's own size. */
export function pictureOps(doc: Doc, id: NodeId, asset: Asset): Op[] {
  const slot = doc.nodes[id]!;
  if (/^Logo \d+$/.test(slot.name)) {
    const scale = Math.min(slot.width / asset.width, 40 / asset.height);
    return replace(doc, slot, asset.id, Math.round(asset.width * scale), Math.round(asset.height * scale));
  }
  return replace(doc, slot, asset.id, slot.width, slot.height, slot.type === "ellipse" ? slot.width / 2 : slot.cornerRadius);
}

/** The logo or picture placeholder under a page point, if there is one. */
export function slotAt(doc: Doc, pageId: NodeId, p: { x: number; y: number }): { logo: true } | { picture: NodeId } | null {
  for (const id of [...hitTestPath(doc as ViewportDocument, pageId, p)].reverse()) {
    const n = doc.nodes[id]!;
    if (isLogoSlot(doc, n) || n.name === "Brand") return { logo: true };
    if (isPictureSlot(n)) return { picture: id };
  }
  return null;
}

/** The picture without its empty border: transparent, or the flat colour of its corner. Null if there is none. */
function crop(img: HTMLImageElement) {
  const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const flat = d[3]! > 250;
  const empty = (i: number) => (flat ? Math.abs(d[i]! - d[0]!) + Math.abs(d[i + 1]! - d[1]!) + Math.abs(d[i + 2]! - d[2]!) < 36 : d[i + 3]! < 40);
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!empty((y * w + x) * 4)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < 0 || (left === 0 && top === 0 && right === w - 1 && bottom === h - 1)) return null;
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")!.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return { width: out.width, height: out.height, data: out.toDataURL("image/png").split(",")[1]! };
}

/** Read an image file into a document asset. Works for SVG logos as well as photos. */
export async function readPicture(file: File, { trim = false } = {}): Promise<Asset> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not an image.`);
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is larger than 10 MB. Use a smaller copy.`);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // Logo files often carry wide empty margins that would shrink the artwork to a speck.
    // SVG is left alone so that it stays sharp.
    const cropped = trim && file.type !== "image/svg+xml" ? crop(img) : null;
    if (cropped) return { id: newId("a_"), name: file.name, mime: "image/png", ...cropped };
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { id: newId("a_"), name: file.name, mime: file.type, width: img.naturalWidth || 300, height: img.naturalHeight || 150, data: btoa(binary) };
  } catch (e) {
    throw new Error(`${file.name} could not be read as a picture.`, { cause: e });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The largest model that still fits in a client link with a design around it. */
export const MAX_MODEL_BYTES = 2_500_000;

export async function readModel(file: File): Promise<Asset> {
  if (file.size > MAX_MODEL_BYTES) throw new Error("That model is over 2.5 MB. Export a lighter one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== "glTF") throw new Error("Choose a .glb file.");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return modelAsset(newId("a_"), file.name, btoa(binary));
}
