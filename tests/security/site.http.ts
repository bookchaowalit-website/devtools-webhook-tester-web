import { expect, test } from "@playwright/test";
import { open, watch } from "../../e2e/fixtures";
import { send } from "../http";

const FRAME = "frame-ancestors 'self' https://bookchaowalit.com https://*.bookchaowalit.com";

test("pages, data routes, files and the 404 page all carry the security headers", async ({ request }) => {
  for (const path of ["/", "/api/hook/x/requests", "/fonts/nothing.woff2", "/no-such-page"]) {
    expect((await request.get(path)).headers(), path).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": FRAME,
    });
  }
});

test("no address on this site can be used to send a visitor somewhere else", async ({ request, baseURL }) => {
  const own = [new URL(baseURL!).host, "bookchaowalit.com"];
  const tries = [
    "/more-projects?next=https://evil.example",
    "/more-projects?url=//evil.example",
    "//evil.example/",
    "/%2F%2Fevil.example/",
    "/%5Cevil.example/",
  ];
  for (const path of tries) {
    const response = await request.get(`${baseURL}${path}`, { maxRedirects: 0 });
    const location = response.headers()["location"];
    if (location) expect(own, `${path} -> ${location}`).toContain(new URL(location, baseURL).host);
  }
});

test("the server's own files are not served", async ({ request }) => {
  for (const path of ["/.env", "/.env.local", "/package.json", "/.next/BUILD_ID", "/next.config.ts"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("markup sent to the MCP route comes back as data, not as a page", async ({ request }) => {
  const script = "<script>alert(1)</script>";
  const response = await send(request, "/api/mcp", { jsonrpc: "2.0", id: script, method: script });
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
});

test("credentials a sender sends are redacted before anyone can read them back", async ({ request }) => {
  const hook = `redact-${Date.now()}`;
  await request.post(`/api/hook/${hook}`, {
    headers: { authorization: "Bearer made-up-value", cookie: "sid=made-up-value", "x-api-key": "made-up-value", "x-forwarded-for": "203.0.113.9" },
    data: "hello",
  });
  const page = await (await request.get(`/api/hook/${hook}/requests`)).text();
  const mcp = await (await send(request, "/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_requests", arguments: { hookId: hook } } })).text();
  for (const read of [page, mcp]) {
    expect(read).toContain("[redacted]");
    expect(read).not.toContain("made-up-value");
    expect(read).not.toContain("203.0.113.9");
  }
});

test("one hook never shows or clears another hook's requests", async ({ request }) => {
  const mine = `mine-${Date.now()}`;
  const theirs = `theirs-${Date.now()}`;
  await request.post(`/api/hook/${theirs}`, { data: "their data" });
  const theirId = (await (await request.get(`/api/hook/${theirs}/requests`)).json()).requests[0].id;
  expect((await (await request.get(`/api/hook/${mine}/requests`)).json()).requests).toEqual([]);
  const peek = await send(request, "/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_request", arguments: { hookId: mine, requestId: theirId } } });
  expect(await peek.text()).not.toContain("their data");
  await request.delete(`/api/hook/${mine}/requests`, { data: { ids: [theirId] } });
  expect((await (await request.get(`/api/hook/${theirs}/requests`)).json()).requests).toHaveLength(1);
});

test("a hook id that is not a plain id is refused, and so is an oversized clear", async ({ request }) => {
  for (const id of ["a.b", "x".repeat(65), "%3Cscript%3E"]) {
    expect((await request.post(`/api/hook/${id}`, { data: "x" })).status(), id).toBe(400);
  }
  const big = await request.delete("/api/hook/big/requests", { data: { ids: ["x".repeat(70_000)] } });
  expect(big.status()).toBe(413);
});

test("markup in a captured body and header is shown as text and never runs", async ({ page, request, baseURL }) => {
  const check = await watch(page, baseURL!);
  const payload = '<img src=x onerror="window.pwned=1">';
  await open(page);
  const address = new URL(await page.locator(".wh-url").innerText()).pathname;
  await request.post(address, { headers: { "x-note": payload, "content-type": "text/html" }, data: Buffer.from(payload) });
  await page.getByRole("list", { name: "Captured requests" }).getByRole("button").first().click();
  await expect(page.locator(".wh-sheet")).toContainText(payload);
  expect(await page.evaluate(() => (window as { pwned?: number }).pwned)).toBeUndefined();
  await check();
});
