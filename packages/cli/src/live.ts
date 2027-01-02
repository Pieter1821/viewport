import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ViewportDocument } from "@viewport/engine";

/**
 * The link to a design that is open in somebody's browser.
 *
 * It listens on this computer only, and only once it is asked for. The browser comes to it, never the other way round:
 * the person opens an address that holds a secret, sees what is asked, and allows it. Every request must carry that
 * secret, come from the editor's own address, and be meant for this computer. What the person allowed is enforced in
 * the browser, on the one design that was open when they allowed it.
 */

export const EDITOR = "https://viewport-design.vercel.app";
const MAX_BODY = 64 * 1024 * 1024;

export interface LiveInfo {
  name: string;
  version: string;
  client: string | null;
  tools: { name: string; title: string; changes: boolean }[];
  resources: string[];
}
interface Waiting {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class LiveLink {
  /** What to tell the person about this server. Filled in when the tools are known. */
  info: LiveInfo = { name: "viewport", version: "", client: null, tools: [], resources: [] };
  permission: "look" | "change" | null = null;
  private server: Server | null = null;
  private token = randomBytes(24).toString("hex");
  private stream: ServerResponse | null = null;
  private waiting = new Map<number, Waiting>();
  private count = 0;
  private arrivals = new Set<() => void>();
  private held: { version: number; doc: ViewportDocument } | null = null;
  private readonly editor: URL;

  constructor(editor = EDITOR) {
    this.editor = new URL(editor);
  }

  get connected() {
    return this.stream !== null;
  }

  /** The address for the person to open. */
  async address(): Promise<string> {
    if (!this.server) {
      const server = createServer((req, res) => void this.answer(req, res).catch(() => void (res.headersSent ? res.end() : res.writeHead(400).end())));
      await new Promise<void>((done, failed) => server.once("error", failed).listen(0, "127.0.0.1", done));
      // It must not keep a finished assistant running.
      server.unref();
      this.server = server;
    }
    return `${this.editor.origin}/app/#assistant=${(this.server.address() as { port: number }).port}.${this.token}`;
  }

  /** Opens the editor in the person's own browser. False when there is none to open. */
  async show(): Promise<boolean> {
    const url = await this.address();
    const [command, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
    return new Promise((done) => {
      const child = spawn(command as string, args as string[], { stdio: "ignore", detached: true });
      child.once("error", () => done(false));
      child.once("spawn", () => (child.unref(), done(true)));
    });
  }

  /** True as soon as the person has allowed it, false when they have not within the time. */
  arrived(ms: number): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    return new Promise((done) => {
      const yes = () => (clearTimeout(timer), this.arrivals.delete(yes), done(true));
      const timer = setTimeout(() => (this.arrivals.delete(yes), done(false)), ms);
      this.arrivals.add(yes);
    });
  }

  /** Ask the editor something, and wait for its answer. */
  request<T>(type: string, body: object = {}, ms = 30_000): Promise<T> {
    if (!this.stream) return Promise.reject(new Error("No editor is connected. Use open_editor first."));
    const id = ++this.count;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => (this.waiting.delete(id), reject(new Error("The editor did not answer in time. Is its tab still open?"))), ms);
      this.waiting.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.send({ type, id, ...body });
    });
  }

  /** The design as it is on the screen now. It is fetched again only when it has changed. */
  async document(): Promise<{ version: number; doc: ViewportDocument }> {
    const r = await this.request<{ same?: true; version: number; doc?: ViewportDocument }>("document", { have: this.held?.version ?? -1 });
    if (!r.same) this.held = { version: r.version, doc: r.doc! };
    return this.held!;
  }
  /** The copy held here was changed, or may be out of date. */
  forget() {
    this.held = null;
  }
  get current(): ViewportDocument | null {
    return this.connected ? (this.held?.doc ?? null) : null;
  }

  close() {
    this.drop("The link was closed.");
    this.server?.close();
    this.server = null;
  }

  private send(value: object) {
    this.stream?.write(`${JSON.stringify(value)}\n`);
  }
  private drop(why: string) {
    const stream = this.stream;
    this.stream = null;
    this.permission = null;
    this.held = null;
    stream?.end();
    for (const w of this.waiting.values()) {
      clearTimeout(w.timer);
      w.reject(new Error(why));
    }
    this.waiting.clear();
  }

  private allowed(req: IncomingMessage): boolean {
    const port = (this.server!.address() as { port: number }).port;
    // Another website cannot reach this by pointing its own name at this computer.
    return [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? "") && req.headers.origin === this.editor.origin;
  }
  private known(req: IncomingMessage): boolean {
    const given = Buffer.from(req.headers.authorization ?? "");
    const right = Buffer.from(`Bearer ${this.token}`);
    return given.length === right.length && timingSafeEqual(given, right);
  }

  private async answer(req: IncomingMessage, res: ServerResponse) {
    if (!this.allowed(req)) return void res.writeHead(403).end();
    res.setHeader("access-control-allow-origin", this.editor.origin);
    res.setHeader("vary", "origin");
    res.setHeader("cache-control", "no-store");
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "access-control-allow-methods": "POST", "access-control-allow-headers": "authorization, content-type", "access-control-allow-private-network": "true" });
      return void res.end();
    }
    if (!this.known(req)) return void res.writeHead(401).end();
    if (req.method !== "POST") return void res.writeHead(405).end();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > MAX_BODY) return void res.writeHead(413).end();
      chunks.push(chunk as Buffer);
    }
    const body = size ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};

    switch (req.url) {
      case "/stream": {
        // One editor at a time, so that a second page cannot quietly take its place.
        if (this.stream) return void res.writeHead(409).end();
        res.writeHead(200, { "content-type": "application/x-ndjson" });
        this.stream = res;
        this.permission = body.permission === "change" ? "change" : "look";
        this.send({ type: "hello", info: this.info });
        const beat = setInterval(() => this.send({ type: "beat" }), 5000);
        beat.unref();
        res.on("close", () => {
          clearInterval(beat);
          if (this.stream === res) this.drop("The editor was closed or disconnected.");
        });
        for (const fn of [...this.arrivals]) fn();
        return;
      }
      case "/reply": {
        const w = this.waiting.get(body.id);
        if (w) {
          this.waiting.delete(body.id);
          clearTimeout(w.timer);
          if (body.error) w.reject(new Error(String(body.error).slice(0, 500)));
          else w.resolve(body.value);
        }
        return void res.writeHead(204).end();
      }
      case "/test":
        if (!this.stream) return void res.writeHead(409).end();
        this.send({ type: "echo", nonce: body.nonce });
        return void res.writeHead(204).end();
      case "/revoke":
        // The old address is worth nothing from now on.
        this.token = randomBytes(24).toString("hex");
        res.writeHead(204).end();
        return this.drop("The person took back access. Ask them before opening the editor again.");
      default:
        return void res.writeHead(404).end();
    }
  }
}
