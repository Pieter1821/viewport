import { fontAssets, FONT_FAMILY, usedFonts, type Asset, type ViewportDocument } from "@viewport/engine";
import caveat from "@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2?url";
import dmSans from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?url";
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import jetbrainsMono from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";
import lora from "@fontsource-variable/lora/files/lora-latin-wght-normal.woff2?url";
import manrope from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url";
import outfit from "@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2?url";
import playfairDisplay from "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2?url";
import spaceGrotesk from "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2?url";

/**
 * Fonts that look the same for everybody: the ones that come with Viewport,
 * served from this site, and files people add themselves.
 */

const BUNDLED: Record<string, { url: string; weight: string }> = {
  Inter: { url: inter, weight: "100 900" },
  "DM Sans": { url: dmSans, weight: "100 1000" },
  Manrope: { url: manrope, weight: "200 800" },
  Outfit: { url: outfit, weight: "100 900" },
  "Space Grotesk": { url: spaceGrotesk, weight: "300 700" },
  "Playfair Display": { url: playfairDisplay, weight: "400 900" },
  Lora: { url: lora, weight: "400 700" },
  "JetBrains Mono": { url: jetbrainsMono, weight: "100 800" },
  Caveat: { url: caveat, weight: "400 700" },
};
export const BUNDLED_FONTS = Object.keys(BUNDLED);

const MAX_FONT_BYTES = 1024 * 1024;

const bundled = new Map<string, Asset>();
const fetching = new Map<string, Promise<Asset>>();
/** Files already handed to the browser, by what is in them. */
const registered = new Map<string, FontFace>();

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A font that comes with Viewport, as a design holds it. */
export function bundledFont(family: string): Promise<Asset> | null {
  const source = BUNDLED[family];
  if (!source) return null;
  let asset = fetching.get(family);
  if (!asset) {
    asset = fetch(source.url).then(async (response) => {
      if (!response.ok) throw new Error(`${family} could not be loaded. Check your connection.`);
      const data = base64(new Uint8Array(await response.arrayBuffer()));
      const credit = { source: family, name: family, author: `The ${family} Project Authors`, license: "OFL-1.1", licenseUrl: "https://openfontlicense.org" };
      const made: Asset = { id: `font_${family.toLowerCase().replace(/ /g, "_")}`, name: `${family}.woff2`, mime: "font/woff2", width: 0, height: 0, data, font: { family, weight: source.weight }, credit };
      bundled.set(family, made);
      return made;
    });
    fetching.set(family, asset);
    // Another try may work once the connection is back.
    asset.catch(() => fetching.delete(family));
  }
  return asset;
}

async function register(asset: Asset): Promise<boolean> {
  const key = `${asset.font!.family}|${asset.font!.weight}|${asset.data.length}|${asset.data.slice(-64)}`;
  if (registered.has(key)) return false;
  const bytes = Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0));
  const face = new FontFace(asset.font!.family, bytes, { weight: asset.font!.weight });
  registered.set(key, face);
  try {
    await face.load();
  } catch {
    registered.delete(key);
    throw new Error(`${asset.name} is not a font this browser can read.`);
  }
  document.fonts.add(face);
  return true;
}

/** Make one of Viewport's own fonts ready to draw with. */
export async function loadFont(family: string) {
  const asset = await bundledFont(family);
  if (asset) await register(asset);
}

/** Make the fonts of a design ready to draw with. True when text may now have another width. */
export async function loadFonts(doc: Readonly<ViewportDocument>): Promise<boolean> {
  const own = fontAssets(doc);
  const held = new Set(own.map((a) => a.font!.family));
  const ours = [...usedFonts(doc)].filter((f) => !held.has(f)).map(bundledFont);
  // One that fails to load is drawn with a similar font, as it was before.
  const loaded = await Promise.allSettled([...own, ...ours].map(async (a) => (a = await a) && (await register(a))));
  return loaded.some((r) => r.status === "fulfilled" && r.value);
}

/** The design with the fonts that come with Viewport in it, as it leaves for another browser. */
export function withFonts(doc: Readonly<ViewportDocument>): ViewportDocument {
  const held = new Set(Object.values(doc.assets).map((a) => a.font?.family));
  const extra = [...usedFonts(doc)].filter((f) => !held.has(f)).flatMap((f) => bundled.get(f) ?? []);
  return { ...doc, assets: { ...doc.assets, ...Object.fromEntries(extra.map((a) => [a.id, a])) } };
}

const WEIGHT_NAMES: [RegExp, string][] = [
  [/variable|\bvf\b|wght/i, "100 900"],
  [/thin|hairline/i, "100"],
  [/(extra|ultra)[ -]?light/i, "200"],
  [/light/i, "300"],
  [/medium/i, "500"],
  [/(semi|demi)[ -]?bold/i, "600"],
  [/(extra|ultra)[ -]?bold/i, "800"],
  [/bold/i, "700"],
  [/black|heavy/i, "900"],
];

/** A font file from the person's computer. "Brandon-Bold.ttf" is the bold of Brandon. */
export async function readFont(file: File): Promise<Asset> {
  const kind = /\.(woff2?|ttf|otf)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (!kind) throw new Error("Choose a .woff2, .woff, .ttf or .otf file.");
  if (file.size > MAX_FONT_BYTES) throw new Error(`${file.name} is larger than 1 MB. Use the .woff2 version of it.`);
  const name = file.name.replace(/\.\w+$/, "").replace(/\[.*?\]/g, " variable").replace(/_/g, " ");
  const weight = WEIGHT_NAMES.find(([is]) => is.test(name))?.[1] ?? "400";
  const family = name
    .replace(/variable(font)?|\bvf\b|wght|((extra|ultra|semi|demi)[ -]?)?(thin|hairline|light|regular|medium|bold|black|heavy)/gi, " ")
    .replace(/[^\w -]/g, " ")
    .replace(/[\s-]+/g, " ")
    .trim();
  const asset: Asset = { id: `font_${family.toLowerCase().replace(/ /g, "_")}_${weight.replace(" ", "_")}`, name: file.name, mime: `font/${kind}`, width: 0, height: 0, data: base64(new Uint8Array(await file.arrayBuffer())), font: { family: FONT_FAMILY.test(family) ? family : "Added font", weight } };
  await register(asset);
  return asset;
}
