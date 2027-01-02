import { RECIPES, type RecipeKey } from "../editor/recipe";

/** What the Draw workspace offers on the left, where Website has its ready-made parts. */
export function DrawPanel({ onDraw, onAssistant }: { onDraw: (key: RecipeKey) => void; onAssistant: () => void }) {
  return (
    <section className="draw-panel" aria-label="Paintings">
      <div className="panel-title">
        <span>Watch it being painted</span>
      </div>
      <div className="paintings">
        {RECIPES.map((r) => (
          <button key={r.key} onClick={() => onDraw(r.key)}>
            <img src={`/site/painted-${r.key}.jpg`} alt="" loading="lazy" draggable={false} />
            {r.name}
          </button>
        ))}
      </div>
      <button className="text-btn wide" onClick={onAssistant}>
        Let your AI assistant draw
      </button>
    </section>
  );
}
