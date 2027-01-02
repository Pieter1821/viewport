/**
 * The Viewport logo, made from the owner's artwork (assets/brand/reference)
 * by `pnpm --filter @viewport/web brand`. White on dark ground, black on light; never redraw it here.
 */
export function LogoMark({ size = 28 }: { size?: number }) {
  const mark = (name: string, ground: string) => <img className={`logo-mark ${ground}`} src={`/brand/${name}.svg`} height={size} width={Math.round((size * 654) / 610)} alt="" draggable={false} />;
  return (
    <>
      {mark(size > 48 ? "mark" : "mark-small", "on-dark")}
      {mark(size > 48 ? "mark-dark" : "mark-small-dark", "on-light")}
    </>
  );
}

/** Both are present; the theme shows one of them. */
export function Wordmark({ height = 18 }: { height?: number }) {
  const word = (name: string, ratio: number, className: string) => (
    <img className={className} src={`/brand/${name}-64.png`} srcSet={`/brand/${name}-32.png 1x, /brand/${name}-64.png 2x, /brand/${name}-128.png 4x`} height={height} width={Math.round(height * ratio)} alt="" draggable={false} />
  );
  return (
    <>
      {word("wordmark", 650 / 143, "logo-word on-dark")}
      {word("wordmark-dark", 650 / 144, "logo-word on-light")}
    </>
  );
}

/** Symbol and wordmark together, with one accessible name. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" role="img" aria-label="Viewport">
      <LogoMark size={size} />
      <Wordmark height={Math.round(size * 0.72)} />
    </span>
  );
}
