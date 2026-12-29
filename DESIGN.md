# Webhook tester — Design

## Identity (2026-12-11): a post office

**One line:** a telegraph and post office desk — deep navy and signal orange, the capture address on an
airmail-striped slip, and every incoming request an envelope with a postmark.

- **Fonts** (`app/fonts.ts`, files in `public/fonts`): Barlow Condensed 600/700 for headings, the brand, buttons and
  postmarks; Barlow 400/500/600 for reading text; Courier Prime 400/700 (a typewriter mono) for the address,
  request ids, times and payloads.
- **Palette** (tokens at the end of `app/globals.css`, re-pointing the App shell's `--as-*`; WCAG light / dark):
  page `#ffffff` / `#0b1426`, sheets `#f1f4f9` / `#13203a`, envelopes `#ffffff` / `#172744`; navy ink `#0f1e36` /
  `#eef2f8` (16.7 / 16.4); muted `#4a5873` / `#a9b4c8` (7.2 / 8.8 on the page, 6.1 / 7.0 on the selected tint);
  signal orange text `#b23c0a` / `#ff9a5c` (5.9 / 8.8 on the page, 5.0 / 7.0 on the selected tint `#fde9dc` /
  `#3a2414`); white on the signal button `#c2410c` 5.2 (hover `#9a3412` 7.3); danger `#b42318` / `#ff8a7a` 6.6 / 8.0;
  control edges `#6b7a93` / `#6f81a3` ≥ 3.9. Top band `#0f1e36` / `#060c18`: brand 16.7, tagline 10.4, link `#ffb27f` 9.5.
- **Shapes:** square stamp-like corners (2–4px) instead of pills; no soft shadows; a 4px signal rule under the band.
- **Signature:** captured requests are envelopes — CSS-drawn flap lines and a round, slightly tilted double-ring
  postmark holding the method and arrival time; the selected one is "opened" (flap gone, signal tint and edge).
  The capture address sits on an airmail border of signal and navy stripes. Reduced motion: the postmark is not
  tilted. Forced colors: stripes and rings fall back to CanvasText edges.

## Structure

Since 2026-11-19 the page uses the shared **App shell** (`APP-SHELL.md`, light and dark; tokens re-pointed as above):
top bar, capture address card (full address wraps, one tap selects it; Send test is the one filled button), the
incoming queue beside the request sheet (stacked on phones, with a Go to queue link), a status dot tied to the
last poll, and Clear queue with a 6 s Undo toast instead of an instant delete.

The notes below describe the earlier "Intake" look and are kept for history.

# Intake — Design direction

## Product surface

Webhook Tester creates a temporary capture URL, receives supported HTTP methods, polls the in-memory request queue, and exposes headers and body for inspection. The user needs to see receipt and payload detail quickly; durability is explicitly out of scope.

## Visual world

- **Seed:** \`c040e4af\`, assigned direction index \`5\` (\`operate\`)
- **World:** a registered-mail intake room: the capture URL is the address slip, incoming requests are envelopes in a queue, and the selected payload is opened on an inspection sheet.
- **Palette:** paper \`#f4eddf\`, night ink \`#17252d\`, postal blue \`#326b83\`, receipt red \`#bd4f3e\`, and soft ruled line \`#c6bca9\`.
- **Typography:** Barlow Condensed gives the operational desk its compact voice; Roboto Mono is reserved for URLs, methods, timestamps, and payloads.
- **Composition:** address first, queue beside inspection. The empty queue is a clear open desk, not a placeholder card. Request detail uses full-width code sheets rather than decorative panels.
- **Interaction:** copy address, send a test envelope, select a request, inspect headers/payload, and clear the temporary queue.
- **Responsive:** the address actions wrap before the URL becomes unreadable; queue and inspection stack on small screens.

