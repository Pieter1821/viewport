import { expect, test } from "@playwright/test";

test("two screens can be linked and clicked through", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("button", { name: "Add button" }).click();
  await page.getByRole("tab", { name: "Prototype" }).click();
  await page.getByRole("button", { name: "Add a screen" }).click();

  // Drag the round handle from the button onto the new screen.
  const at = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const nodes = Object.values(e.doc.nodes) as any[];
    const frames = nodes.filter((n) => n.type === "frame" && e.doc.nodes[n.parentId].type === "page");
    const button = nodes.find((n) => n.name === "Button");
    const first = e.doc.nodes[button.parentId];
    const second = frames.find((n) => n.id !== first.id);
    e.zoomToFit(880, 800, frames.map((n) => n.id));
    const box = document.querySelector("canvas")!.getBoundingClientRect();
    const screen = (x: number, y: number) => {
      const p = e.pageToScreen(x, y);
      return { x: p.x + box.left, y: p.y + box.top };
    };
    const bx = first.x + button.x;
    const by = first.y + button.y;
    return { button: screen(bx + 10, by + 6), knob: screen(bx + button.width, by + button.height / 2), target: screen(second.x + second.width / 2, second.y + second.height / 2), second: second.id };
  });
  await page.mouse.click(at.button.x, at.button.y);
  await page.mouse.move(at.knob.x + 10, at.knob.y);
  await page.mouse.down();
  await page.mouse.move(at.target.x, at.target.y, { steps: 8 });
  await page.mouse.up();

  const link = () => page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.name === "Button").link);
  expect(await link()).toEqual({ to: at.second, transition: "slide" });
  await page.screenshot({ path: info.outputPath("linked.png") });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  const player = page.frameLocator('iframe[title="Prototype preview"]');
  await expect(player.getByRole("region", { name: "Page" })).toBeVisible();
  await player.getByRole("link", { name: "Go to Screen 2" }).click();
  await expect(player.getByRole("region", { name: "Screen 2" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("playing.png") });
  await player.getByRole("button", { name: "Back" }).click();
  await expect(player.getByRole("region", { name: "Page" })).toBeVisible();
  await page.getByRole("button", { name: "Close (Esc)" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
});
