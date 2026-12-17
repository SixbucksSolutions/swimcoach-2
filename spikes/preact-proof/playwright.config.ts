import { defineConfig, devices } from "@playwright/test";

// WebKit only, one worker: the host runs browser cases one at a time (2.0-dev-lead.md, "The host").
export default defineConfig({
  testDir: "test",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  projects: [{ name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 402, height: 874 } } }],
});
