import { expect, test } from "@playwright/test";
import { send } from "../http";

// A sender, the page's data route and the MCP tool all work on the same queue of the running server.
test("what a sender posts is read by the page and by MCP, and is gone for both after it is cleared", async ({ request }) => {
  const hook = `flow-${Date.now()}`;
  const listed = async () =>
    (await (await send(request, "/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_requests", arguments: { hookId: hook } } })).json()).result.requests;
  for (const [method, data] of [["POST", "first"], ["PUT", "second ✓ ไทย"]]) {
    expect((await request.fetch(`/api/hook/${hook}`, { method, data: Buffer.from(data), headers: { "content-type": "text/plain" } })).status()).toBe(200);
  }
  const queue = (await (await request.get(`/api/hook/${hook}/requests`)).json()).requests;
  expect(queue.map((entry: { method: string; body: string }) => `${entry.method} ${entry.body}`)).toEqual(["PUT second ✓ ไทย", "POST first"]);
  expect(await listed()).toEqual(queue);

  await request.delete(`/api/hook/${hook}/requests`, { data: { ids: [queue[1].id] } });
  expect((await listed()).map((entry: { body: string }) => entry.body)).toEqual(["second ✓ ไทย"]);
  await request.delete(`/api/hook/${hook}/requests`);
  expect(await listed()).toEqual([]);
  expect((await (await request.get(`/api/hook/${hook}/requests`)).json()).requests).toEqual([]);
});
