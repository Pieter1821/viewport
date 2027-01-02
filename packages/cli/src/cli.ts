import { existsSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { networkInterfaces } from "node:os";
import {
  buildReviewPage,
  buildSampleDocument,
  buildShowcase,
  publishFiles,
  createDocument,
  documentTree,
  exportCssVariables,
  exportDtcgJson,
  exportSvg,
  generateDesignMd,
  inspectNode,
  summarizeDocument,
  ValidationError,
  validateDocument,
  type TreeNode,
} from "@viewport/engine";
import { DocumentSource, readDocumentFile, saveDocumentFile, writeFileAtomic } from "./files";
import { initAgentProject } from "./agent";
import { LiveLink } from "./live";
import { runMcp, runMcpHttp } from "./mcp";
import { renderNodePng } from "./render";
import { createShareServer, reviewPath } from "./share";
import { VERSION } from "./version";

const HELP = `Viewport ${VERSION}: design files for people, developers and agents.

Usage:
  viewport new <file> [--sample] [--name <name>]   Create a document
  viewport info <file> [--json]                     Summary of pages, frames and tokens
  viewport tree <file> [--node <id>] [--depth <n>] [--json]
  viewport inspect <file> <nodeId> [--json]         Developer inspect and CSS for a node
  viewport validate <file>                          Check a file for structural problems
  viewport export svg <file> <nodeId> [-o <out>]
  viewport export png <file> <nodeId> [-o <out>] [--scale <n>]
  viewport publish <file> -o <site.html>            The design as web pages (--showcase: 3D scroll piece)
  viewport review <file> -o <page.html>             Client review page as one file
  viewport share <file> [--port <n>] [--lan]        Client review link, saves feedback
  viewport tokens export <file> [--format css|dtcg] [-o <out>]
  viewport design-md generate <file> [-o <out>]
  viewport mcp                                      MCP server for the editor in your browser
      --doc, --dir   Work with these files instead (read-only)
      --write        Let it change the files in --dir
      --http         Serve it at a secret local address instead (--port, default 7717)
      --editor       The address of your own copy of the editor

Options:
  --json        Machine-readable output
  -o, --out     Write to a file instead of stdout
  -v, --version Print the version
`;

export class CliError extends Error {
  readonly code: number;
  constructor(message: string, code = 1) {
    super(message);
    this.code = code;
  }
}

interface Io {
  out: (s: string) => void;
  err: (s: string) => void;
}

function treeLines(t: TreeNode, indent = ""): string[] {
  const size = t.type === "page" ? "" : ` ${t.width}x${t.height} at ${t.x},${t.y}`;
  const extra = t.text ? ` "${t.text}"` : t.layout ? ` [${t.layout}]` : "";
  const lines = [`${indent}${t.type} ${t.name} (${t.id})${size}${extra}${t.hidden ? " hidden" : ""}`];
  for (const c of t.children ?? []) lines.push(...treeLines(c, indent + "  "));
  if (t.omittedChildren) lines.push(`${indent}  ... ${t.omittedChildren} more (use --node ${t.id})`);
  return lines;
}

function emit(io: Io, text: string, out?: string) {
  if (out) {
    writeFileAtomic(out, text);
    io.err(`Wrote ${out}`);
  } else io.out(text.endsWith("\n") ? text : text + "\n");
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined || v === "") throw new CliError(`Missing ${what}. Run viewport --help.`, 2);
  return v;
}

