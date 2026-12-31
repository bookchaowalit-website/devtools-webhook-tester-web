# Webhook Tester

A temporary capture address for debugging webhooks. Open the page to get a hook URL, point a sender at it (or press
"Send test"), and read each request's method, time, headers and body. Requests live in server memory only.

Live: https://webhook-tester.bookchaowalit.com (deployed by Vercel Git on push to `main`, see `PRODUCT.md`).

## What it does not do

- No replay, response mocking or signature verification. No accounts, no durable storage, no real-time push (the
  page polls every 2.5 s).
- Captured requests can be dropped after an hour without access, when 200 newer queues push them out, on a cold start, or on a different server instance.

## How capture works

- `GET|POST|PUT|PATCH|DELETE /api/hook/<id>` stores the request. `<id>` must be 1-64 letters, digits, `-` or `_`
  (the page uses a UUID kept in `localStorage`); anything else gets HTTP 400.
- Credential headers (Authorization, Cookie, API-key or other `...-key`, token, secret, session ...; not
  `Idempotency-Key`) are stored as `[redacted]`; known sender IP headers and every `x-vercel-*` header are dropped (`lib/redact-headers.ts`).
- Limits (`lib/webhook-store.ts`): 50 requests per hook, 200 hooks, 1 hour idle expiry, bodies cut to the first 65,536
  characters (UTF-16 code units, one fewer rather than half an emoji; the answer then says `"truncated": true`).
- `GET /api/hook/<id>/requests` lists them; `DELETE` clears them. A JSON body `{"ids": [...]}` clears only those
  requests: the page sends the ids it had on screen when Clear queue was pressed, so Clear can be undone for 6 s
  without losing requests that arrive meanwhile (even in the same millisecond). Only an empty body clears the whole queue; a
  whitespace-only body, bad JSON, an empty or non-string id list, more than 200 ids (the page sends larger clears in
  batches), or the old `?upTo=` parameter is refused with 400 and clears nothing. A body over 64 KiB gets 413 and clears nothing. Anyone with the hook URL can read the queue.

## MCP endpoint

`POST /api/mcp` (JSON-RPC 2.0, the request `id` is echoed): `initialize`, `tools/list`, and `tools/call` with
`list_requests` (`hookId`) and `get_request` (`hookId`, `requestId`) over the same store. Unknown tools and methods
return JSON-RPC errors.

## Run

```bash
npm ci
npm run dev
```

## Checks

```bash
npm test           # Vitest: header redaction, store limits, capture + MCP routes, page helpers and render, Sentry scrubbing
npm run lint
npm run typecheck
npm run build
```

CI (`.github/workflows/ci.yml`) runs the shared Node workflow (with a line-coverage gate) and the shared security
scan on every push and PR to `main`.

## Code map

- `lib/webhook-store.ts`: in-memory store with the limits above. `lib/redact-headers.ts`: header redaction.
- `lib/webhook-view.ts`: hook id persistence and payload/header display helpers used by `app/page.tsx`.
- `app/api/hook/[id]/route.ts`, `app/api/hook/[id]/requests/route.ts`, `app/api/mcp/route.ts`: the routes above.
- `lib/sentry.ts` + `instrumentation*.ts`: error reporting to Sentry, errors only; request data, breadcrumbs, extra
  context and stack frame variables are stripped so captured payloads never reach Sentry. Off when
  `NEXT_PUBLIC_SENTRY_DSN` is unset.
- `app/app-shell.css` + `components/app-shell.tsx`: the shared App shell (copied in, see `APP-SHELL.md`); page styles in
  `app/globals.css`. `/more-projects` is a permanent redirect to https://bookchaowalit.com/.

## License

MIT
