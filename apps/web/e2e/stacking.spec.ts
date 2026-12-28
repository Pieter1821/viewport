import { expect, test } from "@playwright/test";

/** The parts of the screen holding the selection, top to bottom, and its height. */
const screen = () => {
  const { doc, state } = (window as any).__viewport;
  let n = doc.nodes[state.selection[0]];
  while (doc.nodes[n.parentId].type !== "page") n = doc.nodes[n.parentId];
  const parts = n.children.map((c: string) => doc.nodes[c]).sort((a: any, b: any) => a.y - b.y);
  return { name: n.name, height: n.height, parts: parts.map((p: any) => ({ name: p.name, top: p.y, bottom: p.y + p.height })) };
};

for (const [kind, choose] of [["a plain page", null], ["a phone screen", /^Phone\s*390/]] as const) {
  test(`clicking parts onto ${kind} stacks them, footer last`, async ({ page }) => {
    await page.goto("/app/?start");
    await page.getByRole("button", { name: /A blank page/ }).click();
    await expect(page.locator("dialog.start")).toHaveCount(0);
    if (choose) await page.getByRole("button", { name: choose }).click();

    for (const [search, button] of [["navbar", "Add navbar"], ["footer", "Add footer"], ["hero", "Add hero"], ["pricing", "Add pricing"]] as const) {
      await page.getByRole("searchbox", { name: "Search components" }).fill(search);
      await page.getByRole("button", { name: button, exact: true }).click();
    }

    const got = await page.evaluate(screen);
    expect(got.name).toBe(choose ? "Phone" : "Page");
    expect(got.parts.map((p: { name: string }) => p.name)).toEqual(["Navbar", "Hero section", "Pricing section", "Footer"]);
    // Nothing lies on anything else, and the screen holds it all.
    for (let i = 1; i < got.parts.length; i++) expect(got.parts[i].top).toBeGreaterThanOrEqual(got.parts[i - 1].bottom - 0.5);
    expect(got.height).toBeGreaterThanOrEqual(got.parts.at(-1).bottom - 0.5);
  });
}
