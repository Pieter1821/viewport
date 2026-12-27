import { darkPalette, hasDarkMode } from "@viewport/engine";
import { useEffect, useState } from "react";
import type { Editor } from "../editor/editor";
import { Section } from "./controls";

const ROLES = { surface: "Backgrounds", ink: "Text and icons", line: "Lines" } as const;

/** Each colour beside its dark partner. Changing one changes it everywhere. */
export function DarkColours({ editor }: { editor: Editor }) {
  const doc = editor.store.doc;
  if (!hasDarkMode(doc)) return null;
  const palette = darkPalette(doc);
  return (
    <Section title="Dark mode colours">
      {(Object.keys(ROLES) as (keyof typeof ROLES)[]).map((role) => (
        <div key={role}>
          <p className="hint">{ROLES[role]}</p>
          {palette
            .filter((c) => c.role === role)
            .map((c) => (
              <div key={c.key} className="dark-row">
                <span className="swatch" style={{ background: c.light }} title={c.light} />
                <span aria-hidden>→</span>
                <input type="color" aria-label={`Dark colour for ${c.light} ${ROLES[role].toLowerCase()}`} value={c.dark} onChange={(e) => editor.setDarkColour(c.key, e.target.value)} onBlur={() => editor.store.breakMerge()} />
                {c.changed && (
                  <button className="text-btn" onClick={() => editor.setDarkColour(c.key, null)}>
                    Reset
                  </button>
                )}
              </div>
            ))}
        </div>
      ))}
    </Section>
  );
}

/** True when a picture is mostly dark shapes on nothing, which would vanish on a dark page. */
async function isDarkOnClear(src: string): Promise<boolean> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;
  let solid = 0;
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    solid++;
    light += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
  }
  // A picture that fills its box carries its own background.
  return solid > 0 && solid < 64 * 64 * 0.85 && light / solid < 70;
}

export function DarkPicture({ editor, id }: { editor: Editor; id: string }) {
  const doc = editor.store.doc;
  const node = doc.nodes[id]!;
  const asset = doc.assets[node.assetId ?? ""];
  const [hard, setHard] = useState(false);
  const src = asset && !asset.icon ? `data:${asset.mime};base64,${asset.data}` : "";
  useEffect(() => {
    let current = true;
    setHard(false);
    if (src) isDarkOnClear(src).then((v) => current && setHard(v), () => undefined);
    return () => void (current = false);
  }, [src]);
  // Icons are recoloured by themselves.
  if (!hasDarkMode(doc) || !src) return null;
  return (
    <Section title="Dark mode">
      {hard && !node.darkAssetId && <p className="hint warn">This picture may be hard to see on a dark background. Add a light version.</p>}
      <label className="text-btn wide file-btn">
        {node.darkAssetId ? "Change dark mode picture" : "Add a dark mode picture"}
        <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void editor.setDarkPicture(id, e.target.files[0])} />
      </label>
      {node.darkAssetId && (
        <button className="text-btn wide" onClick={() => void editor.setDarkPicture(id, null)}>
          Remove it
        </button>
      )}
    </Section>
  );
}
