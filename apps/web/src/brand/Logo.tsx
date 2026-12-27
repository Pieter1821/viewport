/**
 * The Viewport logo, cut from the owner's artwork (assets/brand/reference/viewport-original.png)
 * by `pnpm --filter @viewport/web brand`. The art keeps its own colours; never redraw it here.
 */
export function LogoMark({ size = 22 }: { size?: number }) {
  return <img className="logo-mark" src="/brand/symbol-96.png" srcSet="/brand/symbol-48.png 1x, /brand/symbol-96.png 2x, /brand/symbol-240.png 4x" height={size} width={Math.round((size * 690) / 466)} alt="" draggable={false} />;
}

export function Wordmark({ height = 14 }: { height?: number }) {
  return <img className="logo-word" src="/brand/wordmark-64.png" srcSet="/brand/wordmark-32.png 1x, /brand/wordmark-64.png 2x, /brand/wordmark-160.png 4x" height={height} width={Math.round((height * 936) / 214)} alt="" draggable={false} />;
}

/** Symbol and wordmark together, with one accessible name. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <span className="logo" role="img" aria-label="Viewport">
      <LogoMark size={size} />
      <Wordmark height={Math.round(size * 0.62)} />
    </span>
  );
}
