# Requirements and acceptance criteria: devtools-webhook-tester-web

What this app must do, and how to see that it does. Taken on 2026-12-31 from `PRODUCT.md` and from the behaviour that the
code and tests already hold; it adds no new promise. A named test checks the main part of its criterion, not every word of it. What the app is, for whom and what it must not claim: `PRODUCT.md`.

## Acceptance criteria

### AC-01 Get an address and test it

- **Given / when:** A visitor opens `/` and presses Send test.
- **Then:** The page shows a capture address with a copy button, and the test request appears in the queue. The address and queue are still there after a reload while the server keeps them. A sample shown before that is labelled as not captured.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "send test, read it, and the queue survives a reload"
  - `tests/home-interaction.test.tsx`: "copies the address, and explains when the browser blocks copying"
  - `tests/home-interaction.test.tsx`: "shows a labelled sample in the queue and the detail pane when nothing was captured"

### AC-02 See what arrived

- **Given / when:** A sender calls the capture address.
- **Then:** The new request shows at the top with its method, headers and body. JSON is laid out, other text is shown as it is, and an empty or whitespace-only body is shown as empty.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "a real sender's request shows method, headers and body, with credentials redacted"
  - `tests/webhook-view.test.ts`: "pretty-prints JSON and marks it as JSON"
  - `tests/webhook-view.test.ts`: "shows non-JSON text as-is and labels an empty body"
- **Not caught by a test:** capture by GET and PATCH. Send one by hand.

### AC-03 Credentials are not stored

- **Given / when:** A request carries authorization, cookie, API key or token headers, or proxy headers with the sender's IP.
- **Then:** Credential headers whose names match the rules in `lib/redact-headers.ts` are stored as `[redacted]`. The sender IP headers named in `lib/redact-headers.ts` and `x-vercel-*` headers are not stored. The body is not searched for secrets.
- **Checked by:**
  - `tests/hook-capture.test.ts`: "never stores credential header values"
  - `tests/hook-capture.test.ts`: "redacts headers named as a key, whatever comes before it"
  - `tests/hook-capture.test.ts`: "does not store the sender's IP address"
  - `tests/hook-capture.test.ts`: "drops hosting-platform internals the sender never sent"
- **Not caught by a test:** a credential under a header name that the rules in `lib/redact-headers.ts` do not match.

### AC-04 Limits of the store

- **Given / when:** Many or large requests arrive, or a queue is left alone.
- **Then:** A queue keeps the newest 50 requests. A long body is cut at 65,536 UTF-16 code units, one fewer when that would split an emoji, and marked. A queue not read or written for over an hour is dropped when the next request is captured. The store holds at most 200 queues; the longest untouched is dropped for a new one. It is in one server's memory and is not durable.
- **Checked by:**
  - `tests/webhook-store.test.ts`: "keeps the newest requests first and caps each hook"
  - `tests/webhook-store.test.ts`: "truncates an oversized body instead of holding it all in memory"
  - `tests/webhook-store.test.ts`: "never cuts an emoji in half"
  - `tests/webhook-store.test.ts`: "never holds more than the cap of hooks, dropping the longest untouched and keeping the new one"
  - `tests/webhook-store.test.ts`: "forgets a hook after an hour without access"
  - `e2e/hook.e2e.ts`: "a body over 64 KiB is cut and says so"

### AC-05 Bad requests

- **Given / when:** A hook id is invalid, or a clear request is malformed, too large or cut off.
- **Then:** The capture route refuses an invalid id with 400 and stores nothing. A bad clear gets 400 or 413 and nothing is cleared.
- **Checked by:**
  - `tests/webhook-store.test.ts`: "rejects an invalid hook id without storing anything"
  - `tests/hook-capture.test.ts`: "refuses %s %s with 400 and clears nothing"
  - `tests/hook-capture.test.ts`: "refuses a body over 64 KiB with 413, by Content-Length or while streaming, and clears nothing"
  - `tests/hook-capture.test.ts`: "never clears the queue when the body read is aborted, errors, or comes up short of Content-Length"

