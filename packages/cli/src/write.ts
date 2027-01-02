import type { McpServer } from "@modelcontextprotocol/server";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import * as z from "zod";
import {
  behaviourOps,
  buildOps,
  applyOps,
  buildTemplate,
  checkDesign,
  createNode,
  DocumentStore,
  fitOps,
  hexToColor,
  INSERTABLES,
  sampleOps,
  restyle,
  STYLES,
  TEMPLATES,
  publishFiles,
  type Op,
  type ViewportNode,
} from "@viewport/engine";
import type { Changes } from "./changes";
import { registerDrawTools } from "./draw";
import { DocumentSource, EXTENSION, saveDocumentFile, writeFileAtomic } from "./files";

/**
 * Tools that let an agent make and change designs. They are offered only when
 * the server is started with --write, or for the design open in the editor when
 * it is started without a folder. New files stay in its folder; documents
 * named with --doc can be changed wherever they are.
 */

const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
/** These remove something, so an assistant that asks before such things will ask. */
const TAKES_AWAY = new Set(["delete_layer", "erase_strokes", "undo_change", "restore_checkpoint"]);
const docId = z.string().optional().describe("Document id or file name. Optional when only one document is open.");
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A plain file name inside the folder: no paths, no way out. */
function inside(dir: string, name: string, extension: string): string {
  // ":" would name a stream of another file on Windows, and a few names are devices there.
  if (name !== basename(name) || name.startsWith(".") || name.includes(":") || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) throw new Error("Give a file name without folders.");
  return join(dir, extname(name).toLowerCase() === extension ? name : `${name}${extension}`);
}

const props = z.object({
  name: z.string().optional(),
  text: z.string().optional().describe("Words of a text layer."),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  widthSizing: z.enum(["fixed", "hug", "fill"]).optional(),
  heightSizing: z.enum(["fixed", "hug", "fill"]).optional(),
  fill: hex.optional().describe("Background colour, or text colour on a text layer."),
  radius: z.number().min(0).optional(),
  opacity: z.number().min(0).max(1).optional(),
  visible: z.boolean().optional(),
  fontSize: z.number().min(1).optional(),
  fontWeight: z.number().min(100).max(900).optional(),
  letterSpacing: z.number().optional(),
  lineHeight: z.number().optional().describe("Pixels."),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  direction: z.enum(["vertical", "horizontal", "none"]).optional().describe("Auto layout direction of a frame."),
  gap: z.number().min(0).optional(),
  padding: z.number().min(0).optional(),
  justify: z.enum(["start", "center", "end", "space-between"]).optional(),
  alignItems: z.enum(["start", "center", "end"]).optional(),
  linkTo: z.string().optional().describe("Screen id a click goes to, or 'back'."),
  enter: z.enum(["fade", "rise", "drop", "pop", "left", "right", "spin"]).optional().describe("Entrance animation."),
  loop: z.enum(["float", "pulse", "wiggle", "turn"]).optional(),
  delay: z.number().min(0).max(5000).optional().describe("Animation delay in ms."),
});
type Props = z.infer<typeof props>;

/** The node fields that `p` asks to change on `n`. */
function patch(n: ViewportNode, p: Props): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ["name", "x", "y", "width", "height", "opacity", "visible"] as const) if (p[k] !== undefined) out[k] = p[k];
  if (p.width !== undefined) out.horizontalSizing = "fixed";
  if (p.height !== undefined) out.verticalSizing = "fixed";
  if (p.widthSizing) out.horizontalSizing = p.widthSizing;
  if (p.heightSizing) out.verticalSizing = p.heightSizing;
  if (p.text !== undefined) out.characters = p.text;
  if (p.fill) out.fills = [{ type: "solid", color: hexToColor(p.fill)! }];
  if (p.radius !== undefined) out.cornerRadius = p.radius;
  if (n.type === "text") {
    const style = { ...n.textStyle! };
    for (const k of ["fontSize", "fontWeight", "letterSpacing", "lineHeight", "textAlign"] as const) if (p[k] !== undefined) (style as Record<string, unknown>)[k] = p[k];
    out.textStyle = style;
    // A given width means the words wrap inside it.
    if (p.width !== undefined || p.widthSizing === "fill") out.textAutoResize = "height";
  }
  if (p.direction === "none") out.layout = undefined;
  else if (n.type === "frame" && (p.direction || p.gap !== undefined || p.padding !== undefined || p.justify || p.alignItems)) {
    const l = n.layout ?? { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "start" };
    const pad = p.padding;
    out.layout = { ...l, direction: p.direction ?? l.direction, gap: p.gap ?? l.gap, padding: pad === undefined ? l.padding : { top: pad, right: pad, bottom: pad, left: pad }, primaryAlign: p.justify ?? l.primaryAlign, counterAlign: p.alignItems ?? l.counterAlign };
  }
  if (p.linkTo !== undefined) out.link = p.linkTo ? { to: p.linkTo, transition: "slide" } : undefined;
  if (p.enter || p.loop || p.delay !== undefined) {
    if (!p.enter && !p.loop && !n.animation) throw new Error("delay needs an enter or loop animation.");
    out.animation = { delay: 0, speed: 1, ...n.animation, ...(p.enter ? { enter: p.enter } : {}), ...(p.loop ? { loop: p.loop } : {}), ...(p.delay !== undefined ? { delay: p.delay } : {}) };
  }
  return out;
}

