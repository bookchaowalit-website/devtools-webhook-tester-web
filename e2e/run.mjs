// Browser workflow tests: gets Chromium when it is missing, then runs Playwright. Part of `npm test`, so CI runs it.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const cli = join(
  dirname(createRequire(import.meta.url).resolve("@playwright/test/package.json")),
  "cli.js",
);
// Ends Playwright and all it started, by process group: the site has a group of its own, and a group signal also
// reaches a process that starts while this runs. (Nothing can tidy up after a SIGKILL of this script itself.)
function killTree(root) {
  const rows = spawnSync("ps", ["-eo", "pid=,ppid=,pgid="], { encoding: "utf8" }).stdout ?? "";
  const all = rows.trim().split("\n").map((row) => row.trim().split(/\s+/).map(Number));
  const tree = [root];
  for (const pid of tree) for (const [child, parent] of all) if (parent === pid) tree.push(child);
  // Playwright leads its own group, so that one is known even where `ps` is missing.
  const groups = new Set([root]);
  for (const [pid, , group] of all) if (tree.includes(pid)) groups.add(group);
  for (const group of groups) {
    try {
      process.kill(-group, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}
let running;
let stopped = false;
// Stopping this script (the time limit in tests/browser-workflows.test.ts does) stops Playwright too.
// Playwright runs in a process group of its own, so a signal to our whole group reaches it only through here.
// On Windows it stays on our console: Ctrl+C reaches it there, and a kill() would end it before it cleans up.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    stopped = true;
    if (!running || process.platform === "win32") return;
    running.kill("SIGINT"); // the one signal on which Playwright also stops the site it started
    // A Playwright that hangs cannot tidy up: after ten seconds everything it started is ended.
    setTimeout(() => killTree(running.pid), 10_000).unref();
  });
function playwright(...args) {
  if (stopped) return Promise.resolve(1);
  // Other projects on the machine keep their browsers in the shared cache.
  running = spawn(process.execPath, [cli, ...args], {
    stdio: "inherit",
    detached: process.platform !== "win32",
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
