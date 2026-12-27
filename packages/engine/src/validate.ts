import { ENTRANCES, LOOPS } from "./motion";
import {
  CONTAINER_TYPES,
  DOCUMENT_FORMAT,
  type Color,
  type Paint,
  type ViewportDocument,
  type ViewportNode,
} from "./model";

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];
  constructor(issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.path}: ${i.message}`).join("; "));
    this.name = "ValidationError";
    this.issues = issues;
  }
}

const NODE_TYPES = new Set(["page", "frame", "group", "rectangle", "ellipse", "text", "vector", "image"]);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function checkColor(c: Color | undefined, path: string, out: ValidationIssue[]) {
  if (!c || typeof c !== "object") return out.push({ path, message: "colour is required" });
  for (const k of ["r", "g", "b", "a"] as const) {
    const v = c[k];
    if (!finite(v) || v < 0 || v > 1) out.push({ path: `${path}.${k}`, message: "must be a number from 0 to 1" });
  }
}

function checkPaint(p: Paint, path: string, out: ValidationIssue[]) {
  if (p.type === "solid") checkColor(p.color, `${path}.color`, out);
  else if (p.type === "linear-gradient") {
    if (!finite(p.angle)) out.push({ path: `${path}.angle`, message: "must be a number" });
    if (!Array.isArray(p.stops) || p.stops.length < 2) out.push({ path: `${path}.stops`, message: "needs at least 2 stops" });
    else p.stops.forEach((s, i) => checkColor(s.color, `${path}.stops[${i}].color`, out));
  } else if (p.type === "image") {
    if (typeof p.assetId !== "string") out.push({ path: `${path}.assetId`, message: "is required" });
  } else out.push({ path, message: `unknown paint type ${(p as { type: string }).type}` });
}

/** Validate one node's own fields (not its relationships). */
export function validateNodeShape(n: ViewportNode, path = `nodes.${n?.id}`): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (!n || typeof n !== "object") return [{ path, message: "node must be an object" }];
  if (typeof n.id !== "string" || !n.id) out.push({ path: `${path}.id`, message: "is required" });
  if (!NODE_TYPES.has(n.type)) out.push({ path: `${path}.type`, message: `unknown type ${n.type}` });
  if (typeof n.name !== "string") out.push({ path: `${path}.name`, message: "must be a string" });
  if (!Array.isArray(n.children)) out.push({ path: `${path}.children`, message: "must be an array" });
  for (const k of ["x", "y", "width", "height", "rotation", "opacity"] as const) {
    if (!finite(n[k])) out.push({ path: `${path}.${k}`, message: "must be a finite number" });
  }
  if (finite(n.width) && n.width < 0) out.push({ path: `${path}.width`, message: "must not be negative" });
  if (finite(n.height) && n.height < 0) out.push({ path: `${path}.height`, message: "must not be negative" });
  if (finite(n.opacity) && (n.opacity < 0 || n.opacity > 1)) out.push({ path: `${path}.opacity`, message: "must be 0 to 1" });
  if (!Array.isArray(n.fills)) out.push({ path: `${path}.fills`, message: "must be an array" });
  else n.fills.forEach((p, i) => checkPaint(p, `${path}.fills[${i}]`, out));
  if (!Array.isArray(n.strokes)) out.push({ path: `${path}.strokes`, message: "must be an array" });
  else
    n.strokes.forEach((s, i) => {
      checkPaint(s.paint, `${path}.strokes[${i}].paint`, out);
      if (!finite(s.width) || s.width < 0) out.push({ path: `${path}.strokes[${i}].width`, message: "must be >= 0" });
    });
  if (!Array.isArray(n.effects)) out.push({ path: `${path}.effects`, message: "must be an array" });
  if (n.type !== "page" && n.parentId === null) out.push({ path: `${path}.parentId`, message: "only pages may have no parent" });
  if (n.type === "page" && n.parentId !== null) out.push({ path: `${path}.parentId`, message: "pages cannot have a parent" });
  if (!CONTAINER_TYPES.has(n.type) && Array.isArray(n.children) && n.children.length > 0) {
    out.push({ path: `${path}.children`, message: `${n.type} nodes cannot have children` });
  }
  if (n.type === "text") {
    if (typeof n.characters !== "string") out.push({ path: `${path}.characters`, message: "is required for text" });
    if (!n.textStyle) out.push({ path: `${path}.textStyle`, message: "is required for text" });
    else if (!finite(n.textStyle.fontSize) || n.textStyle.fontSize <= 0)
      out.push({ path: `${path}.textStyle.fontSize`, message: "must be > 0" });
    // It ends up in generated CSS, so nothing else is allowed through.
    if (n.textStyle?.underline !== undefined && !["solid", "dotted", "dashed"].includes(n.textStyle.underline))
      out.push({ path: `${path}.textStyle.underline`, message: "must be solid, dotted or dashed" });
  }
  if (n.overrides && !(Array.isArray(n.overrides) && n.overrides.every((k) => typeof k === "string")))
    out.push({ path: `${path}.overrides`, message: "must be a list of property names" });
  const a = n.animation;
  if (a && !((!a.enter || ENTRANCES.some((e) => e.key === a.enter)) && (!a.loop || LOOPS.some((l) => l.key === a.loop)) && finite(a.delay) && a.delay >= 0 && finite(a.speed) && a.speed > 0))
    out.push({ path: `${path}.animation`, message: "needs a known preset, a delay and a speed" });
  if (n.link && !(typeof n.link.to === "string" && ["instant", "fade", "slide"].includes(n.link.transition)))
    out.push({ path: `${path}.link`, message: "needs a screen to go to and a known transition" });
  if (n.tilt && !(finite(n.tilt.x) && finite(n.tilt.y) && finite(n.tilt.perspective) && n.tilt.perspective > 0))
    out.push({ path: `${path}.tilt`, message: "needs numbers for x, y and a positive perspective" });
  if (n.component) {
    const c = n.component;
    if (typeof c.key !== "string" || typeof c.style !== "string" || !c.variant || Object.values(c.variant).some((v) => typeof v !== "string"))
      out.push({ path: `${path}.component`, message: "must name a component, a style and text values" });
  }
  if (n.type === "vector" && typeof n.path !== "string") out.push({ path: `${path}.path`, message: "is required for vectors" });
  if (n.type === "image" && typeof n.assetId !== "string") out.push({ path: `${path}.assetId`, message: "is required for images" });
  if (n.layout) {
    const l = n.layout;
    if (l.direction !== "horizontal" && l.direction !== "vertical")
      out.push({ path: `${path}.layout.direction`, message: "must be horizontal or vertical" });
    if (!finite(l.gap)) out.push({ path: `${path}.layout.gap`, message: "must be a number" });
    if (n.type !== "frame") out.push({ path: `${path}.layout`, message: "only frames support auto layout" });
  }
  return out;
}

/** Full structural validation: shapes, parent/child symmetry, no cycles, assets. */
export function validateDocument(doc: ViewportDocument): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (doc.format !== DOCUMENT_FORMAT) out.push({ path: "format", message: `expected ${DOCUMENT_FORMAT}` });
  if (!Array.isArray(doc.pageIds) || doc.pageIds.length === 0) out.push({ path: "pageIds", message: "needs at least one page" });
  const nodes = doc.nodes ?? {};
  for (const [id, n] of Object.entries(nodes)) {
    if (n.id !== id) out.push({ path: `nodes.${id}.id`, message: "does not match its key" });
    out.push(...validateNodeShape(n));
    if (n.parentId !== null) {
      const parent = nodes[n.parentId];
      if (!parent) out.push({ path: `nodes.${id}.parentId`, message: `parent ${n.parentId} does not exist` });
      else if (!parent.children.includes(id)) out.push({ path: `nodes.${id}.parentId`, message: "parent does not list this child" });
    } else if (!doc.pageIds.includes(id)) out.push({ path: `nodes.${id}`, message: "page is not in pageIds" });
    for (const c of n.children ?? []) {
      const child = nodes[c];
      if (!child) out.push({ path: `nodes.${id}.children`, message: `child ${c} does not exist` });
      else if (child.parentId !== id) out.push({ path: `nodes.${id}.children`, message: `child ${c} has another parent` });
    }
    if (n.type === "image" && n.assetId && !doc.assets?.[n.assetId])
      out.push({ path: `nodes.${id}.assetId`, message: `asset ${n.assetId} does not exist` });
  }
  for (const pid of doc.pageIds ?? []) {
    if (nodes[pid]?.type !== "page") out.push({ path: "pageIds", message: `${pid} is not a page` });
  }
  // Cycle check: every node must reach a page by walking parents.
  for (const id of Object.keys(nodes)) {
    const seen = new Set<string>();
    let cur: ViewportNode | undefined = nodes[id];
    while (cur && cur.parentId !== null) {
      if (seen.has(cur.id)) {
        out.push({ path: `nodes.${id}`, message: "parent chain contains a cycle" });
        break;
      }
      seen.add(cur.id);
      cur = nodes[cur.parentId];
    }
  }
  return out;
}
