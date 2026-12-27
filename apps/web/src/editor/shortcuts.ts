/** Keyboard shortcuts: what can be bound, the defaults, and the user's own choices. */

export const ACTIONS = [
  { id: "undo", label: "Undo", keys: ["Mod+Z"] },
  { id: "redo", label: "Redo", keys: ["Mod+Shift+Z", "Mod+Y"] },
  { id: "open", label: "Open", keys: ["Mod+O"] },
  { id: "save", label: "Save", keys: ["Mod+S"] },
  { id: "saveAs", label: "Save as", keys: ["Mod+Shift+S"] },
  { id: "duplicate", label: "Duplicate", keys: ["Mod+D"] },
  { id: "group", label: "Group", keys: ["Mod+G"] },
  { id: "ungroup", label: "Ungroup", keys: ["Mod+Shift+G"] },
  { id: "selectAll", label: "Select all", keys: ["Mod+A"] },
  { id: "autoLayout", label: "Arrange (auto layout)", keys: ["Shift+A"] },
  { id: "devMode", label: "Switch Design and Dev", keys: ["Shift+D"] },
  { id: "forward", label: "Bring forward", keys: ["]"] },
  { id: "backward", label: "Send backward", keys: ["["] },
  { id: "front", label: "Bring to front", keys: ["Alt+]"] },
  { id: "back", label: "Send to back", keys: ["Alt+["] },
  { id: "zoomIn", label: "Zoom in", keys: ["Mod+=", "Mod++"] },
  { id: "zoomOut", label: "Zoom out", keys: ["Mod+-"] },
  { id: "zoomReset", label: "Zoom to 100%", keys: ["Mod+0"] },
  { id: "zoomFit", label: "Zoom to fit", keys: ["Shift+1"] },
  { id: "zoomSelection", label: "Zoom to selection", keys: ["Shift+2"] },
  { id: "move", label: "Move tool", keys: ["V"] },
  { id: "frame", label: "Frame tool", keys: ["F"] },
  { id: "rectangle", label: "Rectangle tool", keys: ["R"] },
  { id: "ellipse", label: "Ellipse tool", keys: ["O"] },
  { id: "text", label: "Text tool", keys: ["T"] },
  { id: "hand", label: "Hand tool", keys: ["H"] },
] as const;

export type ActionId = (typeof ACTIONS)[number]["id"];
export type Overrides = Partial<Record<ActionId, string[]>>;

/** Keys that always do the same thing, so they cannot be taken over. */
const RESERVED = new Set(["Escape", "Enter", "Delete", "Backspace", "Tab", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const MODIFIERS = new Set(["Control", "Meta", "Shift", "Alt", "AltGraph", "CapsLock"]);

/**
 * The combination a key press stands for, or null if it cannot be a shortcut.
 * Letters follow the user's own layout; layouts without Latin letters (Cyrillic,
 * Greek, Hebrew…) fall back to the physical key.
 */
export function comboOf(e: KeyboardEvent): string | null {
  if (MODIFIERS.has(e.key) || RESERVED.has(e.key)) return null;
  // AltGr types characters such as ] or @ on many layouts: it is not Ctrl+Alt.
  const altGraph = e.getModifierState?.("AltGraph") ?? false;
  const physical = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code);
  let key: string;
  let shift = e.shiftKey;
  if (/^[a-z]$/i.test(e.key)) key = e.key.toUpperCase();
  else if (physical?.[2]) key = physical[2];
  else if (/^[!-~]$/.test(e.key)) {
    key = e.key;
    shift = false; // Shift is already part of the character typed.
  } else if (physical?.[1]) key = physical[1];
  else if (e.code === "BracketLeft") key = "[";
  else if (e.code === "BracketRight") key = "]";
  else key = e.key;
  const mods = [(e.ctrlKey || e.metaKey) && !altGraph && "Mod", e.altKey && !altGraph && "Alt", shift && "Shift"].filter(Boolean);
  return [...mods, key].join("+");
}

const STORE = "viewport.shortcuts";

export function loadOverrides(): Overrides {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, v]) => Array.isArray(v) && v.every((k) => typeof k === "string"))) as Overrides;
  } catch {
    return {};
  }
}

export function saveOverrides(overrides: Overrides) {
  localStorage.setItem(STORE, JSON.stringify(overrides));
}

export const keysFor = (id: ActionId, overrides: Overrides): readonly string[] => overrides[id] ?? ACTIONS.find((a) => a.id === id)!.keys;

export const actionFor = (combo: string, overrides: Overrides): ActionId | undefined => ACTIONS.find((a) => keysFor(a.id, overrides).includes(combo))?.id;

/** Give a combination to one action, taking it away from whatever had it. */
export function assign(overrides: Overrides, id: ActionId, combo: string): Overrides {
  const next: Overrides = { ...overrides };
  for (const a of ACTIONS) if (a.id !== id && keysFor(a.id, next).includes(combo)) next[a.id] = keysFor(a.id, next).filter((k) => k !== combo);
  next[id] = [combo];
  return next;
}

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const showCombo = (combo: string) => combo.replace("Mod+", mac ? "⌘" : "Ctrl+").replace("Alt+", mac ? "⌥" : "Alt+").replace("Shift+", mac ? "⇧" : "Shift+");
