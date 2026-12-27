/**
 * Icon search through Iconify (api.iconify.design). Only what is asked for is
 * fetched, and only collections whose licence the project accepts are shown.
 */
import { ICON_LICENCES, isSafeIcon, type AssetCredit, type IconArt } from "@viewport/engine";

const API = "https://api.iconify.design";
/** Shown first: consistent, well drawn sets. */
const PREFERRED = ["lucide", "tabler", "ph", "heroicons", "material-symbols"];
/** Shown before anything has been typed. */
export const STARTERS = ["house", "search", "user", "heart", "star", "mail", "phone", "menu", "x", "check", "arrow-right", "shopping-cart", "calendar", "bell", "settings", "camera", "map-pin", "lock"].map((n) => `lucide:${n}`);

interface Collection {
  name: string;
  author?: { name?: string };
  license?: { spdx?: string; url?: string };
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`).catch(() => null);
  if (!res?.ok) throw new Error("Icons could not be fetched. Check your internet connection.");
  return (await res.json()) as T;
}

const accepted = (c: Collection | undefined) => !!c?.license?.spdx && ICON_LICENCES.includes(c.license.spdx);
const rank = (id: string) => {
  const i = PREFERRED.indexOf(id.split(":")[0]!);
  return i < 0 ? PREFERRED.length : i;
};

export async function searchIcons(query: string): Promise<string[]> {
  const found = await get<{ icons: string[]; collections: Record<string, Collection> }>(`/search?query=${encodeURIComponent(query)}&limit=200`);
  return found.icons
    .filter((id) => accepted(found.collections[id.split(":")[0]!]))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 60);
}

export const iconUrl = (id: string, color: string) => `${API}/${id.replace(":", "/")}.svg?color=${encodeURIComponent(color)}`;

/** One icon's drawing, with where it came from. Checks the licence again before handing it over. */
export async function fetchIcon(id: string): Promise<{ art: IconArt; credit: AssetCredit }> {
  const [prefix = "", name = ""] = id.split(":");
  if (!/^[a-z0-9-]+$/.test(prefix) || !/^[a-z0-9-]+$/.test(name)) throw new Error("That is not an icon name.");
  const [sets, data] = await Promise.all([
    get<Record<string, Collection>>(`/collections?prefixes=${prefix}`),
    get<{ width?: number; height?: number; icons: Record<string, IconArt>; aliases?: Record<string, { parent: string }> }>(`/${prefix}.json?icons=${name}`),
  ]);
  const set = sets[prefix];
  if (!accepted(set)) throw new Error("That icon's licence is not one Viewport accepts.");
  const art = data.icons[name] ?? data.icons[data.aliases?.[name]?.parent ?? ""];
  if (!art || !isSafeIcon(art.body)) throw new Error("That icon could not be added.");
  return {
    art: { body: art.body, width: art.width ?? data.width ?? 16, height: art.height ?? data.height ?? 16 },
    credit: { source: set!.name, name, author: set!.author?.name ?? set!.name, license: set!.license!.spdx!, licenseUrl: set!.license!.url ?? "" },
  };
}
