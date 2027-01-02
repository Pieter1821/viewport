/**
 * The Viewport logo, cut from the owner's artwork (assets/brand/reference)
 * by `pnpm --filter @viewport/web brand`. The art keeps its own colours; never redraw it here.
 */
export function LogoMark({ size = 28 }: { size?: number }) {
  const mark = (name: string, ground: string) => (
    <img className={`logo-mark ${ground}`} src={`/brand/${name}-96.png`} srcSet={`/brand/${name}-48.png 1x, /brand/${name}-96.png 2x, /brand/${name}-192.png 4x`} height={size} width={Math.round((size * 600) / 474)} alt="" draggable={false} />
  );
  return (
    <>
      {mark("symbol", "on-dark")}
      {mark("symbol-dark", "on-light")}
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
