import {
  DEFAULT_TEXT_STYLE,
  DOCUMENT_FORMAT,
  SCHEMA_VERSION,
  type NodeId,
  type NodeType,
  type ViewportDocument,
  type ViewportNode,
} from "./model";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Short random ids, unique enough for local documents (36^10 space). */
export function newId(prefix = ""): string {
  let out = "";
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return prefix + out;
}

export function createDocument(name = "Untitled", now = new Date()): ViewportDocument {
  const page = createNode("page", { name: "Page 1", parentId: null });
  const iso = now.toISOString();
  return {
    format: DOCUMENT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    id: newId("doc_"),
    name,
    createdAt: iso,
    updatedAt: iso,
    pageIds: [page.id],
    nodes: { [page.id]: page },
    assets: {},
    tokens: {},
  };
}

const DEFAULT_NAMES: Record<NodeType, string> = {
  page: "Page",
  frame: "Frame",
  group: "Group",
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  text: "Text",
  vector: "Vector",
  image: "Image",
};

/** Build a complete node with defaults. The node is not inserted anywhere. */
export function createNode(type: NodeType, props: Partial<ViewportNode> & { parentId: NodeId | null }): ViewportNode {
  const base: ViewportNode = {
    id: newId("n_"),
    type,
    name: DEFAULT_NAMES[type],
    parentId: props.parentId,
    children: [],
    x: 0,
    y: 0,
    width: type === "page" ? 0 : 100,
    height: type === "page" ? 0 : 100,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [],
    strokes: [],
    effects: [],
    cornerRadius: 0,
  };
  if (type === "frame") {
    base.fills = [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }];
    base.clipContent = true;
  }
  if (type === "rectangle" || type === "ellipse" || type === "vector") {
    base.fills = [{ type: "solid", color: { r: 0.85, g: 0.85, b: 0.85, a: 1 } }];
  }
  if (type === "text") {
    base.characters = "Text";
    base.textStyle = { ...DEFAULT_TEXT_STYLE };
    base.textAutoResize = "width-and-height";
    base.fills = [{ type: "solid", color: { r: 0, g: 0, b: 0, a: 1 } }];
  }
  const node = { ...base, ...props, children: props.children ?? [] };
  return node;
}

/** Deep copy via structuredClone; documents are plain data. */
export function cloneDocument(doc: ViewportDocument): ViewportDocument {
  return structuredClone(doc);
}
