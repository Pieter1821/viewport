/** What the docs do beyond being read: search, tabs, copying, light and dark, and the menu on a phone. */

const one = <T extends Element>(selector: string, within: ParentNode = document) => within.querySelector<T>(selector)!;
const all = <T extends Element>(selector: string, within: ParentNode = document) => [...within.querySelectorAll<T>(selector)];

/** Storage can be switched off in a browser. The docs must still work. */
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Forgotten when the page closes. */
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

// ---------- light and dark

one(".theme-button").addEventListener("click", () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  remember("viewport.docs.theme", root.dataset.theme);
});

// ---------- the sidebar, which is a drawer on a phone

const menu = one<HTMLButtonElement>(".menu-button");
const openMenu = (open: boolean) => {
  document.body.classList.toggle("menu-open", open);
  menu.setAttribute("aria-expanded", String(open));
};
menu.addEventListener("click", () => openMenu(!document.body.classList.contains("menu-open")));
const sidebar = one<HTMLElement>(".sidebar");
const current = one<HTMLElement>('[aria-current="page"]', sidebar);
// Long lists open at the page being read.
if (current.offsetTop > sidebar.clientHeight - 80) sidebar.scrollTop = current.offsetTop - sidebar.clientHeight / 2;

// ---------- recordings play while they are in view, until somebody pauses them

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const leftAlone = new WeakSet<Element>();
  const watching = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const film = target as HTMLVideoElement;
        if (!isIntersecting) film.pause();
        else if (!leftAlone.has(film)) film.play().catch(() => undefined);
      }
    },
    { threshold: 0.5 },
  );
  for (const film of all<HTMLVideoElement>("article video")) {
    watching.observe(film);
    // Scrolling away pauses a recording too, but then it is no longer in view.
    film.addEventListener("pause", () => {
      const { top, bottom } = film.getBoundingClientRect();
      if (Math.min(bottom, innerHeight) - Math.max(top, 0) > film.clientHeight / 2) leftAlone.add(film);
    });
    film.addEventListener("play", () => leftAlone.delete(film));
  }
}

// ---------- tabs: choosing one chooses it everywhere

const pick = (group: HTMLElement, name: string) => {
  const tabs = all<HTMLButtonElement>('[role="tab"]', group);
  if (!tabs.some((t) => t.textContent === name)) return;
  for (const tab of tabs) {
    const on = tab.textContent === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")!)!.hidden = !on;
  }
};
for (const group of all<HTMLElement>(".tabs")) {
  const key = group.dataset.group;
  const choose = (tab: HTMLButtonElement) => {
    const name = tab.textContent!;
    const before = tab.getBoundingClientRect().top;
    for (const other of key ? all<HTMLElement>(`.tabs[data-group="${key}"]`) : [group]) pick(other, name);
    // Tabs changing further up must not move the one just pressed.
    scrollBy({ top: tab.getBoundingClientRect().top - before, behavior: "instant" });
    if (key) remember(`viewport.docs.tab.${key}`, name);
  };
  const saved = key && recall(`viewport.docs.tab.${key}`);
  if (saved) pick(group, saved);
  group.addEventListener("click", (e) => {
    const tab = (e.target as Element).closest<HTMLButtonElement>('[role="tab"]');
    if (tab) choose(tab);
  });
  one('[role="tablist"]', group).addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[(e as KeyboardEvent).key];
    if (!by) return;
    const tabs = all<HTMLButtonElement>('[role="tab"]', group);
    const next = tabs[(tabs.findIndex((t) => t.ariaSelected === "true") + by + tabs.length) % tabs.length]!;
    choose(next);
    next.focus();
  });
}

// ---------- copying code

for (const button of all<HTMLButtonElement>(".copy")) {
  button.addEventListener("click", async () => {
    const worked = await navigator.clipboard.writeText(one("code", button.parentElement!).textContent!).then(
      () => true,
      () => false,
    );
    button.textContent = worked ? "Copied" : "Select and copy";
    setTimeout(() => (button.textContent = "Copy"), 1600);
  });
}

// ---------- where you are on the page