### AC-06 Clear with Undo

- **Given / when:** A user presses Clear queue.
- **Then:** The listed requests are hidden at once. Undo brings them back within 6 s, or longer while the message has focus; otherwise, or when the page is left, they are deleted on the server. Requests that arrive meanwhile are kept, but if they push the queue past 50, hidden ones are lost.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "Clear queue can be undone, and otherwise really clears"
  - `tests/home-interaction.test.tsx`: "clears on the server after the Undo window, keeping requests that arrived meanwhile"
- **Not caught by a test:** the cases listed under Known limits in `PRODUCT.md`.

### AC-07 Server failure

- **Given / when:** The server cannot be reached or refuses a clear.
- **Then:** When reading the queue fails, the page says it is retrying and keeps what it has. A failed test send is said. A refused clear brings the requests back with a note to press Clear queue again.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "a failing server is reported readably and the queue comes back"
  - `tests/home-interaction.test.tsx`: "a refused clear brings the requests back and says so where it can be seen"

### AC-08 Storage blocked or damaged

- **Given / when:** The browser blocks storage, or the saved id is damaged.
- **Then:** A valid address is still made. With storage blocked the tab keeps the same address across a reload, without a cookie.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "a browser that blocks storage keeps one address across reloads and in-page links"
  - `e2e/hook.e2e.ts`: "when storage works again, the tab keeps the address it had"
  - `e2e/hook.e2e.ts`: "a damaged saved address is replaced by a valid one"

### AC-09 The address is the only key

- **Given / when:** Someone who knows a hook id calls the queue routes or `/api/mcp`.
- **Then:** They can read that queue, and the queue route can also clear it; there is no login. The MCP tools only list and read, and give an error for a bad id or an unknown tool.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "the capture API refuses bad ids and bad clears, and the MCP tools read the queue"
  - `tests/mcp.test.ts`: "list_requests returns what the hook captured"
  - `tests/mcp.test.ts`: "rejects a missing or invalid hookId"
  - `tests/mcp.test.ts`: "rejects an unknown tool instead of pretending to call it"

### AC-10 Unknown address

- **Given / when:** A visitor opens an address that does not exist.
- **Then:** The answer is a 404 page with a heading.
- **Checked by:**
  - `e2e/hook.e2e.ts`: "security headers, and a real 404 page"
- **Not caught by a test:** the link back to the app on that page.

### AC-11 Error reports

- **Given / when:** Something fails in the browser or on the server.
- **Then:** With no Sentry address nothing is sent. User, request data, breadcrumbs and extra context are removed from each error, and query strings of addresses in its text are cut. Free text is not searched for personal data. The SDK's own session and delivery reports do not pass this filter.
- **Checked by:**
  - `tests/sentry.test.ts`: "Sentry stays disabled when no DSN is configured"
  - `tests/sentry.test.ts`: "scrubEvent drops request data, user, breadcrumbs and extra context"
  - `tests/sentry.test.ts`: "scrubEvent drops a captured webhook payload and its headers wherever Sentry would carry them"
  - `tests/sentry.test.ts`: "strips query strings from URLs in the exception message, frames and debug images"

### AC-12 Keyboard

- **Given / when:** A user clears the queue with the keyboard.
- **Then:** Focus moves to Undo and the message stays while it has focus. Escape deletes at once and moves focus to the queue heading.
- **Checked by:**
  - `tests/home-interaction.test.tsx`: "keyboard remove focuses Undo; the toast stays while focused, Escape clears now and returns to the queue"
  - `e2e/hook.e2e.ts`: "Clear queue can be undone, and otherwise really clears"
- **Not caught by a test:** the Tab order, and selecting a request with the keyboard.

## Done when

1. `npm run lint`, `npm run typecheck` and `npm test` pass, and so does CI on the pull request.
2. Every criterion above still holds. A change of behaviour changes its criterion and its test in the same pull request.
3. After the merge the live address in `PRODUCT.md` answers 200 and shows the change.