export async function runCli(argv: string[], io: Io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s + "\n") }): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      out: { type: "string", short: "o" },
      node: { type: "string" },
      depth: { type: "string" },
      format: { type: "string" },
      scale: { type: "string" },
      sample: { type: "boolean" },
      name: { type: "string" },
      doc: { type: "string", multiple: true },
      port: { type: "string" },
      lan: { type: "boolean" },
      dir: { type: "string" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
      write: { type: "boolean" },
      http: { type: "boolean" },
      editor: { type: "string" },
      showcase: { type: "boolean" },
    },
  });
  const [cmd, ...rest] = positionals;
  if (values.version) {
    io.out(`${VERSION}\n`);
    return 0;
  }
  if (values.help || !cmd) {
    io.out(HELP);
    return 0;
  }

  try {
    switch (cmd) {
      case "new": {
        const file = need(rest[0], "file");
        if (existsSync(file)) throw new CliError(`${file} already exists; not overwriting it.`);
        const doc = values.sample ? buildSampleDocument() : createDocument(values.name ?? "Untitled");
        if (values.name) doc.name = values.name;
        saveDocumentFile(file, doc);
        io.err(`Created ${file} (${doc.id})`);
        return 0;
      }
      case "info": {
        const s = summarizeDocument(readDocumentFile(need(rest[0], "file")));
        if (values.json) return emit(io, JSON.stringify(s, null, 2)), 0;
        const lines = [`${s.name} (${s.id})`, `${s.nodeCount} nodes, ${s.tokenCount} tokens, ${s.assetCount} assets, updated ${s.updatedAt}`];
        for (const p of s.pages) {
          lines.push(`Page ${p.name} (${p.id}): ${p.nodeCount} nodes`);
          for (const t of p.topLevel) lines.push(`  ${t.type} ${t.name} (${t.id}) ${t.width}x${t.height}`);
          if (p.topLevelTruncated) lines.push(`  ... ${p.topLevelTruncated} more`);
        }
        emit(io, lines.join("\n"));
        return 0;
      }
      case "tree": {
        const doc = readDocumentFile(need(rest[0], "file"));
        const root = values.node ?? doc.pageIds[0]!;
        if (!doc.nodes[root]) throw new CliError(`Node ${root} not found.`);
        const t = documentTree(doc, root, { depth: values.depth ? parseInt(values.depth, 10) : 3 });
        emit(io, values.json ? JSON.stringify(t, null, 2) : treeLines(t.tree).join("\n"));
        return 0;
      }
      case "inspect": {
        const doc = readDocumentFile(need(rest[0], "file"));
        const id = need(rest[1], "nodeId");
        if (!doc.nodes[id]) throw new CliError(`Node ${id} not found.`);
        const r = inspectNode(doc, id);
        if (values.json) return emit(io, JSON.stringify(r, null, 2)), 0;
        const lines = [
          `${r.type} ${r.path.join(" / ")}`,
          `Box: ${r.box.width} x ${r.box.height} at ${r.box.x}, ${r.box.y}${r.box.rotation ? ` rotated ${r.box.rotation}deg` : ""}`,
          ...(r.spacing.toParent ? [`To parent: top ${r.spacing.toParent.top}, right ${r.spacing.toParent.right}, bottom ${r.spacing.toParent.bottom}, left ${r.spacing.toParent.left}`] : []),
          ...(r.layout ? [`Auto layout: ${r.layout.direction}, gap ${r.layout.gap}, padding ${r.layout.padding.top} ${r.layout.padding.right} ${r.layout.padding.bottom} ${r.layout.padding.left}`] : []),
          ...(r.fills.length ? [`Fills: ${r.fills.join(", ")}`] : []),
          ...(r.typography ? [`Text: ${r.typography.fontFamily} ${r.typography.fontSize}/${r.typography.lineHeight} weight ${r.typography.fontWeight}`] : []),
          ...(r.tokens.length ? [`Tokens: ${r.tokens.join(", ")}`] : []),
          ...(r.annotation ? [`Note: ${r.annotation}`] : []),
          "",
          r.css,
        ];
        emit(io, lines.join("\n"));
        return 0;
      }
      case "validate": {
        const file = need(rest[0], "file");
        try {
          const doc = readDocumentFile(file);
          const issues = validateDocument(doc);
          io.out(issues.length ? issues.map((i) => `${i.path}: ${i.message}`).join("\n") + "\n" : `OK: ${Object.keys(doc.nodes).length} nodes\n`);
          return issues.length ? 1 : 0;
        } catch (e) {
          if (e instanceof ValidationError) {
            io.out(e.issues.map((i) => `${i.path}: ${i.message}`).join("\n") + "\n");
            return 1;
          }
          throw e;
        }
      }
      case "export": {
        const kind = need(rest[0], "export type (svg or png)");
        const doc = readDocumentFile(need(rest[1], "file"));
        const id = need(rest[2], "nodeId");
        if (!doc.nodes[id]) throw new CliError(`Node ${id} not found.`);
        if (kind === "svg") return emit(io, exportSvg(doc, id), values.out), 0;
        if (kind === "png") {
          const out = need(values.out, "-o <file.png>");
          const { png, width, height } = await renderNodePng(doc, id, { scale: values.scale ? parseFloat(values.scale) : 1 });
          writeFileSync(out, png);
          io.err(`Wrote ${out} (${width}x${height})`);
          return 0;
        }
        throw new CliError(`Unknown export type ${kind}. Use svg or png.`, 2);
      }
      case "publish":
      case "review": {
        const doc = readDocumentFile(need(rest[0], "file"));
        const out = need(values.out, "-o <file.html>");
        if (cmd === "review" || values.showcase) emit(io, values.showcase ? buildShowcase(doc) : buildReviewPage(doc), out);
        // A website with several pages puts the others beside the first.
        else publishFiles(doc, { index: basename(out) }).forEach((f, i) => emit(io, f.html, i ? join(dirname(out), f.name) : out));
        return 0;
      }
      case "share": {
        const file = need(rest[0], "file");
        readDocumentFile(file); // fail now if the document cannot be read
        const port = values.port ? Number(values.port) : 4173;
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new CliError("--port must be a number from 0 to 65535", 2);
        const { server, path } = createShareServer(file);
        const host = values.lan ? "0.0.0.0" : "127.0.0.1";
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(port, host, resolve);
        });
        const address = server.address();
        const actual = typeof address === "object" && address ? address.port : port;
        const lan = values.lan ? Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i!.address) : [];
        for (const h of ["localhost", ...lan]) io.out(`http://${h}:${actual}${path}\n`);
        io.err(`Feedback is saved to ${reviewPath(file)}. Press Ctrl+C to stop.`);
        if (values.lan) io.err("Anyone on your network who has the link can open it. The connection is not encrypted.");
        return -1; // keep running
      }
      case "tokens": {
        if (rest[0] !== "export") throw new CliError("Usage: viewport tokens export <file> [--format css|dtcg]", 2);
        const doc = readDocumentFile(need(rest[1], "file"));
        const format = values.format ?? "css";
        if (format !== "css" && format !== "dtcg") throw new CliError("--format must be css or dtcg", 2);
        emit(io, format === "css" ? exportCssVariables(doc.tokens) : exportDtcgJson(doc.tokens), values.out);
        return 0;
      }
      case "design-md": {
        if (rest[0] !== "generate") throw new CliError("Usage: viewport design-md generate <file> [-o DESIGN.md]", 2);
        const r = generateDesignMd(readDocumentFile(need(rest[1], "file")));
        for (const w of r.warnings) io.err(`Warning: ${w}`);
        emit(io, r.markdown, values.out);
        return 0;
      }
      case "agent": {
        if (rest[0] !== "init") throw new CliError("Usage: viewport agent init [folder]", 2);
        const r = initAgentProject(rest[1] ?? ".", process.argv[1]!);
        for (const f of r.written) io.out(`wrote ${f}\n`);
        for (const f of r.kept) io.err(`kept your existing ${f}; add the Viewport part by hand`);
        return 0;
      }
      case "mcp": {
        if (values.write && !values.dir) throw new CliError("--write needs --dir <folder>: agents only change files in that folder.", 2);
        const source = new DocumentSource({ files: values.doc, dir: values.dir });
        const writeDir = values.write ? values.dir : undefined;
        // Given files to read, it only reads. Otherwise it may also work with the editor, once the person allows it there.
        if (writeDir || (!values.doc?.length && !values.dir)) {
          if (values.editor && !/^https?:\/\/[^/]+/.test(values.editor)) throw new CliError("--editor must be an address, such as http://localhost:5199", 2);
          source.live = new LiveLink(values.editor);
        }
        if (values.http) {
          const port = values.port === undefined ? 7717 : Number(values.port);
          if (!Number.isInteger(port) || port < 0 || port > 65535) throw new CliError("--port must be a number from 0 to 65535.", 2);
          const { url } = await runMcpHttp(source, writeDir, port);
          io.out(`${url}\n`);
          io.err(`Anyone with this address can ${writeDir ? "read and change" : "read"} the designs while this runs. Keep it private.`);
        } else runMcp(source, writeDir);
        return -1; // keep running
      }
      default:
        throw new CliError(`Unknown command ${cmd}. Run viewport --help.`, 2);
    }
  } catch (e) {
    if (e instanceof CliError) {
      io.err(e.message);
      return e.code;
    }
    if (e instanceof ValidationError) {
      io.err(`Invalid document:\n${e.issues.map((i) => `  ${i.path}: ${i.message}`).join("\n")}`);
      return 1;
    }
    io.err((e as Error).message);
    return 1;
  }
}
