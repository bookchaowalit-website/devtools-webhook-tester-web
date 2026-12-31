import { expect, open, ready, test } from "./fixtures";
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

const queue = (page: Page) => page.getByRole("list", { name: "Captured requests" });
/** The address the page saved for this browser; waits until it has been saved. */
async function hookIdOf(page: Page) {
  const read = () => page.evaluate(() => localStorage.getItem("webhook-tester-hook-id"));
  await expect.poll(read).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  return (await read())!;
}

test("send test, read it, and the queue survives a reload", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Nothing captured yet")).toBeVisible();
  await expect(page.getByLabel("Sample request, not a capture")).toBeVisible();
  await expect(page.locator(".wh-url")).toContainText("/api/hook/");
  const address = await page.locator(".wh-url").innerText();

  await page.getByRole("button", { name: "Send test" }).click();
  await expect(queue(page).getByRole("button")).toHaveCount(1);
  await expect(page.getByLabel("Sample request, not a capture")).toBeHidden();
  const detail = page.locator(".wh-sheet");
  await expect(detail).toContainText("POST");
  await expect(detail).toContainText("x-test-source: webhook-tester-ui");
  await expect(detail).toContainText('"event": "test.ping"');
  await expect(page.locator(".wh-jump")).toContainText("Go to queue (1)");

  await page.reload();
  await ready(page);
  await expect(page.locator(".wh-url")).toHaveText(address);
  await expect(queue(page).getByRole("button")).toHaveCount(1);
});

test("a real sender's request shows method, headers and body, with credentials redacted", async ({
  page,
  request,
}) => {
  await open(page);
  const id = await hookIdOf(page);
  const sent = await request.put(`/api/hook/${id}`, {
    headers: {
      authorization: "Bearer sk_live_SECRET",
      cookie: "sid=abc",
      "x-api-key": "k-123",
      "x-forwarded-for": "203.0.113.9",
      "x-github-event": "push",
      "content-type": "text/plain",
    },
    data: "plain text ✓ ไทย",
  });
  expect(sent.status()).toBe(200);
  const first = queue(page).getByRole("button").first();
  await expect(first).toContainText("PUT");
  const detail = page.locator(".wh-sheet");
  await expect(detail).toContainText("x-github-event: push");
  await expect(detail).toContainText("authorization: [redacted]");
  await expect(detail).toContainText("x-api-key: [redacted]");
  await expect(detail).toContainText("cookie: [redacted]");
  await expect(detail).toContainText("plain text ✓ ไทย");
  await expect(detail).toContainText("Text");
  await expect(detail).not.toContainText("sk_live_SECRET");
  await expect(detail).not.toContainText("sid=abc");
  await expect(detail).not.toContainText("203.0.113.9");

  // Newest first; an empty body is said plainly; a second request is selectable.
  await request.post(`/api/hook/${id}`);
  await expect(queue(page).getByRole("button")).toHaveCount(2);
  await expect(page.locator(".wh-sheet")).toContainText("(empty payload)");
  await queue(page).getByRole("button").nth(1).click();
  await expect(page.locator(".wh-sheet")).toContainText("plain text ✓ ไทย");
});

test("a body over 64 KiB is cut and says so", async ({ page, request }) => {
  await open(page);
  const id = await hookIdOf(page);
  const sent = await request.post(`/api/hook/${id}`, { data: "x".repeat(70_000) });
  expect(await sent.json()).toMatchObject({ captured: true, truncated: true });
  await expect(page.getByText("Cut at 65,536 characters")).toBeVisible();
});

test("Clear queue can be undone, and otherwise really clears", async ({ page, request }) => {
  await open(page);
  const id = await hookIdOf(page);
  for (const n of [1, 2, 3]) await request.post(`/api/hook/${id}`, { data: { n } });
  await expect(queue(page).getByRole("button")).toHaveCount(3);

  await page.getByRole("button", { name: "Clear queue" }).click();
  await expect(page.getByRole("group", { name: "Undo clear" })).toContainText("Cleared 3 requests");
  await expect(page.getByText("0 captured")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear queue" })).toBeDisabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(queue(page).getByRole("button")).toHaveCount(3);

  // Keyboard only: Clear, then Escape keeps the clear and closes the toast.
  await page.getByRole("button", { name: "Clear queue" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  const deleted = page.waitForResponse(
    (response) => response.request().method() === "DELETE" && response.url().includes(id),
  );
  await page.keyboard.press("Escape");
  expect((await deleted).status()).toBe(200);
  await expect(page.getByText("Nothing captured yet")).toBeVisible();
  const after = await request.get(`/api/hook/${id}/requests`);
  expect((await after.json()).requests).toEqual([]);
  await page.reload();
  await ready(page);
  await expect(page.getByText("Nothing captured yet")).toBeVisible();
});

test.describe("server outage", () => {
  test.use({ outage: true });
  test("a failing server is reported readably and the queue comes back", async ({ page }) => {
    await open(page);
    await expect(page.getByText("Listening")).toBeVisible();
    await page.getByRole("button", { name: "Send test" }).click();
    await expect(queue(page).getByRole("button")).toHaveCount(1);

    await page.route("**/api/hook/**", (route) => route.abort());
    await expect(page.getByText("Can't reach the server, retrying")).toBeVisible();
    await expect(queue(page).getByRole("button")).toHaveCount(1);
    await page.getByRole("button", { name: "Send test" }).click();
    await expect(
      page.getByText("The test request did not reach the server. Try again."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Clear queue" }).click();
    await page.getByRole("button", { name: "Undo" }).focus();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("alert").filter({ hasText: "The queue was not cleared on the server" }),
    ).toBeVisible();
    await expect(queue(page).getByRole("button")).toHaveCount(1);

    await page.unroute("**/api/hook/**");
    await expect(page.getByText("Listening")).toBeVisible();
  });
});

const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
  });
const historyId = (page: Page) =>
  page.evaluate(() => history.state?.["webhook-tester-hook-id"] ?? null);

test("a browser that blocks storage keeps one address across reloads and in-page links", async ({
  page,
}) => {
  await blockStorage(page);
  await open(page);
  await expect(page.locator(".wh-url")).toContainText("/api/hook/");
  await expect(page.getByRole("button", { name: "Send test" })).toBeEnabled();
  const address = await page.locator(".wh-url").innerText();
  await page.getByRole("button", { name: "Send test" }).click();
  await expect(queue(page).getByRole("button")).toHaveCount(1);
  await page.reload();
  await ready(page);
  await expect(page.locator(".wh-url")).toHaveText(address);
  await expect(queue(page).getByRole("button")).toHaveCount(1);
  // An in-page link makes a new history entry; a reload there keeps the address too.
  await page.locator(".as-skip").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  // `hashchange` comes after the URL has changed.
  await expect.poll(() => historyId(page)).toBeTruthy();
  await page.reload();
  await ready(page);
  await expect(page.locator(".wh-url")).toHaveText(address);
  // No cookie: one could be set by another site on the parent domain, which could then read the captures.
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => window.name)).toBe("");
});

