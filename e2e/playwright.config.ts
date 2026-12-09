import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1100, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), ".."),
    command: "node e2e/serve-packed.mjs",
    url: "http://127.0.0.1:4173/react19/",
    reuseExistingServer: false,
  },
});
