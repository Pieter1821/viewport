/** What the editor does with ready-made components: variants, logos and picture placeholders. */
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
  walk<ViewportNode>(node, (n) => n.name, (n) => n.children.map((c) => doc.nodes[c]!), (path, n) => {
    if (n.characters !== undefined && n.characters !== before.get(path)) typed.set(path, n.characters);
  });

  const spec = restyle(item.spec(next.variant), next.style);
  walkSpec(spec, (path, s) => typed.has(path) && (s.props.characters = typed.get(path)));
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
  const node = createNode("image", { id: old.id, parentId: old.parentId, name: old.name, x: old.x, y: old.y, width, height, assetId, cornerRadius, positioning: old.positioning });
  return [{ op: "delete", id: old.id }, { op: "create", node, index }];
}

/** Put the logo in every brand slot, or only those inside `within`. Wide logos replace the brand name too. */
export function logoOps(doc: Doc, asset: Asset, within?: NodeId): Op[] {
  const inside = (n: ViewportNode) => {
    for (let c: ViewportNode | undefined = n; c; c = c.parentId ? doc.nodes[c.parentId] : undefined) if (c.id === within) return true;
    return !within;
  };
  const ratio = asset.width / asset.height;
  const height = 32;
  return Object.values(doc.nodes)
    .filter((n) => isLogoSlot(doc, n) && inside(n))
    .flatMap((slot) => {
      const name = doc.nodes[slot.parentId!]!.children.map((c) => doc.nodes[c]!).find((c) => c.name === "Name");
      return [
        ...replace(doc, slot, asset.id, Math.min(220, Math.round(height * ratio)), Math.min(height, Math.round(220 / ratio))),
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

/** Read an image file into a document asset. Works for SVG logos as well as photos. */
export async function readPicture(file: File): Promise<Asset> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not an image.`);
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is larger than 10 MB. Use a smaller copy.`);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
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
