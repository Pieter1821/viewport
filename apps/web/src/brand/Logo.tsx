import { useId } from "react";
import { SHAPES, SYMBOL_ASPECT, VIEWBOX, WORDMARK } from "./logo-shapes";

/**
 * Viewport symbol: a wide V crossing a glass viewport frame.
 * Shapes come from assets/brand/build-logo.mjs, the single source for every logo file.
 * UI sizes use the simplified drawing (no glass or shadow), like the favicon.
 */
export function LogoMark({ size = 24 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size * SYMBOL_ASPECT} height={size} viewBox={VIEWBOX} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}F`} x1="298" y1="695" x2="960" y2="258" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#CFC6FF" stopOpacity="0.9" />
          <stop offset="0.38" stopColor="#7C74B8" stopOpacity="0.45" />
          <stop offset="0.66" stopColor="#7C74B8" stopOpacity="0.45" />
          <stop offset="1" stopColor="#F3EFFF" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id={`${id}L`} x1="330" y1="262" x2="705" y2="702" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#20E6FF" />
          <stop offset="0.34" stopColor="#2A8CFF" />
          <stop offset="0.62" stopColor="#2F45F5" />
          <stop offset="0.84" stopColor="#5B45FF" />
          <stop offset="1" stopColor="#B53DFF" />
        </linearGradient>
        <linearGradient id={`${id}R`} x1="910" y1="360" x2="690" y2="580" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#A24DFF" />
          <stop offset="1" stopColor="#2A1ED4" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id}F)`} fillRule="evenodd" d={SHAPES.frame} />
      <path fill={`url(#${id}R)`} d={SHAPES.right} />
      <path fill={`url(#${id}L)`} d={SHAPES.left} />
    </svg>
  );
}

/** The outlined "Viewport" wordmark in the current text colour. */
export function Wordmark({ height = 14 }: { height?: number }) {
  const b = WORDMARK.bounds;
  const w = b.x2 - b.x1;
  const h = b.y2 - b.y1;
  return (
    <svg width={(height * w) / h} height={height} viewBox={`${b.x1} ${b.y1} ${w} ${h}`} aria-hidden="true">
      <path fill="currentColor" d={WORDMARK.d} />
    </svg>
  );
}

/** Symbol and wordmark together, with one accessible name. */
export function Logo({ size = 18 }: { size?: number }) {
  return (
    <span className="logo" role="img" aria-label="Viewport">
      <LogoMark size={size} />
      <Wordmark height={size * 0.78} />
    </span>
  );
}
