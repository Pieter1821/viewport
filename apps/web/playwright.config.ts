import { defineConfig } from "@playwright/test";

// Locally: the installed, signed Microsoft Edge (no downloaded browser binaries).
// In CI: the Chromium that Playwright installs.
const channel = process.env.CI ? undefined : "msedge";
// Set E2E_PORT when a dev server you want to keep is already on 5199.
// Set E2E_NO_CHIP to draw without the graphics chip, as the computers of CI do.
const args = process.env.E2E_NO_CHIP ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [];
const port = Number(process.env.E2E_PORT ?? 5199);
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  // More than this and the heavy tests (all 2212 icons, the large document) time out.
  workers: 4,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, channel, headless: true, launchOptions: { args }, viewport: { width: 1440, height: 900 } },
  webServer: { command: `npx vite --port ${port} --strictPort${process.env.E2E_PORT ? " --bypass-lock" : ""}`, url: `http://localhost:${port}`, reuseExistingServer: true, timeout: 60_000 },
});