const kind = z.enum(["frame", "text", "rectangle", "ellipse"]);
const variant = z.record(z.string(), z.string());

/** One layer of a tree given to add_layers: a layer of one's own, or a ready-made part. */
const layer = z.object({
  type: kind.optional().describe("Give type or component."),
  component: z.string().optional(),
  variant: variant.optional(),
  style: z.string().optional(),
  props: props.optional(),
  get children() {
    return z.array(layer).optional().describe("Layers inside this frame, in order.");
  },
});
type Layer = z.infer<typeof layer>;
interface Added {
  nodeId: string;
  name: string;
  children?: Added[];
}
const MOST_LAYERS = 500;

/** Width and height from the header of a PNG or JPEG. */
function pictureSize(data: Buffer): { width: number; height: number; mime: string } {
  if (data.subarray(1, 4).toString() === "PNG") return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), mime: "image/png" };
  if (data[0] === 0xff && data[1] === 0xd8) {
    for (let i = 2; i + 9 < data.length; i += 2 + data.readUInt16BE(i + 2)) {
      const marker = data[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5), mime: "image/jpeg" };
    }
  }
  throw new Error("Only PNG and JPEG pictures can be added.");
}

export function registerWriteTools(server: McpServer, source: DocumentSource, dir: string | undefined, changes: Changes, json: (value: unknown) => unknown, fail: (message: string) => unknown) {
  const root = resolve(dir ?? ".");
  const tool = <S extends z.ZodObject>(name: string, title: string, description: string, inputSchema: S, run: (args: z.infer<S>) => unknown, writes = true) =>
    server.registerTool(name, { title, description, inputSchema, annotations: writes ? (TAKES_AWAY.has(name) ? { ...WRITES, destructiveHint: true } : WRITES) : { ...WRITES, readOnlyHint: true, idempotentHint: true } }, (async (args: z.infer<S>) => {
      try {
        await source.refresh();
        return json(await run(args));
      } catch (e) {
        return fail((e as Error).message);
      }
    }) as never);

  const edit = <T>(documentId: string | undefined, label: string, change: (store: DocumentStore) => T) => changes.edit(documentId, label, change);
  /** These work with files, so they need a folder to keep them in. */
  const folderTool = (dir ? tool : () => undefined) as typeof tool;
  const need = (store: DocumentStore, id: string) => {
    const n = store.doc.nodes[id];
    if (!n) throw new Error(`Node "${id}" not found.`);
    return n;
  };

  folderTool("create_document", "Create document", `Start a new website design. Templates: blank, ${TEMPLATES.map((t) => t.key).join(", ")}.`, z.object({ file: z.string(), name: z.string().optional(), template: z.string().default("blank") }), ({ file, name, template }) => {
    const path = inside(root, file, EXTENSION);
    if (existsSync(path)) throw new Error("That file already exists.");
    const doc = buildTemplate(template);
    // The empty starter screen is for people; left beside an agent's screens it would be the front page.
    if (template === "blank") applyOps(doc, doc.nodes[doc.pageIds[0]!]!.children.map((id) => ({ op: "delete", id })));
    doc.name = name ?? basename(path, EXTENSION);
    saveDocumentFile(path, doc);
    return { file: basename(path), pageId: doc.pageIds[0], screens: doc.nodes[doc.pageIds[0]!]!.children };
  });

  tool("list_components", "List components", "Ready-made parts with their variants, and the visual styles. Use them as a start and restyle them; design original sections with add_layer.", z.object({}), () => ({
    styles: STYLES.map((s) => s.key),
    components: INSERTABLES.map((i) => ({ key: i.key, label: i.label, group: i.group, variants: Object.fromEntries(i.properties.map((p) => [p.name, p.values])) })),
  }));

  const place = (store: DocumentStore, parentId: string | undefined, type: z.infer<typeof kind>, p: Props, index?: number) => {
    const parent = need(store, parentId ?? store.doc.pageIds[0]!);
    const screen = parent.type === "page";
    const right = parent.children.reduce((max, c) => Math.max(max, store.doc.nodes[c]!.x + store.doc.nodes[c]!.width), -120);
    const base = createNode(type, {
      parentId: parent.id,
      name: p.name ?? (screen ? "Screen" : type),
      ...(screen ? { x: right + 120, width: 1440, height: 900 } : {}),
      ...(screen && type === "frame" ? { layout: { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "center" as const } } : {}),
      ...(type === "text" ? { characters: p.text ?? "Text" } : {}),
    });
    const node = { ...base, ...patch(base, p) } as ViewportNode;
    store.transact("Add layer", [{ op: "create", node, ...(index === undefined ? {} : { index }) }]);
    return node.id;
  };

  const placeComponent = (store: DocumentStore, parentId: string, component: string, choices: Record<string, string>, style: string, index?: number) => {
    const item = INSERTABLES.find((i) => i.key === component);
    if (!item) throw new Error(`No component "${component}". Use list_components.`);
    const parent = need(store, parentId);
    const spec = restyle(item.spec(choices), style);
    spec.props.component = { key: component, variant: choices, style };
    const { id, ops } = buildOps(spec, parent.id, index === undefined ? {} : { index });
    store.transact("Add component", [...sampleOps(store.doc, spec.props.scene), ...ops]);
    const behaviour = behaviourOps(store.doc, id);
    if (behaviour.length) store.transact("Make it work", behaviour);
    if (parent.type === "frame" && store.doc.nodes[id]!.width > parent.width) {
      const fit = fitOps(store.doc, id, parent.width);
      if (fit.length) store.transact("Fit", fit);
    }
    return id;
  };

  tool("add_layer", "Add layer", "Add one screen or layer you design yourself. Omit parentId for a new screen on the page. For more than one, use add_layers.", z.object({ documentId: docId, parentId: z.string().optional(), type: kind, index: z.number().int().min(0).optional(), props: props.default({}) }), ({ documentId, parentId, type, index, props: p }) =>
    edit(documentId, "Add layer", (store) => ({ nodeId: place(store, parentId, type, p, index) })),
  );

  tool("add_layers", "Add layers", "Add a whole screen or section at once: a tree of layers, each with its children, which may include ready-made components. Omit parentId to add screens to the page. If any layer is wrong, nothing is added. Returns the ids, in the same shape.", z.object({ documentId: docId, parentId: z.string().optional(), index: z.number().int().min(0).optional(), layers: z.array(layer).min(1) }), ({ documentId, parentId, index, layers }) =>
    edit(documentId, "Add layers", (store) => {
      let count = 0;
      const add = (l: Layer, parent: string | undefined, at?: number): Added => {
        if (++count > MOST_LAYERS) throw new Error(`That is more than ${MOST_LAYERS} layers. Add one section at a time.`);
        if (Boolean(l.type) === Boolean(l.component)) throw new Error("Each layer needs a type or a component, not both.");
        if (l.component) {
          if (l.children?.length || l.props) throw new Error("A component takes no props or children here. Change it afterwards.");
          const id = placeComponent(store, parent ?? store.doc.pageIds[0]!, l.component, l.variant ?? {}, l.style ?? "clean", at);
          return { nodeId: id, name: store.doc.nodes[id]!.name };
        }
        if (l.children?.length && l.type !== "frame") throw new Error(`Only a frame can hold layers, not a ${l.type}.`);
        const id = place(store, parent, l.type!, l.props ?? {}, at);
        const name = store.doc.nodes[id]!.name;
        return l.children?.length ? { nodeId: id, name, children: l.children.map((c) => add(c, id)) } : { nodeId: id, name };
      };
      return { added: layers.map((l, i) => add(l, parentId, index === undefined ? undefined : index + i)) };
    }),
  );

  tool("add_component", "Add component", "Add a ready-made part inside a screen or frame. It shrinks to fit narrow parents, and toggles, tabs, menus and accordions work when published.", z.object({ documentId: docId, parentId: z.string(), component: z.string(), variant: variant.default({}), style: z.string().default("clean"), index: z.number().int().min(0).optional() }), ({ documentId, parentId, component, variant: choices, style, index }) =>
    edit(documentId, "Add component", (store) => ({ nodeId: placeComponent(store, parentId, component, choices, style, index) })),
  );

  tool("update_layer", "Update layer", "Change words, colour, size, typography, layout, links or animation of one layer.", z.object({ documentId: docId, nodeId: z.string(), props }), ({ documentId, nodeId, props: p }) =>
    edit(documentId, "Update layer", (store) => {
      const set = patch(need(store, nodeId), p);
      if (!Object.keys(set).length) throw new Error("Nothing to change.");
      store.transact("Update layer", [{ op: "update", id: nodeId, set }]);
      return { nodeId, changed: Object.keys(set) };
    }),
  );

  tool("delete_layer", "Delete layer", "Remove a layer and everything inside it.", z.object({ documentId: docId, nodeId: z.string() }), ({ documentId, nodeId }) =>
    edit(documentId, "Delete layer", (store) => {
      need(store, nodeId);
      store.transact("Delete", [{ op: "delete", id: nodeId }]);
      return { deleted: nodeId };
    }),
  );

  folderTool("add_picture", "Add picture", "Place a PNG or JPEG that is in the project folder. You must have the right to use it: say where it came from.", z.object({ documentId: docId, parentId: z.string(), file: z.string(), source: z.string().describe("Where the picture came from and its licence."), width: z.number().positive(), height: z.number().positive().optional(), index: z.number().int().min(0).optional() }), ({ documentId, parentId, file, source: origin, width, height, index }) =>
    edit(documentId, "Add picture", (store) => {
      need(store, parentId);
      if (!existsSync(resolve(root, file))) throw new Error("There is no such picture in the project folder.");
      const path = realpathSync(resolve(root, file));
      if (!path.startsWith(realpathSync(root) + sep)) throw new Error("The picture must be inside the project folder.");
      const data = readFileSync(path);
      if (data.length > 8_000_000) throw new Error("That picture is over 8 MB; make it smaller first.");
      const size = pictureSize(data);
      const asset = { id: `asset_${store.version}_${Date.now().toString(36)}`, name: `${basename(path)} (${origin})`, mime: size.mime, width: size.width, height: size.height, data: data.toString("base64") };
      const node = createNode("image", { parentId, name: basename(path), assetId: asset.id, width, height: height ?? Math.round((width * size.height) / size.width) });
      const ops: Op[] = [{ op: "putAsset", asset }, { op: "create", node, ...(index === undefined ? {} : { index }) }];
      store.transact("Add picture", ops);
      return { nodeId: node.id };
    }),
  );

  tool("check_quality", "Check quality", "Contrast, tiny text, placeholder wording, empty picture slots and phone layout faults. Fix every 'fix' before publishing. It cannot judge whether the design is any good: look at screenshots for that.", z.object({ documentId: docId }), ({ documentId }) => {
    const findings = checkDesign(source.get(documentId));
    return { fix: findings.filter((f) => f.severity === "fix").length, consider: findings.filter((f) => f.severity === "consider").length, findings: findings.slice(0, 60) };
  });

  folderTool("publish_site", "Publish site", "Write the design into the project folder, ready to host. A website gets one HTML file per screen (`file` is the front page, the others are named after their screens) with phone and tablet layouts; a presentation, document or 3D story is one file.", z.object({ documentId: docId, file: z.string() }), ({ documentId, file }) => {
    const files = publishFiles(source.get(documentId), { index: basename(inside(root, file, ".html")) });
    // Replace only pages Viewport made, never one somebody wrote. All are checked before any is written.
    for (const { name } of files) {
      const path = join(root, name);
      if (existsSync(path) && !readFileSync(path, "utf8").includes('<meta name="generator" content="Viewport">')) throw new Error(`${name} already exists and was not made by Viewport. Choose another name.`);
    }
    for (const f of files) writeFileAtomic(join(root, f.name), f.html);
    return { file: files[0]!.name, pages: files.map((f) => f.name), bytes: files.reduce((sum, f) => sum + Buffer.byteLength(f.html), 0) };
  });

  registerDrawTools(tool, source, changes, dir);
}
