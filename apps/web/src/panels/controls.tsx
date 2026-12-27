import { useEffect, useRef, useState, type ReactNode } from "react";
import { colorToHex, hexToColor, type Color } from "@viewport/engine";

export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h3>{title}</h3>
        {actions && <div className="section-actions">{actions}</div>}
      </header>
      <div className="section-body">{children}</div>
    </section>
  );
}

export function IconButton({ label, onClick, active, children, disabled }: { label: string; onClick: () => void; active?: boolean; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" className={`icon-btn${active ? " active" : ""}`} onClick={onClick} title={label} aria-label={label} aria-pressed={active} disabled={disabled}>
      {children}
    </button>
  );
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);

/** Evaluate + - * / and parentheses without eval (keeps a strict CSP possible). */
export function evalArithmetic(src: string): number | null {
  const s = src.replace(/\s+/g, "");
  let i = 0;
  const num = (): number | null => {
    if (s[i] === "(") {
      i++;
      const v = expr();
      if (s[i] !== ")") return null;
      i++;
      return v;
    }
    if (s[i] === "-") {
      i++;
      const v = num();
      return v === null ? null : -v;
    }
    const m = /^\d*\.?\d+/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const term = (): number | null => {
    let v = num();
    while (v !== null && (s[i] === "*" || s[i] === "/")) {
      const op = s[i++];
      const r = num();
      if (r === null) return null;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number | null => {
    let v = term();
    while (v !== null && (s[i] === "+" || s[i] === "-")) {
      const op = s[i++];
      const r = term();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = expr();
  return i === s.length ? v : null;
}

/**
 * Numeric field. Enter or blur commits; arrow keys step by 1 (Shift: 10);
 * dragging the label scrubs the value. `value === null` shows "Mixed".
 */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  title,
}: {
  label: ReactNode;
  value: number | null;
  onChange: (v: number, live?: boolean) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  title?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (text: string) => {
    setDraft(null);
    // Allow simple maths: "120/2", "16*3", "100+8".
    const expr = text.trim().replace(/[^0-9+\-*/.() ]/g, "");
    if (!expr) return;
    const v = evalArithmetic(expr);
    if (v !== null && Number.isFinite(v)) onChange(clamp(v));
  };
  const scrub = useRef<{ x: number; v: number } | null>(null);
  return (
    <label className="field" title={title}>
      <span
        className="field-label"
        onPointerDown={(e) => {
          if (value === null) return;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          scrub.current = { x: e.clientX, v: value };
        }}
        onPointerMove={(e) => {
          if (!scrub.current) return;
          const d = Math.round((e.clientX - scrub.current.x) / 2) * step * (e.shiftKey ? 10 : 1);
          onChange(clamp(scrub.current.v + d), true);
        }}
        onPointerUp={() => {
          if (scrub.current) onChange(clamp(value ?? scrub.current.v));
          scrub.current = null;
        }}
      >
        {label}
      </span>
      <input
        inputMode="decimal"
        value={draft ?? (value === null ? "" : fmt(value))}
        placeholder={value === null ? "Mixed" : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => draft !== null && commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
          else if (e.key === "Escape") {
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && value !== null) {
            e.preventDefault();
            const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            setDraft(null);
            onChange(clamp(value + d));
          }
        }}
      />
      {suffix && <span className="field-suffix">{suffix}</span>}
    </label>
  );
}

export function ColorField({ color, onChange, token }: { color: Color; onChange: (c: Color, live?: boolean) => void; token?: string }) {
  const hex = colorToHex(color, false);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [hex]);
  const commitHex = (t: string) => {
    setDraft(null);
    const v = t.trim().replace(/^#?/, "#");
    try {
      onChange({ ...hexToColor(v.length === 4 || v.length === 7 ? v : hex), a: color.a });
    } catch {
      /* ignore invalid input */
    }
  };
  return (
    <div className="color-field">
      <label className="swatch" style={{ background: `linear-gradient(${hex}${Math.round(color.a * 255).toString(16).padStart(2, "0")}, ${hex}${Math.round(color.a * 255).toString(16).padStart(2, "0")}), var(--checker)` }} title="Pick colour">
        <input type="color" value={hex.toLowerCase()} onChange={(e) => onChange({ ...hexToColor(e.target.value), a: color.a }, true)} onBlur={(e) => onChange({ ...hexToColor(e.target.value), a: color.a })} />
      </label>
      {token ? (
        <span className="token-chip" title={`Bound to token ${token}`}>{token}</span>
      ) : (
        <input
          className="hex"
          value={draft ?? hex.slice(1)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => draft !== null && commitHex(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && commitHex((e.target as HTMLInputElement).value)}
          aria-label="Hex colour"
          spellCheck={false}
        />
      )}
      <NumberField label="" value={Math.round(color.a * 100)} min={0} max={100} suffix="%" onChange={(v, live) => onChange({ ...color, a: v / 100 }, live)} title="Opacity" />
    </div>
  );
}

export function Select<T extends string>({ value, options, onChange, label }: { value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <label className="select">
      {label && <span className="field-label static">{label}</span>}
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value as T)}>
        {value === null && <option value="">Mixed</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T | null; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)} title={o.label}>
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  );
}

/** Copy to clipboard with brief visual confirmation. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="text-btn"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}
