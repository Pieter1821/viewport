import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Assistant, Permission } from "../editor/assistant";

const WINDOWS = /win/i.test(navigator.platform);
const PACKAGE = `${location.origin}/install/viewport.tgz`;
/** On Windows npx is a script, which most programs can start only through cmd. */
const PROGRAM = ["npx", "-y", PACKAGE, "mcp", ...(location.hostname === "viewport-design.vercel.app" ? [] : ["--editor", location.origin])];
const RUN = WINDOWS ? { command: "cmd", args: ["/c", ...PROGRAM] } : { command: PROGRAM[0]!, args: PROGRAM.slice(1) };
const json = (key: string, extra: object = {}) => JSON.stringify({ [key]: { viewport: { ...extra, command: RUN.command, args: 0 } } }, null, 2).replace('"args": 0', `"args": ${JSON.stringify(RUN.args).replaceAll(",", ", ")}`);
// The first start fetches Viewport, which can take longer than Codex waits by default.
const TOML = `[mcp_servers.viewport]\ncommand = ${JSON.stringify(RUN.command)}\nargs = ${JSON.stringify(RUN.args)}\nstartup_timeout_sec = 60\n`;
const HOME = WINDOWS ? "%USERPROFILE%\\" : "~/";

/** What to paste, and where. `link` adds it with one press, where the program knows how. */
const PROGRAMS: { name: string; where: React.ReactNode; text: string; link?: { label: string; href: string; then?: string } }[] = [
  { name: "Claude", where: <>In Claude, open <strong>Settings</strong>, <strong>Developer</strong>, <strong>Edit Config</strong>. Paste this into the file, save it, and restart Claude.</>, text: json("mcpServers"), link: { label: "Download for Claude", href: "/install/viewport.mcpb", then: "Or skip the settings and Node.js: open this file and press Install." } },
  { name: "Claude Code", where: <>Paste this into a file named <code>.mcp.json</code> in your project folder.</>, text: json("mcpServers") },
  { name: "Codex", where: <>Add this to the end of <code>{HOME}.codex{WINDOWS ? "\\" : "/"}config.toml</code>.</>, text: TOML },
  { name: "VS Code", where: <>Paste this into <code>.vscode/mcp.json</code> in your project folder.</>, text: json("servers", { type: "stdio" }), link: { label: "Add to VS Code", href: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "viewport", ...RUN }))}`, then: "Or add it with one press." } },
  { name: "Cursor", where: <>Paste this into <code>.cursor/mcp.json</code> in your project folder.</>, text: json("mcpServers"), link: { label: "Add to Cursor", href: `cursor://anysphere.cursor-deeplink/mcp/install?name=viewport&config=${encodeURIComponent(btoa(JSON.stringify(RUN)))}`, then: "Or add it with one press." } },
];

function Copy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState("");
  return (
    <div className="copy">
      <pre tabIndex={0}>{text}</pre>
      <button className="text-btn" onClick={() => void navigator.clipboard.writeText(text).then(() => setSaid("Copied"), () => setSaid("Select it and copy"))} aria-label={label}>{said || "Copy"}</button>
    </div>
  );
}

function Install() {
  const [name, setName] = useState("Claude");
  const p = PROGRAMS.find((q) => q.name === name)!;
  return (
    <>
      <div className="programs" role="group" aria-label="Your assistant">
        {PROGRAMS.map((q) => <button key={q.name} aria-pressed={q === p} onClick={() => setName(q.name)}>{q.name}</button>)}
      </div>
      <p>{p.where}</p>
      <Copy key={name} label={`Copy the settings for ${name}`} text={p.text} />
      <p className="hint">If the file has other servers in it, add only the part called viewport. Your computer needs <a href="https://nodejs.org" target="_blank" rel="noreferrer">Node.js</a> 22 or newer.</p>
      {p.link && <p>{p.link.then} <a className="text-btn" href={p.link.href} download={p.link.href.startsWith("/") || undefined}>{p.link.label}</a></p>}
    </>
  );
}

