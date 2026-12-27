import { useEffect, useMemo, useRef, useState } from "react";
import type { NodeId, NodeType } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useRevision } from "../editor/hooks";

const ROW = 28;

const TYPE_ICON: Record<NodeType, string> = {
  page: "M3 3h10v10H3z",
  frame: "M5 2v12M11 2v12M2 5h12M2 11h12",
  group: "M3 3h4v4H3zM9 9h4v4H9z",
  rectangle: "M3 4h10v8H3z",
  ellipse: "M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3z",
  text: "M3 4h10M8 4v9",
  vector: "M3 12 7 4l6 8",
  image: "M3 3h10v10H3zM3 11l3-3 3 3 2-2 2 2",
};

export function TypeIcon({ type }: { type: NodeType }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" className="type-icon" aria-hidden>
      <path d={TYPE_ICON[type]} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface Row {
  id: NodeId;
  depth: number;
  hasChildren: boolean;
}

export function LayersPanel({ editor }: { editor: Editor }) {
  useRevision(editor);
  const st = editor.state;
  const doc = editor.doc;
  const [collapsed, setCollapsed] = useState<Set<NodeId>>(new Set());
  const [renaming, setRenaming] = useState<NodeId | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(400);
  const listRef = useRef<HTMLDivElement>(null);

  // Expand ancestors of the selection so it is always visible.
  useEffect(() => {
    let changed = false;
    const next = new Set(collapsed);
    for (const id of st.selection) {
      let cur = doc.nodes[id]?.parentId;
      while (cur) {
        if (next.delete(cur)) changed = true;
        cur = doc.nodes[cur]?.parentId ?? null;
      }
    }
    if (changed) setCollapsed(next);
  }, [st.selection.join(",")]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (id: NodeId, depth: number) => {
      const n = doc.nodes[id]!;
      // Layers list shows top of z-order first.
      for (let i = n.children.length - 1; i >= 0; i--) {
        const c = n.children[i]!;
        const cn = doc.nodes[c]!;
        out.push({ id: c, depth, hasChildren: cn.children.length > 0 });
        if (cn.children.length && !collapsed.has(c)) walk(c, depth + 1);
      }
    };
    if (doc.nodes[st.pageId]) walk(st.pageId, 0);
    return out;
  }, [editor.store.version, st.pageId, collapsed]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep the first selected row in view.
  useEffect(() => {
    const el = listRef.current;
    const first = st.selection[0];
    if (!el || !first) return;
    const idx = rows.findIndex((r) => r.id === first);
    if (idx < 0) return;
    const top = idx * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight;
  }, [st.selection[0], rows]);

  const start = Math.max(0, Math.floor(scrollTop / ROW) - 10);
  const end = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW) + 10);

  const toggle = (id: NodeId) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  return (
    <div className="layers">
      <div className="pages">
        <div className="panel-title">
          <span>Pages</span>
          <button className="icon-btn small" title="Add page" aria-label="Add page" onClick={() => editor.addPage()}>
            +
          </button>
        </div>
        {doc.pageIds.map((pid) => (
          <button key={pid} className={`page-row${pid === st.pageId ? " active" : ""}`} onClick={() => editor.set({ pageId: pid, selection: [] })} onDoubleClick={() => setRenaming(pid)}>
            {renaming === pid ? <RenameInput editor={editor} id={pid} done={() => setRenaming(null)} /> : doc.nodes[pid]!.name}
          </button>
        ))}
      </div>
      <div className="panel-title">
        <span>Layers</span>
      </div>
      <div className="layer-list" ref={listRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} role="tree" aria-label="Layers">
        {rows.length === 0 && <p className="empty">Draw a frame with F, or a shape with R, O or T.</p>}
        <div style={{ height: rows.length * ROW, position: "relative" }}>
          {rows.slice(start, end).map((r, i) => {
            const n = doc.nodes[r.id]!;
            const selected = st.selection.includes(r.id);
            return (
              <div
                key={r.id}
                role="treeitem"
                aria-selected={selected}
                aria-expanded={r.hasChildren ? !collapsed.has(r.id) : undefined}
                className={`layer-row${selected ? " selected" : ""}${st.hover === r.id ? " hover" : ""}${n.visible ? "" : " hidden-layer"}`}
                style={{ top: (start + i) * ROW, paddingLeft: 8 + r.depth * 14 }}
                onMouseEnter={() => editor.set({ hover: r.id })}
                onMouseLeave={() => editor.state.hover === r.id && editor.set({ hover: null })}
                onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? editor.toggleSelect(r.id) : editor.select([r.id]))}
                onDoubleClick={() => setRenaming(r.id)}
              >
                <span
                  className={`chevron${r.hasChildren ? "" : " none"}${collapsed.has(r.id) ? " closed" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (r.hasChildren) toggle(r.id);
                  }}
                >
                  {r.hasChildren ? "▾" : ""}
                </span>
                <TypeIcon type={n.type} />
                {renaming === r.id ? <RenameInput editor={editor} id={r.id} done={() => setRenaming(null)} /> : <span className="layer-name">{n.name}</span>}
                {n.layout && <span className="layer-badge" title="Auto layout">{n.layout.direction === "horizontal" ? "↔" : "↕"}</span>}
                <span className="row-actions">
                  <button className={`mini${n.locked ? " on" : ""}`} title={n.locked ? "Unlock" : "Lock"} aria-label={n.locked ? "Unlock" : "Lock"} onClick={(e) => (e.stopPropagation(), editor.updateNodes(n.locked ? "Unlock" : "Lock", [r.id], { locked: !n.locked }))}>
                    {n.locked ? "🔒" : "○"}
                  </button>
                  <button className={`mini${!n.visible ? " on" : ""}`} title={n.visible ? "Hide" : "Show"} aria-label={n.visible ? "Hide" : "Show"} onClick={(e) => (e.stopPropagation(), editor.updateNodes(n.visible ? "Hide" : "Show", [r.id], { visible: !n.visible }))}>
                    {n.visible ? "◉" : "◌"}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RenameInput({ editor, id, done }: { editor: Editor; id: NodeId; done: () => void }) {
  const [v, setV] = useState(editor.doc.nodes[id]!.name);
  const commit = () => {
    if (v.trim() && v !== editor.doc.nodes[id]!.name) editor.updateNodes("Rename", [id], { name: v.trim() });
    done();
  };
  return (
    <input
      className="rename"
      autoFocus
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        if (e.key === "Escape") done();
      }}
    />
  );
}
