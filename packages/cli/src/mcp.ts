import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";
import { createMcpHandler, McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
import {
  adapted,
  BREAKPOINTS,
  compactNode,
  darkened,
  documentTree,
  exportCssVariables,
  exportDtcgJson,
  exportSvg,
  flattenTokens,
  generateDesignMd,
  inspectNode,
  measureBetween,
  pageOf,
  searchNodes,
  summarizeDocument,
  type ViewportDocument,
} from "@viewport/engine";
import { DocumentSource } from "./files";
import { renderNodePng } from "./render";
import { registerWriteTools } from "./write";
import { VERSION } from "./version";

/**
 * Viewport MCP server.
 *
 * Read-only unless started with a folder to write in (--write). Responses
 * are bounded (depth, limit, max characters) and report what was left out so
 * agents can drill down instead of receiving thousands of nodes. Local file
 * paths are never returned, only file names.
 */

const MAX_TEXT = 60_000;

function json(value: unknown) {
  let text = JSON.stringify(value, null, 1);
  let truncated = false;
  if (text.length > MAX_TEXT) {
    text = text.slice(0, MAX_TEXT);
    truncated = true;
  }
  return {
    content: [{ type: "text" as const, text: truncated ? `${text}\n... [truncated at ${MAX_TEXT} characters; narrow the request with depth, limit or nodeId]` : text }],
  };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const docId = z.string().optional().describe("Document id or file name. Optional when only one document is open.");

function node(doc: ViewportDocument, id: string) {
  const n = doc.nodes[id];
  if (!n) throw new Error(`Node "${id}" not found. Use get_document_tree or search_nodes to find node ids.`);
  return n;
}

export const INSTRUCTIONS = `Viewport exposes design documents (.viewport files) for inspection.
Start with get_document_summary, then get_document_tree on a page or frame (keep depth small), then get_node or get_node_css on specific nodes.
Use get_screenshot to see a frame. Use generate_design_md for a design-system summary.
Every tool is read-only. Values come straight from the document: sizes are CSS pixels, colours are hex, token references appear as CSS variables.`;

const WRITE_INSTRUCTIONS = `Viewport creates, edits, previews and publishes website designs (.viewport files) in one folder.
Build with create_document, add_layer, add_component and update_layer. Look at your work with get_screenshot using device "desktop", "tablet" and "phone",
run check_quality until nothing is left to fix, then publish_site, which writes semantic HTML. Its forms send nothing anywhere: tell the person.`;

export function buildServer(source: DocumentSource, writeDir?: string): McpServer {
  const server = new McpServer({ name: "viewport", version: VERSION }, { instructions: writeDir ? WRITE_INSTRUCTIONS : INSTRUCTIONS });
  if (writeDir) registerWriteTools(server, source, writeDir, json, fail);

  const tool = <S extends z.ZodObject>(
    name: string,
    title: string,
    description: string,
    inputSchema: S,
    run: (args: z.infer<S>) => unknown | Promise<unknown>,
  ) =>
    server.registerTool(name, { title, description, inputSchema, annotations: READ_ONLY }, (async (args: z.infer<S>) => {
      try {
        const out = await run(args);
        return out && typeof out === "object" && "content" in (out as object) ? out : json(out);
      } catch (e) {
        return fail((e as Error).message);
      }
    }) as never);

  tool("get_viewport_status", "Viewport status", "Server version, mode and number of available documents.", z.object({}), () => ({
    version: VERSION,
    mode: writeDir ? "read-write" : "read-only",
    documents: source.list().length,
  }));

  tool("list_documents", "List documents", "Documents this server can read, with id, name, node count and last update.", z.object({}), () => source.list());

  tool(
    "get_document_summary",
    "Document summary",
    "Pages, top-level frames, node counts by type, token and asset counts. Cheap; call this first.",
    z.object({ documentId: docId }),
    ({ documentId }) => summarizeDocument(source.get(documentId)),
  );

  tool(
    "get_document_tree",
    "Document tree",
    "Outline of a page or node: id, type, name, position and size per node. Bounded by depth and limit; omittedChildren tells you where to drill down.",
    z.object({
      documentId: docId,
      nodeId: z.string().optional().describe("Root node. Defaults to the first page."),
      depth: z.number().int().min(0).max(12).default(2),
      limit: z.number().int().min(1).max(1000).default(150),
      includeHidden: z.boolean().default(false),
    }),
    ({ documentId, nodeId, depth, limit, includeHidden }) => {
      const doc = source.get(documentId);
      const root = nodeId ?? doc.pageIds[0]!;
      node(doc, root);
      return documentTree(doc, root, { depth, limit, includeHidden });
    },
  );

  tool(
    "get_node",
    "Node properties",
    "All stored properties of one node (defaults omitted), plus parent, page and child count.",
    z.object({ documentId: docId, nodeId: z.string() }),
    ({ documentId, nodeId }) => {
      const doc = source.get(documentId);
      const n = node(doc, nodeId);
      return { node: compactNode(n), pageId: pageOf(doc, nodeId), childCount: n.children.length };
    },
  );

  tool(
    "get_node_css",
    "Developer inspect",
    "Implementation facts for one node: box, spacing to parent, auto layout, sizing, fills, strokes, effects, typography, tokens, designer annotation, and CSS that reproduces it.",
    z.object({ documentId: docId, nodeId: z.string() }),
    ({ documentId, nodeId }) => {
      const doc = source.get(documentId);
      node(doc, nodeId);
      return inspectNode(doc, nodeId);
    },
  );

  tool(
    "inspect_subtree",
    "Inspect subtree",
    "Developer inspect for a node and its descendants (bounded). Use to implement a whole component.",
    z.object({ documentId: docId, nodeId: z.string(), depth: z.number().int().min(0).max(6).default(3), limit: z.number().int().min(1).max(200).default(40) }),
    ({ documentId, nodeId, depth, limit }) => {
      const doc = source.get(documentId);
      node(doc, nodeId);
      const out: unknown[] = [];
      let omitted = 0;
      const walk = (id: string, d: number) => {
        if (out.length >= limit) {
          omitted++;
          return;
        }
        const ins = inspectNode(doc, id);
        out.push({ ...ins, children: doc.nodes[id]!.children });
        if (d < depth) for (const c of doc.nodes[id]!.children) if (doc.nodes[c]!.visible) walk(c, d + 1);
      };
      walk(nodeId, 0);
      return { nodes: out, omitted };
    },
  );

  tool(
    "measure_distance",
    "Measure distance",
    "Horizontal and vertical gap in px between two nodes' bounds (-1 means they overlap on that axis).",
    z.object({ documentId: docId, fromNodeId: z.string(), toNodeId: z.string() }),
    ({ documentId, fromNodeId, toNodeId }) => {
      const doc = source.get(documentId);
      node(doc, fromNodeId);
      node(doc, toNodeId);
      return measureBetween(doc, fromNodeId, toNodeId);
    },
  );

  tool(
    "search_nodes",
    "Search nodes",
    "Find nodes by name or text content (case-insensitive).",
    z.object({
      documentId: docId,
      query: z.string().min(1),
      type: z.enum(["frame", "group", "rectangle", "ellipse", "text", "vector", "image"]).optional(),
      limit: z.number().int().min(1).max(200).default(30),
    }),
    ({ documentId, query, type, limit }) => searchNodes(source.get(documentId), query, { type, limit }),
  );

  tool(
    "get_design_tokens",
    "Design tokens",
    "Design tokens as a flat list (path, type, value, resolved value), or as CSS variables or W3C DTCG JSON.",
    z.object({ documentId: docId, format: z.enum(["list", "css", "dtcg"]).default("list") }),
    ({ documentId, format }) => {
      const doc = source.get(documentId);
      if (format === "css") return { content: [{ type: "text" as const, text: exportCssVariables(doc.tokens) }] };
      if (format === "dtcg") return { content: [{ type: "text" as const, text: exportDtcgJson(doc.tokens) }] };
      return flattenTokens(doc.tokens);
    },
  );

  tool(
    "export_svg",
    "Export SVG",
    "SVG markup for a node and its children. Use for icons and vector assets.",
    z.object({ documentId: docId, nodeId: z.string() }),
    ({ documentId, nodeId }) => {
      const doc = source.get(documentId);
      node(doc, nodeId);
      const svg = exportSvg(doc, nodeId);
      if (svg.length > MAX_TEXT) return fail(`SVG is ${svg.length} characters; export a smaller node or use the CLI: viewport export svg.`);
      return { content: [{ type: "text" as const, text: svg }] };
    },
  );

  tool(
    "get_screenshot",
    "Screenshot",
    "PNG image of a node (usually a screen), rendered from the document. Set device to see its phone or tablet layout, or dark for dark mode.",
    z.object({ documentId: docId, nodeId: z.string(), maxSize: z.number().int().min(64).max(2048).default(1024), scale: z.number().min(0.1).max(4).default(1), device: z.enum(["desktop", "tablet", "phone"]).default("desktop"), dark: z.boolean().default(false) }),
    async ({ documentId, nodeId, maxSize, scale, device, dark }) => {
      let doc = source.get(documentId);
      node(doc, nodeId);
      if (device !== "desktop") doc = adapted(doc, nodeId, BREAKPOINTS[device].width);
      if (dark) doc = darkened(doc);
      const n = node(doc, nodeId);
      if (n.type === "page") return fail("Pick a frame or layer, not a page.");
      const { png, width, height } = await renderNodePng(doc, nodeId, { maxSize, scale });
      return {
        content: [
          { type: "image" as const, data: Buffer.from(png).toString("base64"), mimeType: "image/png" },
          { type: "text" as const, text: `${n.name}: ${width}x${height}px` },
        ],
      };
    },
  );

  tool(
    "generate_design_md",
    "Generate DESIGN.md",
    "A DESIGN.md design-system file built from the document's tokens, text styles, colours, radii, spacing and shadows. Each value is labelled as a design token, measured, or interpreted.",
    z.object({ documentId: docId }),
    ({ documentId }) => {
      const r = generateDesignMd(source.get(documentId));
      const notes = r.warnings.length ? `\n<!-- Warnings: ${r.warnings.join(" ")} -->\n` : "";
      return { content: [{ type: "text" as const, text: r.markdown + notes }] };
    },
  );

  // Resources: stable URIs agents can attach as context.
  server.registerResource(
    "document-summary",
    new ResourceTemplate("viewport://doc/{documentId}/summary", { list: undefined }),
    { title: "Document summary", mimeType: "application/json" },
    async (uri, { documentId }) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(summarizeDocument(source.get(String(documentId))), null, 1) }] }),
  );
  server.registerResource(
    "document-tokens-css",
    new ResourceTemplate("viewport://doc/{documentId}/tokens.css", { list: undefined }),
    { title: "Design tokens as CSS variables", mimeType: "text/css" },
    async (uri, { documentId }) => ({ contents: [{ uri: uri.href, mimeType: "text/css", text: exportCssVariables(source.get(String(documentId)).tokens) }] }),
  );
  server.registerResource(
    "document-design-md",
    new ResourceTemplate("viewport://doc/{documentId}/design.md", { list: undefined }),
    { title: "DESIGN.md", mimeType: "text/markdown" },
    async (uri, { documentId }) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: generateDesignMd(source.get(String(documentId))).markdown }] }),
  );

  // Prompts: reusable workflows.
  server.registerPrompt(
    "implement-frame",
    {
      title: "Implement a frame in code",
      description: "Inspect a frame and implement it as a component.",
      argsSchema: z.object({ nodeId: z.string(), framework: z.string().default("React with TypeScript and CSS modules") }),
    },
    ({ nodeId, framework }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Implement the Viewport node ${nodeId} using ${framework}.
1. Call get_screenshot for ${nodeId} to see it.
2. Call inspect_subtree for ${nodeId} to get exact sizes, auto layout, typography and CSS.
3. Call get_design_tokens with format "css" and use those variables instead of raw values.
4. Map auto layout frames to flexbox, keep the hierarchy, and use semantic HTML.
5. Note any designer annotations as comments.`,
          },
        },
      ],
    }),
  );
  server.registerPrompt(
    "design-system-rules",
    { title: "Write design system rules", description: "Generate DESIGN.md and turn it into rules for this codebase." },
    () => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: "Call generate_design_md, then save it as DESIGN.md in this repository. Treat values labelled 'interpreted' as suggestions to confirm with me. Point out any WCAG contrast warnings.",
          },
        },
      ],
    }),
  );

  return server;
}

export function runMcp(source: DocumentSource, writeDir?: string) {
  // serveStdio speaks both the 2025 and 2026 protocol eras.
  serveStdio(() => buildServer(source, writeDir), { onerror: (e) => process.stderr.write(`viewport mcp: ${e.message}\n`) });
}

/** The largest request read. A whole screen of layers is far smaller. */
const MAX_BODY = 4 * 1024 * 1024;

/**
 * The same server over HTTP, for assistants that run in the cloud and can only reach a web address.
 * It listens on this computer only, so the person chooses whether to put it online. The address
 * holds a secret made at each start: whoever has it can do whatever this server can do.
 */
export async function runMcpHttp(source: DocumentSource, writeDir: string | undefined, port: number): Promise<{ url: string; server: Server }> {
  const path = `/mcp/${randomBytes(24).toString("hex")}`;
  const handler = createMcpHandler(() => buildServer(source, writeDir), { onerror: (e) => process.stderr.write(`viewport mcp: ${e.message}\n`) });
  const server = createServer(async (req, res) => {
    try {
      if (req.url?.split("?")[0] !== path) return void res.writeHead(404).end();
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > MAX_BODY) return void res.writeHead(413).end();
        chunks.push(chunk as Buffer);
      }
      const gone = new AbortController();
      res.on("close", () => gone.abort());
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) if (value !== undefined && !name.startsWith(":")) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      const reply = await handler.fetch(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: size ? Buffer.concat(chunks) : undefined, signal: gone.signal }));
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      if (reply.body) for await (const part of reply.body) res.write(part);
      res.end();
    } catch (e) {
      process.stderr.write(`viewport mcp: ${(e as Error).message}\n`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((done, failed) => server.once("error", failed).listen(port, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}${path}`, server };
}
