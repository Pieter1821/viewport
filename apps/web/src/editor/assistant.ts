import { parseRecipe, type NodeId, type Op, type ViewportDocument } from "@viewport/engine";
import type { Editor } from "./editor";
import type { RecipePlayer } from "./recipe";

/**
 * The browser's end of the link to an assistant on this computer. The assistant's server cannot do anything here by
 * itself: this page fetches what it asks, checks it against what the person allowed, and does it or refuses. It reaches
 * only the design that was open when access was given.
 */
export type Permission = "look" | "change";
export interface AssistantInfo {
  name: string;
  version: string;
  client: string | null;
  tools: { name: string; title: string; changes: boolean }[];
  resources: string[];
}
export interface AssistantState {
  /** "connected" is said only after the server itself has answered. */
  status: "off" | "asking" | "connecting" | "connected" | "lost";
  info: AssistantInfo | null;
  permission: Permission;
  message: string;
  log: { at: number; text: string; refused?: boolean }[];
  /** Something only the person can decide. */
  question: { text: string; answer: (yes: boolean) => void } | null;
}
export interface AssistantHost {
  editor: Editor;
  play: (recipe: Recipe, key?: string) => RecipePlayer;
  player: () => RecipePlayer | null;
}
type Recipe = ReturnType<typeof parseRecipe>;
interface Message {
  type: string;
  id?: number;
  [key: string]: unknown;
}

