import { expect, test, type APIResponse } from "@playwright/test";
import Ajv from "ajv";
import { send } from "../http";
import schema from "./answers.schema.json";

// What callers read. A change to a shape fails here until answers.schema.json says so.
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true }).addSchema(schema);

function check(value: unknown, name: keyof typeof schema.definitions) {
  const valid = ajv.validate(`answers#/definitions/${name}`, value);
  expect(valid, `${name}: ${ajv.errorsText()} in ${JSON.stringify(value).slice(0, 500)}`).toBe(true);
}

async function matches(response: APIResponse, name: keyof typeof schema.definitions) {
  const body = await response.json();
  check(body, name);
  return body;
}

const call = (method: string, params?: object) => ({ jsonrpc: "2.0", id: 1, method, params });

test("what a sender and the page read back keeps its shape", async ({ request }) => {
  const hook = `contract-${Date.now()}`;
  await matches(await request.post(`/api/hook/${hook}`, { data: { a: 1 } }), "capture");
  const queue = await matches(await request.get(`/api/hook/${hook}/requests`), "queue");
  expect(queue.requests).toHaveLength(1);
  await matches(await send(request, "/api/mcp", call("tools/call", { name: "list_requests", arguments: { hookId: hook } })), "list");
  const args = { hookId: hook, requestId: queue.requests[0].id };
  await matches(await send(request, "/api/mcp", call("tools/call", { name: "get_request", arguments: args })), "one");
  await matches(await request.delete(`/api/hook/${hook}/requests`), "cleared");
  await matches(await request.post("/api/hook/not%20an%20id"), "refused");
});

test("the MCP answers and errors keep their shapes", async ({ request }) => {
  await matches(await send(request, "/api/mcp", call("initialize")), "initialize");
  await matches(await send(request, "/api/mcp", call("tools/list")), "toolList");
  for (const body of ["{", "7", call("nope"), call("tools/call", { name: "nope" }), call("tools/call", { name: "list_requests" })]) {
    await matches(await send(request, "/api/mcp", body), "failure");
  }
});

test("a notification gets 202 and no body, and null arguments are not a parse error", async ({ request }) => {
  for (const method of ["notifications/initialized", "tools/list"]) {
    const response = await send(request, "/api/mcp", { jsonrpc: "2.0", method });
    expect(response.status(), method).toBe(202);
    expect(await response.text(), method).toBe("");
  }
  const reply = await (await send(request, "/api/mcp", call("tools/call", { name: "list_requests", arguments: null }))).json();
  expect(reply.error?.code ?? 0).not.toBe(-32700);
  await matches(await send(request, "/api/mcp", "null"), "failure");
});