const marks = new Map(all<HTMLAnchorElement>(".toc a").map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
const heads = [...marks.keys()].map((id) => document.getElementById(id)!);
const mark = () => {
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  const passed = heads.filter((h) => h.getBoundingClientRect().top < 120);
  const now = atEnd && scrollY > 0 ? heads.at(-1) : (passed.at(-1) ?? heads[0]);
  for (const [id, a] of marks) a.classList.toggle("here", id === now?.id);
};
if (heads.length) {
  addEventListener("scroll", mark, { passive: true });
  mark();
}

// ---------- search

interface Entry {
  url: string;
  page: string;
  title: string;
  text: string;
}
const dialog = one<HTMLDialogElement>("dialog.search");
const field = one<HTMLInputElement>("input", dialog);
const list = one<HTMLUListElement>("ul", dialog);
const hint = one<HTMLElement>(".search-hint", dialog);
let index: Promise<Entry[]> | undefined;
let chosen = 0;

const openSearch = () => {
  openMenu(false);
  index ??= fetch("/docs/search.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
  // A failed download is tried again next time.
  index.catch(() => (index = undefined));
  if (!dialog.open) dialog.showModal();
  field.select();
  void search();
};

/** Every word must be there. Names count for more than the words below them. */
function score(e: Entry, words: string[]): number {
  let total = 0;
  for (const w of words) {
    const title = e.title.toLowerCase();
    const found = title.startsWith(w) ? 12 : title.includes(w) ? 8 : e.page.toLowerCase().includes(w) ? 4 : e.text.toLowerCase().includes(w) ? 1 : 0;
    if (!found) return 0;
    total += found;
  }
  return total + (e.title === e.page ? 1 : 0);
}

const highlight = (to: HTMLElement, text: string, words: string[]) => {
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  text.split(pattern).forEach((part, i) => to.append(i % 2 ? Object.assign(document.createElement("mark"), { textContent: part }) : part));
};

const choose = (n: number) => {
  const links = all<HTMLAnchorElement>("a", list);
  if (!links.length) return;
  chosen = (n + links.length) % links.length;
  links.forEach((a, i) => a.classList.toggle("on", i === chosen));
  links[chosen]!.scrollIntoView({ block: "nearest" });
};

async function search() {
  const asked = field.value;
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean);
  let entries: Entry[];
  try {
    entries = await index!;
  } catch {
    hint.textContent = "Search could not be loaded. Check your connection and try again.";
    return;
  }
  if (asked !== field.value) return;
  list.replaceChildren();
  if (!words.length) return void (hint.textContent = "Type a word, such as publish, logo or shortcut.");
  const found = entries.map((e) => ({ e, s: score(e, words) })).filter((r) => r.s).sort((a, b) => b.s - a.s).slice(0, 12);
  hint.textContent = found.length ? "" : `Nothing found for "${asked.trim()}".`;
  for (const { e } of found) {
    const link = Object.assign(document.createElement("a"), { href: e.url });
    const title = document.createElement("b");
    highlight(title, e.title, words);
    const where = Object.assign(document.createElement("small"), { textContent: e.title === e.page ? "" : e.page });
    // The words around the first match, or the start of the section when only its name matched.
    const match = Math.min(...words.map((w) => e.text.toLowerCase().indexOf(w)).filter((i) => i >= 0), Infinity);
    const from = match === Infinity || match < 40 ? 0 : e.text.indexOf(" ", match - 40) + 1;
    const extract = document.createElement("span");
    highlight(extract, e.text.slice(from, from + 120), words);
    link.append(title, where, extract);
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }
  choose(0);
}

one(".search-button").addEventListener("click", openSearch);
field.addEventListener("input", () => void search());
dialog.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    choose(chosen + (e.key === "ArrowDown" ? 1 : -1));
  } else if (e.key === "Enter") all<HTMLAnchorElement>("a", list)[chosen]?.click();
});
dialog.addEventListener("click", (e) => {
  // Outside the box, or on a result: a result on this same page would otherwise stay covered.
  if (e.target === dialog || (e.target as Element).closest("a")) dialog.close();
});

addEventListener("keydown", (e) => {
  const typing = (e.target as Element).matches?.("input, textarea");
  if ((e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
    e.preventDefault();
    openSearch();
  } else if (e.key === "Escape") openMenu(false);
});
if (/Mac|iPhone|iPad/.test(navigator.platform)) one(".search-button kbd").textContent = "⌘ K";

export {};
