import { test as base, expect, type Page } from "@playwright/test";

/**
 * Collects what a visitor would feel as broken; `check` fails the test on any of it.
 * With `aborting`, a test aborts webhook API requests on purpose: only the browser's report of those is excused.
 */
export async function watch(page: Page, baseURL: string, aborting = false) {
  const problems: string[] = [];
  // Statistics scripts exist only on Vercel.
  await page.route(/\/_vercel\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: "" }),
  );
  page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const aborted =
      message.text() === "Failed to load resource: net::ERR_FAILED" &&
      message.location().url.startsWith(`${baseURL}/api/hook/`);
    if (aborting && aborted) return;
    problems.push(`console: ${message.text()}`);
  });
  // A request that never got an answer. ERR_ABORTED is the browser dropping one itself, e.g. on leaving the page.
  page.on("requestfailed", (request) => {
    const why = request.failure()?.errorText ?? "";
    if (aborting && why === "net::ERR_FAILED" && request.url().startsWith(`${baseURL}/api/hook/`))
      return;
    if (request.url().startsWith(baseURL) && !why.includes("ERR_ABORTED"))
      problems.push(`${why} ${request.url()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && response.url().startsWith(baseURL))
      problems.push(`${response.status()} ${response.url()}`);
  });
  return async function check() {
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, "the page scrolls sideways").toBeLessThanOrEqual(1);
    expect(problems).toEqual([]);
  };
}

/** Opens a page and waits until React has taken over its controls: input before that is lost. */
export async function open(page: Page, path = "/") {
  await page.goto(path);
  await ready(page);
}
export async function ready(page: Page) {
  await page.waitForFunction(() => {
    const controls = [...document.querySelectorAll("button, input, select, textarea")];
    return controls.every((control) =>
      Object.keys(control).some((key) => key.startsWith("__reactProps")),
    );
  });
}

// Every test also fails on an uncaught error, a console error, a failed request to this app, or sideways scrolling.
// `test.use({ outage: true })` is for tests that abort webhook API requests on purpose.
export const test = base.extend<{ outage: boolean; clean: void }>({
  outage: [false, { option: true }],
  clean: [
    async ({ page, baseURL, outage }, use) => {
      const check = await watch(page, baseURL!, outage);
      await use();
      await check();
    },
    { auto: true },
  ],
});
export { expect };
