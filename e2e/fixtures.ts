import { test as base, expect, type Page } from "@playwright/test";

/**
 * Collects what a visitor would feel as broken; `check` fails the test on any of it.
 * With `failing`, a test makes requests fail on purpose: only those are excused, never an uncaught error.
 */
export async function watch(page: Page, baseURL: string, failing: () => boolean = () => false) {
  const problems: string[] = [];
  // Statistics scripts exist only on Vercel.
  await page.route(/\/_vercel\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: "" }),
  );
  page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (failing() && message.text().startsWith("Failed to load resource")) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (!failing() && response.status() >= 400 && response.url().startsWith(baseURL))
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
// `test.use({ outage: true })` is for tests that make requests fail on purpose.
export const test = base.extend<{ outage: boolean; clean: void }>({
  outage: [false, { option: true }],
  clean: [
    async ({ page, baseURL, outage }, use) => {
      const check = await watch(page, baseURL!, () => outage);
      await use();
      await check();
    },
    { auto: true },
  ],
});
export { expect };