const OFF: AssistantState = { status: "off", info: null, permission: "change", message: "", log: [], question: null };
/** The address an assistant gives: a port on this computer, and a secret. */
const ADDRESS = /(?:^|[#&?]assistant=)(\d{2,5})\.([0-9a-f]{48})$/;

export class Assistant {
  state = OFF;
  private host: AssistantHost | null = null;
  private place: { port: string; token: string } | null = null;
  private stop: AbortController | null = null;
  private docId = "";
  private made = new Set<NodeId>();
  private heard = 0;
  private echoes = new Map<string, () => void>();
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.state;
  private set(change: Partial<AssistantState>) {
    this.state = { ...this.state, ...change };
    for (const fn of this.listeners) fn();
  }
  private note(text: string, refused = false) {
    this.set({ log: [{ at: Date.now(), text, ...(refused && { refused }) }, ...this.state.log].slice(0, 100) });
  }

  /** What is on the screen now. Another design was not agreed to, so the link ends there. */
  bind(host: AssistantHost) {
    this.host = host;
    if (this.stop && host.editor.doc.id !== this.docId) this.disconnect("Disconnected, because you opened another design. Connect again to share this one.");
  }

  /** An assistant gave this address. Nothing happens until the person allows it. */
  offer(address: string): boolean {
    const found = ADDRESS.exec(address.trim());
    if (!found) return false;
    this.disconnect("");
    this.place = { port: found[1]!, token: found[2]! };
    this.set({ status: "asking", message: "" });
    return true;
  }
  refuse() {
    this.place = null;
    this.set(OFF);
  }

  private send(path: string, body: object, signal?: AbortSignal) {
    const { port, token } = this.place!;
    return fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body), signal });
  }

  async connect(permission: Permission = this.state.permission) {
    if (!this.place || !this.host || this.stop) return;
    const stop = (this.stop = new AbortController());
    this.docId = this.host.editor.doc.id;
    this.made.clear();
    this.set({ status: "connecting", permission, message: "" });
    try {
      const reply = await this.send("/stream", { permission }, stop.signal).catch(() => {
        throw new Error("The assistant did not answer. Check that it is still running, and that your browser may reach programs on this computer.");
      });
      if (reply.status === 401) throw new Error("This address no longer works. Ask the assistant for a new one.");
      if (reply.status === 409) throw new Error("The assistant is already connected to another tab.");
      if (!reply.ok || !reply.body) throw new Error("The assistant refused the connection.");
      this.heard = Date.now();
      const watch = setInterval(() => Date.now() - this.heard > 20_000 && stop.abort(), 3000);
      stop.signal.addEventListener("abort", () => clearInterval(watch));
      let rest = "";
      const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        this.heard = Date.now();
        const lines = (rest + value).split("\n");
        rest = lines.pop()!;
        // One after another, in the order they were asked.
        for (const text of lines) if (text) await this.take(JSON.parse(text) as Message);
      }
      throw new Error("The assistant closed the connection.");
    } catch (e) {
      if (this.stop !== stop) return;
      this.stop = null;
      stop.abort();
      this.state.question?.answer(false);
      this.set({ status: "lost", question: null, message: stop.signal.aborted && (e as Error).name === "AbortError" ? "The assistant stopped answering." : (e as Error).message });
    }
  }

  /** End it from this side. The address still works, so it can be joined again. */
  disconnect(message = "Disconnected.") {
    const stop = this.stop;
    this.stop = null;
    stop?.abort();
    this.state.question?.answer(false);
    if (this.place) this.set({ status: "lost", question: null, message });
  }

  /** Take access back for good: the address stops working. */
  async revoke() {
    const place = this.place;
    const told = place ? await this.send("/revoke", {}).then((r) => r.ok || r.status === 401, () => false) : true;
    this.disconnect("");
    this.place = null;
    this.set({ ...OFF, log: this.state.log, message: told ? "Access was taken back. The old address no longer works." : "Disconnected. The assistant could not be reached, so close it if you want to be sure." });
  }

  /** A message there and back. Milliseconds, or an error. */
  async test(): Promise<number> {
    const nonce = crypto.randomUUID();
    const from = performance.now();
    let timer = 0;
    try {
      await new Promise<void>((done, failed) => {
        timer = window.setTimeout(() => failed(new Error("No answer within 5 seconds.")), 5000);
        this.echoes.set(nonce, done);
        this.send("/test", { nonce }).then((r) => r.ok || failed(new Error("The assistant is not connected.")), () => failed(new Error("The assistant could not be reached.")));
      });
      return Math.max(1, Math.round(performance.now() - from));
    } finally {
      clearTimeout(timer);
      this.echoes.delete(nonce);
    }
  }

  private async take(m: Message) {
    if (m.type === "hello") return this.set({ status: "connected", info: m.info as AssistantInfo, message: "" });
    if (m.type === "echo") return this.echoes.get(String(m.nonce))?.();
    if (m.id === undefined) return;
    // A question to the person must not hold up the heartbeat or a test.
    void (async () => {
      let reply: object;
      try {
        reply = { value: await this.act(m) };
      } catch (e) {
        this.note((e as Error).message, true);
        reply = { error: (e as Error).message };
      }
      await this.send("/reply", { id: m.id, ...reply }).catch(() => undefined);
    })();
  }

  private ask(text: string): Promise<boolean> {
    return new Promise((done) => {
      const timer = setTimeout(() => answer(false), 90_000);
      const answer = (yes: boolean) => {
        clearTimeout(timer);
        this.set({ question: null });
        done(yes);
      };
      this.set({ question: { text, answer } });
    });
  }

  private async act(m: Message): Promise<unknown> {
    const { editor, play, player } = this.host!;
    const { store } = editor;
    if (editor.doc.id !== this.docId) throw new Error("The person opened another design, which you may not see.");
    if (m.type === "document") return m.have === store.version ? { same: true, version: store.version } : { version: store.version, doc: editor.doc };
    if (this.state.permission !== "change") throw new Error("The person allowed you to look at this design, not to change it.");

    if (m.type === "apply") {
      if (m.version !== store.version) return { conflict: true };
      const ops = m.ops as Op[];
      const label = String(m.label).slice(0, 160);
      const before = editor.doc as ViewportDocument;
      const mine = new Set(ops.flatMap((o) => (o.op === "create" ? [o.node.id] : [])));
      // What the assistant made itself it may also remove, as long as nobody put anything of theirs inside.
      const own = (id: NodeId): boolean => mine.has(id) || (this.made.has(id) && (before.nodes[id]?.children ?? []).every(own));
      const gone = ops.filter((o) => o.op === "delete" && !own(o.id)).map((o) => before.nodes[(o as { id: NodeId }).id]?.name ?? "a layer");
      if (gone.length) {
        const what = gone.length === 1 ? `“${gone[0]}”` : `${gone.length} layers, among them “${gone[0]}”`;
        if (!(await this.ask(`The assistant wants to delete ${what}.`))) throw new Error(`The person did not allow you to delete ${what}.`);
        if (m.version !== store.version) return { conflict: true };
      }
      store.transact(label, ops);
      store.breakMerge();
      for (const id of mine) this.made.add(id);
      this.note(label);
      return { version: store.version };
    }
    if (m.type === "recipe") {
      const going = player()?.progress.state;
      if (going === "drawing" || going === "paused") throw new Error("A drawing is already under way. Use control_drawing to stop it first.");
      const recipe = parseRecipe(m.recipe);
      const started = play(recipe, typeof m.key === "string" ? m.key : undefined);
      this.made.add(started.frameId!);
      this.note(`Draw ${recipe.name}`);
      return { nodeId: started.frameId };
    }
    if (m.type === "drawing") {
      const p = player();
      if (!p) throw new Error("Nothing is being drawn.");
      if (m.action === "pause") p.pause();
      if (m.action === "resume") p.resume();
      if (m.action === "finish") p.finishNow();
      if (m.action === "stop") p.stop();
      if (m.action === "remove") {
        p.stop();
        if (p.frameId && editor.doc.nodes[p.frameId]) store.transact(`Remove ${p.recipe.name}`, [{ op: "delete", id: p.frameId }]);
      }
      if (m.action !== "status") this.note(`Drawing: ${String(m.action)}`);
      return { ...p.progress, nodeId: p.frameId };
    }
    throw new Error("This version of Viewport does not know how to do that.");
  }
}
