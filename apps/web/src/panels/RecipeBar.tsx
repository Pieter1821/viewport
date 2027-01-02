import { useState, useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";
import { worldBounds } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useEditorState } from "../editor/hooks";
import type { RecipePlayer } from "../editor/recipe";

/** What is being drawn, how far it is, and the buttons to hold it or end it. */
export function RecipeBar({ player, onClose }: { player: RecipePlayer; onClose: () => void }) {
  const p = useSyncExternalStore(player.subscribe, player.snapshot);
  const ended = p.state === "finished" || p.state === "stopped";
  return (
    <div className="recipe-bar" role="group" aria-label={`Drawing ${player.recipe.name}`}>
      <div className="recipe-head">
        <strong>{player.recipe.name}</strong>
        <span role="status">
          {p.state === "finished" ? `Finished. ${p.total.toLocaleString("en")} strokes, and each can be changed.` : p.state === "stopped" ? "Stopped. What was drawn is kept." : `${p.stage}, stage ${p.stageNumber} of ${p.stages}`}
        </span>
      </div>
      <progress aria-label="Strokes drawn" max={p.total} value={p.done} />
      <div className="recipe-actions">
        {!ended && (
          <>
            <button className="text-btn" onClick={() => (p.state === "paused" ? player.resume() : player.pause())}>
              {p.state === "paused" ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />} {p.state === "paused" ? "Carry on" : "Pause"}
            </button>
            <button className="text-btn" onClick={() => player.finishNow()}>Finish now</button>
            <button className="text-btn" onClick={() => player.stop()}>Stop</button>
          </>
        )}
        <span className="grow" />
        {ended && <button className="text-btn" onClick={onClose}>Done</button>}
      </div>
      {player.recipe.credit && <p>{player.recipe.credit}</p>}
    </div>
  );
}

type Place = "beside" | "over" | "off";
/** The painting it follows, to compare with. It is never part of the design, so it cannot be exported or published. */
export function Reference({ editor, player }: { editor: Editor; player: RecipePlayer }) {
  const { camera } = useEditorState(editor);
  const [place, setPlace] = useState<Place>("beside");
  const [strength, setStrength] = useState(50);
  const frame = player.frameId && editor.doc.nodes[player.frameId];
  if (!player.reference || !frame) return null;
  const b = worldBounds(editor.doc, frame.id);
  return (
    <>
      {place === "over" && <img className="reference-over" src={player.reference} alt="" draggable={false} style={{ left: (b.x - camera.x) * camera.zoom, top: (b.y - camera.y) * camera.zoom, width: b.width * camera.zoom, height: b.height * camera.zoom, opacity: strength / 100 }} />}
      <div className="reference" role="group" aria-label="The original">
        {place === "beside" && <img src={player.reference} alt={`The original ${player.recipe.name}`} draggable={false} />}
        <label>
          Original
          <select value={place} onChange={(e) => setPlace(e.target.value as Place)}>
            <option value="beside">Beside</option>
            <option value="over">On top</option>
            <option value="off">Hidden</option>
          </select>
        </label>
        {place === "over" && (
          <label>
            Strength
            <input type="range" min={0} max={100} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
          </label>
        )}
      </div>
    </>
  );
}
