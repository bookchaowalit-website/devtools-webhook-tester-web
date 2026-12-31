import type { APIRequestContext } from "@playwright/test";

/** Sends the body as written (a Buffer), so broken JSON reaches the server as broken JSON. */
export function send(request: APIRequestContext, path: string, body: unknown) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return request.post(path, { data: Buffer.from(text), headers: { "content-type": "application/json" } });
}