test("when storage works again, the tab keeps the address it had", async ({ page }) => {
  // Blocked until the test names the window; the name lasts across the reload.
  await page.addInitScript(() => {
    if (window.name === "storage-works") return;
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
  });
  await open(page);
  await expect(page.locator(".wh-url")).toContainText("/api/hook/");
  const address = await page.locator(".wh-url").innerText();
  await page.evaluate(() => {
    window.name = "storage-works";
  });
  await page.reload();
  await ready(page);
  await expect(page.locator(".wh-url")).toHaveText(address);
  expect(address).toContain(await hookIdOf(page));
});

test("a plain-http address, without crypto.randomUUID, gets an address too", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined });
  });
  await blockStorage(page);
  await open(page);
  await expect(page.locator(".wh-url")).toContainText(/\/api\/hook\/[0-9a-f]{32}$/);
});

for (const blocked of [false, true]) {
  test(`Back and Forward over an in-page link do not reload the page${blocked ? " (history holds the address)" : ""}`, async ({
    page,
  }) => {
    if (blocked) await blockStorage(page);
    await open(page);
    await expect(page.locator(".wh-url")).toContainText("/api/hook/");
    await page.evaluate(() => Object.assign(window, { samePage: true }));
    await page.locator(".as-skip").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    // With working storage the id is not copied into the history.
    if (blocked) await expect.poll(() => historyId(page)).toBeTruthy();
    else expect(await historyId(page)).toBeNull();
    await page.goBack();
    await page.goForward();
    await expect(page).toHaveURL(/#main$/);
    // A reload would start a moment after the navigation, so give it time to happen.
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => "samePage" in window)).toBe(true);
  });
}

test("a damaged saved address is replaced by a valid one", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("webhook-tester-hook-id", "../../bad id"));
  await open(page);
  const id = await hookIdOf(page);
  expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
});

test("the capture API refuses bad ids and bad clears, and the MCP tools read the queue", async ({
  request,
}, testInfo) => {
  const bad = await request.post("/api/hook/not%20valid!");
  expect(bad.status()).toBe(400);
  const id = `e2e-${testInfo.project.name}-${randomUUID()}`;
  const stored = await request.post(`/api/hook/${id}`, { data: { a: 1 } });
  expect(stored.status()).toBe(200);
  const listed = (await (await request.get(`/api/hook/${id}/requests`)).json()).requests;
  expect(listed).toHaveLength(1);

  for (const data of ["not json", '{"ids":[]}', '{"ids":[1]}', " "]) {
    const refused = await request.delete(`/api/hook/${id}/requests`, {
      data,
      headers: { "content-type": "application/json" },
    });
    expect(refused.status(), String(data)).toBe(400);
  }
  expect((await request.delete(`/api/hook/${id}/requests?upTo=1`)).status()).toBe(400);
  expect((await (await request.get(`/api/hook/${id}/requests`)).json()).requests).toHaveLength(1);

  const rpc = (method: string, params?: unknown) =>
    request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 7, method, params } });
  const list = await (
    await rpc("tools/call", { name: "list_requests", arguments: { hookId: id } })
  ).json();
  expect(list.result.requests[0].id).toBe(listed[0].id);
  const one = await (
    await rpc("tools/call", {
      name: "get_request",
      arguments: { hookId: id, requestId: listed[0].id },
    })
  ).json();
  expect(one.result.request.body).toBe('{"a":1}');
  const missing = await (
    await rpc("tools/call", { name: "get_request", arguments: { hookId: id, requestId: "nope" } })
  ).json();
  expect(missing.error.message).toContain("No captured request");

  expect((await request.delete(`/api/hook/${id}/requests`)).status()).toBe(200);
  expect((await (await request.get(`/api/hook/${id}/requests`)).json()).requests).toEqual([]);
});

test("security headers, and a real 404 page", async ({ request }) => {
  const home = await request.get("/");
  expect(home.headers()).toMatchObject({
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
  expect(home.headers()["content-security-policy"]).toContain("frame-ancestors");
  const missing = await request.get("/no-such-page");
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("<h1");
});
