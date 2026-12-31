import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4173);

// Runs the production build on this machine: what a visitor gets, with nothing sent to the live site.
export default defineConfig({
  testDir: ".",
  testMatch: "*.e2e.ts",
  outputDir: "../test-results",
  forbidOnly: !!process.env.CI,
  // No second try: a check that fails once is a failure.
  retries: 0,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${port}`, contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    // Over real HTTP against the same build: integration, API, contract and security tests in tests/.
    { name: "http", testDir: "../tests", testMatch: "**/*.http.ts" },
  ],
  webServer: {
    command: `npm run build && npm run start -- -H 127.0.0.1 -p ${port}`,
    cwd: "..",
    url: `http://127.0.0.1:${port}`,
    timeout: 240_000,
    reuseExistingServer: false,
    // No error-report address, so a failing test reports nothing to the live project.
    env: { NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SENTRY_DSN: "" },
  },
});