/** Connecting an assistant on this computer, and everything about the one that is connected. */
export function AssistantDialog({ assistant, design, onClose }: { assistant: Assistant; design: string; onClose: () => void }) {
  const s = useSyncExternalStore(assistant.subscribe, assistant.snapshot);
  const dialog = useRef<HTMLDialogElement>(null);
  const [permission, setPermission] = useState<Permission>("change");
  const [address, setAddress] = useState("");
  const [said, setSaid] = useState("");
  useEffect(() => void (dialog.current!.open || dialog.current!.showModal()), []);
  const test = () => assistant.test().then((ms) => setSaid(`It works. An answer came back in ${ms} ms.`), (e: Error) => setSaid(e.message));

  return (
    <dialog ref={dialog} className="modal" aria-label="Assistant" onClose={onClose} onClick={onClose}>
      <div className="modal-card share assistant" onClick={(e) => e.stopPropagation()}>
        <button className="text-btn" onClick={onClose}>Close</button>
        {s.status === "asking" ? (
          <>
            <h2>Let an assistant in?</h2>
            <p>A program on this computer wants to work on “{design}”. It can reach this design only. Allow it if you just asked your assistant to open Viewport.</p>
            <fieldset>
              <legend>It may</legend>
              <label><input type="radio" name="permission" checked={permission === "change"} onChange={() => setPermission("change")} /> Look, draw and change. It asks before it deletes your work.</label>
              <label><input type="radio" name="permission" checked={permission === "look"} onChange={() => setPermission("look")} /> Look only</label>
            </fieldset>
            <p className="hint">What it sees goes to the company that runs the assistant.</p>
            <div className="share-actions">
              <button className="primary-btn" autoFocus onClick={() => void assistant.connect(permission)}>Allow</button>
              <button className="text-btn" onClick={() => (assistant.refuse(), onClose())}>Refuse</button>
            </div>
          </>
        ) : s.status === "connected" && s.info ? (
          <>
            <h2>{s.info.client ?? "Your assistant"} is connected</h2>
            <p>It may {s.permission === "change" ? "look at, draw in and change" : "look at, but not change,"} “{design}”. Try: <em>Draw the Mona Lisa in Viewport.</em></p>
            <div className="share-actions">
              <button className="text-btn" onClick={() => void test()}>Test the connection</button>
              <button className="text-btn" onClick={() => assistant.disconnect()}>Disconnect</button>
              <button className="text-btn" onClick={() => void assistant.revoke()}>Take access back</button>
            </div>
            <p role="status">{said}</p>
            <details open={s.log.length > 0}>
              <summary>What it did ({s.log.length})</summary>
              {s.log.length ? <ol className="log">{s.log.map((l) => <li key={`${l.at}${l.text}`} className={l.refused ? "refused" : ""}><time>{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time> {l.refused && "Refused: "}{l.text}</li>)}</ol> : <p>Nothing yet.</p>}
            </details>
            <details>
              <summary>What it can use ({s.info.tools.length} tools, {s.info.resources.length} resources)</summary>
              <ul className="tool-list">{s.info.tools.map((t) => <li key={t.name}>{t.title}{t.changes && <span> changes the design</span>}</li>)}</ul>
              <p>To read: {s.info.resources.join(", ")}</p>
            </details>
            <p className="hint">Server: {s.info.name} {s.info.version}</p>
          </>
        ) : (
          <>
            <h2>Connect an assistant</h2>
            {(s.message || s.status === "connecting") && <p role="status" className="assistant-said">{s.status === "connecting" ? "Connecting." : s.message}</p>}
            {s.status === "lost" && <div className="share-actions"><button className="primary-btn" onClick={() => void assistant.connect()}>Connect again</button></div>}
            <p>Let an AI assistant on your computer draw and design here while you watch.</p>
            <h3>1. Paste the settings</h3>
            <Install />
            <h3>2. Ask for something</h3>
            <p><em>Draw the Mona Lisa in Viewport.</em></p>
            <h3>3. Press Allow</h3>
            <p>Your assistant opens Viewport, and you decide what it may do.</p>
            <details>
              <summary>It gave me an address instead</summary>
              <form onSubmit={(e) => (e.preventDefault(), setSaid(assistant.offer(address) ? "" : "That is not an address from your assistant."), setAddress(""))}>
                <input type="password" autoComplete="off" aria-label="The address from your assistant" placeholder="Paste the address" value={address} onChange={(e) => setAddress(e.target.value)} />
                <div className="share-actions"><button className="text-btn">Continue</button></div>
              </form>
              <p role="status">{said}</p>
            </details>
          </>
        )}
      </div>
    </dialog>
  );
}

/** Small and always in sight while an assistant has access. */
export function AssistantChip({ assistant, onOpen }: { assistant: Assistant; onOpen: () => void }) {
  const s = useSyncExternalStore(assistant.subscribe, assistant.snapshot);
  if (s.status !== "connected" && s.status !== "lost") return null;
  return <button className={`text-btn assistant-chip ${s.status}`} onClick={onOpen}>{s.status === "connected" ? `${s.info?.client ?? "Assistant"} connected` : "Assistant disconnected"}</button>;
}
export function AssistantQuestion({ assistant }: { assistant: Assistant }) {
  const { question } = useSyncExternalStore(assistant.subscribe, assistant.snapshot);
  if (!question) return null;
  return (
    <div className="toast" role="alertdialog" aria-label="The assistant asks">
      {question.text}
      <button className="text-btn" onClick={() => question.answer(true)}>Delete</button>
      <button className="text-btn" autoFocus onClick={() => question.answer(false)}>Keep</button>
    </div>
  );
}
