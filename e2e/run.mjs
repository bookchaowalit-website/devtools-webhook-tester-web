// Browser workflow tests: gets Chromium when it is missing, then runs Playwright. Part of `npm test`, so CI runs it.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const cli = join(
  dirname(createRequire(import.meta.url).resolve("@playwright/test/package.json")),
  "cli.js",
);
let running;
let stopped = false;
// Stopping this script (the time limit in tests/browser-workflows.test.ts does) stops Playwright too.
// Playwright runs in a process group of its own, so a signal to our whole group reaches it only through here.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    stopped = true;
    running?.kill("SIGINT"); // the one signal on which Playwright also stops the site it started
  });
function playwright(...args) {
  if (stopped) return Promise.resolve(1);
  // Other projects on the machine keep their browsers in the shared cache.
  running = spawn(process.execPath, [cli, ...args], {
    stdio: "inherit",
    detached: true,
    env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: "1" },
  });
  return new Promise((resolve) => {
    running.on("error", () => resolve(1));
    running.on("exit", (code) => resolve(stopped ? 1 : (code ?? 1)));
  });
}
const installed = await playwright("install", "--only-shell", "chromium");
if (installed !== 0) process.exit(installed);
process.exit(
  await playwright("test", "--config", "e2e/playwright.config.ts", ...process.argv.slice(2)),
);
