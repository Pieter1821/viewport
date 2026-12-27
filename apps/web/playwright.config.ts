import { defineConfig } from "@playwright/test";

// Locally: the installed, signed Microsoft Edge (no downloaded browser binaries).
// In CI: the Chromium that Playwright installs.
const channel = process.env.CI ? undefined : "msedge";
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:5199", channel, headless: true, viewport: { width: 1440, height: 900 } },
  webServer: { command: "npx vite --port 5199 --strictPort", url: "http://localhost:5199", reuseExistingServer: true, timeout: 60_000 },
});
