import { chromium, test } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Benchmark workload, run only with BENCH=1 alongside bench/perf-sampler.ps1.
 * A visible, maximised Edge window with its own profile (so the sampler can find
 * its processes) runs four 30-second phases with real mouse and keyboard input:
 * idle, pan-zoom, select-move, edit. Same phases and order as the sampler.
 */
const PHASE_MS = 30_000;
const MARKER = "vp-bench-auto";

test.skip(!process.env.BENCH, "set BENCH=1 to run the benchmark workload");
test.setTimeout(PHASE_MS * 4 + 60_000);

test("viewport benchmark workload", async () => {
  const context = await chromium.launchPersistentContext(join(tmpdir(), MARKER), {
    channel: "msedge",
    headless: false,
    viewport: null,
    args: ["--start-maximized"],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`http://localhost:5199/?stress=${process.env.BENCH_DOC ?? "100x100"}`);
  await page.waitForFunction(() => (window as any).__viewport);
  const box = (await page.locator("canvas").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Signal the sampler to start: it waits for this file.
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.BENCH_READY ?? join(tmpdir(), "vp-bench-ready"), String(Date.now()));

  const until = (ms: number) => Date.now() + ms;

  // 1. Idle.
  await page.waitForTimeout(PHASE_MS);

  // 2. Pan and zoom constantly across the board.
  let end = until(PHASE_MS);
  let i = 0;
  await page.mouse.move(cx, cy);
  while (Date.now() < end) {
    const t = i++ / 40;
    await page.mouse.wheel(Math.sin(t) * 60, Math.cos(t * 0.7) * 40);
    if (i % 25 === 0) {
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, i % 50 === 0 ? -240 : 240);
      await page.keyboard.up("Control");
    }
    await page.waitForTimeout(16);
  }

  // 3. Select and drag layers (Ctrl+click for deep select), zoomed in on a frame.
  await page.keyboard.press("Shift+1");
  await page.keyboard.down("Control");
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -240);
  await page.keyboard.up("Control");
  end = until(PHASE_MS);
  i = 0;
  while (Date.now() < end) {
    const x = cx + ((i * 97) % 600) - 300;
    const y = cy + ((i * 61) % 400) - 200;
    await page.keyboard.down("Control");
    await page.mouse.click(x, y);
    await page.keyboard.up("Control");
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 25, { steps: 12 });
    await page.mouse.up();
    i++;
  }

  // 4. Edit: resize via the panel, recolour, undo/redo, nudge.
  end = until(PHASE_MS);
  i = 0;
  while (Date.now() < end) {
    await page.keyboard.down("Control");
    await page.mouse.click(cx + ((i * 53) % 500) - 250, cy + ((i * 37) % 300) - 150);
    await page.keyboard.up("Control");
    const w = page.locator(".field", { hasText: "W" }).locator("input");
    if (await w.count()) {
      await w.fill(String(40 + (i % 9) * 15));
      await w.press("Enter");
    }
    await page.locator("canvas").focus();
    for (let k = 0; k < 5; k++) await page.keyboard.press(k % 2 ? "ArrowRight" : "Shift+ArrowDown");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+Shift+z");
    i++;
  }
  await context.close();
});
