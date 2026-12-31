"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppFoot, AppTop, Pill } from "@/components/app-shell";
import { MAX_CLEAR_IDS } from "@/lib/webhook-store";
import { ensureHookId, formatHeaders, formatTime, makeHookId, parseRequestList, tabStore, tryPrettyJson } from "@/lib/webhook-view";

interface CapturedRequest {
  id: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  receivedAt: number;
  truncated?: boolean;
}

type Connection = "starting" | "live" | "error";

const SOURCE = "https://github.com/bookchaowalit-website/devtools-webhook-tester-web";
/** How long Undo stays on offer before the queue is cleared on the server. */
export const UNDO_MS = 6000;
const POLL_MS = 2500;

/**
 * Shown only while the queue holds no real request, so a first visit has something to read. It is a made-up
 * example: never stored, never sent, labelled "Sample" wherever it appears. The path is a placeholder, not the
 * visitor's address.
 */
const SAMPLE_REQUEST: CapturedRequest & { path: string } = {
  id: "sample",
  method: "POST",
  path: "/api/hook/<your-address>",
  headers: { "content-type": "application/json", "user-agent": "example-sender/1.0", "x-example-event": "sample.created" },
  body: JSON.stringify({ event: "sample.created", data: { id: "sample_123", amount: 1500, currency: "USD" } }, null, 2),
  receivedAt: 0,
};

const noSubscribe = () => () => {};
let cachedHookId: string | null = null;
/** True when storage cannot hold the id, so this tab's history does. */
let idInHistory = false;

function clientHookId() {
  if (cachedHookId) return cachedHookId;
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  // A browser that blocks storage (some private modes) still gets an address, kept in this tab's history so a reload
  // finds it. That entry wins over storage once storage works again.
  const tab = tabStore(window.history);
  // An address this tab made while storage was blocked stays this tab's, even when storage holds an older one.
  const made = ensureHookId({ getItem: tab.getItem, setItem: () => {} }, () => "");
  if (made) {
    ensureHookId(storage, () => made);
    idInHistory = true;
    return (cachedHookId = made);
  }
  cachedHookId = ensureHookId(storage, makeHookId);
  if (!cachedHookId) {
    idInHistory = true;
    cachedHookId = ensureHookId(tab, makeHookId) ?? makeHookId();
  }
  return cachedHookId;
}

/** Test hook: forget the cached id so the next mount reads storage again. */
export function resetHookIdCache() {
  cachedHookId = null;
  idInHistory = false;
}

const CONNECTION_TEXT: Record<Connection, { tone: "green" | "amber" | "grey"; text: string }> = {
  starting: { tone: "grey", text: "Connecting…" },
  live: { tone: "green", text: "Listening" },
  error: { tone: "amber", text: "Can't reach the server, retrying" },
};

export default function Home() {
  // Read from localStorage on the client only; the server snapshot is null, so hydration matches.
  const hookId = useSyncExternalStore(noSubscribe, clientHookId, () => null);
  const [requests, setRequests] = useState<CapturedRequest[]>([]);
  const [connection, setConnection] = useState<Connection>("starting");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  // While Undo is on offer, the requests listed when Clear was pressed (by id) are hidden but still on the server.
  // Every Clear inside the window joins one batch (ids add up), so one Undo brings all of them back.
  const [pendingClear, setPendingClear] = useState<{ ids: string[]; viaKeyboard: boolean } | null>(null);
  const pendingRef = useRef<{ hookId: string; ids: string[] } | null>(null);
  // A clear sent to the server and not answered yet: requests up to here stay hidden meanwhile.
  const [committingIds, setCommittingIds] = useState<string[]>([]);
  const [clearFailed, setClearFailed] = useState(false);
  const [toastFocused, setToastFocused] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const queueHeading = useRef<HTMLHeadingElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  // Where focus goes once the toast has closed and the queue has re-rendered.
  const focusAfterClose = useRef<"clear" | "queue" | null>(null);

  const refresh = useCallback(async (id: string) => {
    try {
      const response = await fetch("/api/hook/" + id + "/requests", { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      setRequests(parseRequestList<CapturedRequest>(await response.json()));
      setConnection("live");
    } catch {
      // Keep the current queue; the next polling tick retries.
      setConnection("error");
    }
  }, []);

  // An in-page link starts a history entry with no state: put the id there too, when history is what holds it.
  // The router's state goes with it, because Next.js reloads on Back or Forward to an entry that has state but not its own.
  useEffect(() => {
    if (!hookId || !idInHistory) return;
    const routerState = window.history.state;
    const keep = () => {
      if (!window.history.state) window.history.replaceState(routerState, "");
      ensureHookId(tabStore(window.history), () => hookId);
    };
    keep();
    window.addEventListener("hashchange", keep);
    return () => window.removeEventListener("hashchange", keep);
  }, [hookId]);

  useEffect(() => {
    if (!hookId) return;
    // First load on the next tick, then every 2.5 s; state is set only when a response arrives.
    const first = setTimeout(() => refresh(hookId), 0);
    const poll = setInterval(() => refresh(hookId), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [hookId, refresh]);

  // Sends the clear. The cleared requests stay hidden until the server answers: on success the queue is
  // reloaded, on failure they come back with a note to try again. `keepalive` lets the request finish when it
  // is sent while the page is being left.
  const commitClear = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending) return;
    const ids = new Set(pending.ids);
    setCommittingIds((current) => [...current, ...pending.ids]);
    setClearFailed(false);
    // Repeated Clears inside one Undo window add up, so the ids go out in batches the API accepts.
    const unique = [...ids];
    const batches: string[][] = [];
    for (let start = 0; start < unique.length; start += MAX_CLEAR_IDS) batches.push(unique.slice(start, start + MAX_CLEAR_IDS));
    Promise.all(batches.map((batch) =>
      fetch("/api/hook/" + pending.hookId + "/requests", {
        method: "DELETE",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: batch }),
      }).then((response) => {
        if (!response.ok) throw new Error("HTTP " + response.status);
        // Deleted on the server: drop them here too, so a failed reload cannot show them again.
        const done = new Set(batch);
        setRequests((current) => current.filter((request) => !done.has(request.id)));
      }),
    ))
      .then(() => refresh(pending.hookId))
      .catch(() => setClearFailed(true))
      .finally(() => setCommittingIds((current) => current.filter((id) => !ids.has(id))));
  }, [refresh]);

  // Leaving the page while Undo is on offer still clears the queue: on unmount, and on pagehide (reload, close,
  // navigation), where React cleanup does not run.
  useEffect(() => commitClear, [commitClear]);
  // Once sent on pagehide the clear can no longer be undone, so the toast closes too (a page restored from the
  // back/forward cache must not offer an Undo that restores nothing).
  useEffect(() => {
    const onPageHide = () => {
      if (!pendingRef.current) return;
      commitClear();
      setPendingClear(null);
      setToastFocused(false);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [commitClear]);

  // A Clear made from the keyboard moves focus to Undo (the Clear button is about to be disabled).
  useEffect(() => { if (pendingClear?.viaKeyboard) undoButton.current?.focus(); }, [pendingClear]);
  // The Undo window closes 6 s after the latest Clear (each Clear restarts it), but never while the toast holds focus.
  useEffect(() => {
    if (!pendingClear || toastFocused) return;
    const timer = setTimeout(() => {
      commitClear();
      setPendingClear(null);
    }, UNDO_MS);
    return () => clearTimeout(timer);
  }, [pendingClear, toastFocused, commitClear]);
  // After Undo, back to Clear queue (enabled again); after Escape, to the queue heading.
  useEffect(() => {
    const target = focusAfterClose.current;
    if (pendingClear || !target) return;
    focusAfterClose.current = null;
    const button = clearButton.current;
    (target === "clear" && button && !button.disabled ? button : queueHeading.current)?.focus();
  }, [pendingClear, requests]);

  // Reserve room for the toast so it never covers the last focusable control.
  useEffect(() => {
    if (!pendingClear) return;
    document.documentElement.style.setProperty("--as-toast-space", "72px");
    return () => {
      document.documentElement.style.removeProperty("--as-toast-space");
    };
  }, [pendingClear]);

  const hiddenIds = new Set([...(pendingClear?.ids ?? []), ...committingIds]);
  const visible = hiddenIds.size ? requests.filter((request) => !hiddenIds.has(request.id)) : requests;
  const selected = visible.find((request) => request.id === selectedId) ?? visible[0] ?? null;
  // The sample stands in for "no real request yet". It is hidden while a clear is pending, so an Undo window
  // never shows a sample next to the requests it is about to restore.
  const sampleShown = visible.length === 0 && hiddenIds.size === 0;
  const detail = selected ?? (sampleShown ? SAMPLE_REQUEST : null);
  const detailIsSample = !selected && sampleShown;
  const hookUrl = hookId && typeof window !== "undefined" ? window.location.origin + "/api/hook/" + hookId : "";
  const status = CONNECTION_TEXT[connection];

  const handleCopy = async () => {
    if (!hookUrl) return;
    try {
      await navigator.clipboard.writeText(hookUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2000);
  };

  const handleSendTest = async () => {
    if (!hookId) return;
    setSending(true);
    setSendFailed(false);
    try {
      const response = await fetch("/api/hook/" + hookId, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Test-Source": "webhook-tester-ui" },
        body: JSON.stringify({ event: "test.ping", sentAt: new Date().toISOString(), payload: { hello: "world" } }),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      await refresh(hookId);
    } catch {
      setSendFailed(true);
    } finally {
      setSending(false);
    }
  };

  const handleClear = (viaKeyboard: boolean) => {
    if (!hookId || visible.length === 0) return;
    // A second Clear while Undo is still on offer joins the first: one Undo restores both.
    const earlier = pendingRef.current;
    const ids = [...(earlier?.ids ?? []), ...visible.map((request) => request.id)];
    const count = ids.length;
    pendingRef.current = { hookId, ids };
    setClearFailed(false);
    setPendingClear({ ids, viaKeyboard });
    setSelectedId(null);
    setAnnouncement(`Cleared ${count} ${count === 1 ? "request" : "requests"}. Undo is available for a few seconds.`);
    // The Clear button is about to be disabled: a pointer user's focus stays on the queue.
    if (!viaKeyboard) queueHeading.current?.focus();
  };

  const handleUndo = () => {
    const count = pendingRef.current?.ids.length ?? 0;
    pendingRef.current = null;
    focusAfterClose.current = "clear";
    setPendingClear(null);
    setToastFocused(false);
    setAnnouncement(`Restored ${count} ${count === 1 ? "request" : "requests"}.`);
  };

  // Escape: keep the clear (it is sent to the server now) and close the toast.
  const dismissToast = () => {
    commitClear();
    focusAfterClose.current = "queue";
    setPendingClear(null);
    setToastFocused(false);
  };

  const payload = detail ? tryPrettyJson(detail.body) : null;

  return (
    <div className="as">
      <a className="as-skip" href="#main">Skip to content</a>
      <AppTop name="Webhook tester" tagline="Inspect incoming requests" />

      <main id="main" tabIndex={-1} className="as-page wh-page">
        <div className="as-intro">
          <p className="as-eyebrow">Temporary capture address</p>
          <h1>See what arrives before you trust the payload.</h1>
          <p>Give a sender the address below, or send a test, then read each request&apos;s headers and body. No tunnel, no account.</p>
        </div>

        <section className="as-composer wh-address" aria-labelledby="address-heading">
          <h2 id="address-heading" className="wh-label">Your capture address</h2>
          <code className="wh-url">{hookUrl || "Creating your address…"}</code>
          <div className="wh-actions">
            <button type="button" className="as-button" onClick={handleSendTest} disabled={!hookId || sending}>{sending ? "Sending…" : "Send test"}</button>
            <button type="button" className="as-plain" onClick={handleCopy} disabled={!hookUrl}>{copyState === "copied" ? "Copied" : "Copy address"}</button>
            <a className="as-plain wh-jump" href="#queue">Go to queue ({visible.length})</a>
          </div>
          <p className="wh-status-line" role="status">
            {copyState === "failed" ? "Copy was blocked by the browser. Select the address above and copy it by hand." : sendFailed ? "The test request did not reach the server. Try again." : ""}
          </p>
          <p className="wh-footnote">
            Requests stay in server memory only: a queue can be dropped after an hour without a capture or read, and sooner on restart or when the server is
            full. Headers with a credential-like name (Authorization, Cookie, key, token) are saved as &ldquo;[redacted]&rdquo; and known sender IP headers are
            dropped, because anyone with the address can read the queue. Bodies are not searched for secrets.
          </p>
        </section>

        <div className="wh-grid">
          <section id="queue" className="wh-queue" aria-labelledby="queue-heading">
            <div className="as-section-head">
              <h2 id="queue-heading" className="as-section-title" tabIndex={-1} ref={queueHeading}>Incoming queue</h2>
              <div className="wh-queue-tools">
                <span className="wh-count">{visible.length} captured</span>
                <button type="button" ref={clearButton} className="as-plain as-danger" onClick={(event) => handleClear(event.detail === 0)} disabled={visible.length === 0}>Clear queue</button>
              </div>
            </div>
            <p className="wh-clear-note">Clear queue deletes these requests for good, unless you press Undo within {UNDO_MS / 1000} s.</p>
            <p className="wh-connection" role="status"><span className="as-dot" data-tone={status.tone} aria-hidden="true" />{status.text}</p>
            <p className="wh-status-line" role="alert">{clearFailed ? "The queue was not cleared on the server, so the requests are back. Press Clear queue to try again." : ""}</p>
            {visible.length === 0 ? (
              <div className="as-list"><p className="as-empty"><strong>Nothing captured yet</strong>Send a request to the address above, or press Send test. It shows up here within a few seconds.</p></div>
            ) : (
              <ul className="as-list" aria-label="Captured requests">
                {visible.map((request) => (
                  <li key={request.id}>
                    <button type="button" className="wh-req" aria-current={selected?.id === request.id ? "true" : undefined} onClick={() => setSelectedId(request.id)}>
                      {/* The envelope's postmark: method and arrival time, stamped at an angle. */}
                      <span className="wh-postmark">
                        <span className="wh-method">{request.method}</span>
                        <span className="wh-time">{formatTime(request.receivedAt)}</span>
                      </span>
                      <span className="wh-id">{request.id.slice(0, 8)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {sampleShown ? (
              <>
                <ul className="as-list wh-sample-list" aria-label="Sample request, not a capture">
                  <li>
                    <button type="button" className="wh-sample" aria-current={detailIsSample ? "true" : undefined} onClick={() => setSelectedId(null)}>
                      <span className="wh-method">{SAMPLE_REQUEST.method}</span>
                      <span><Pill tone="grey">Sample</Pill></span>
                      <span className="wh-time">Not captured</span>
                    </button>
                  </li>
                </ul>
                <p className="wh-sample-note">The sample shows what a request looks like. It was not sent or stored, and it goes away when your first real request arrives.</p>
              </>
            ) : null}
          </section>

          <section className="wh-inspect" aria-labelledby="inspect-heading">
            <div className="as-section-head">
              <h2 id="inspect-heading" className="as-section-title">Request</h2>
              {detail ? <span className="wh-count">{detail.method} · {detailIsSample ? "Sample" : formatTime(detail.receivedAt)}</span> : null}
            </div>
            {!detail || !payload ? (
              <div className="as-list"><p className="as-empty"><strong>No request selected</strong>Pick a request in the queue to read its headers, body and delivery time.</p></div>
            ) : (
              <div className={detailIsSample ? "wh-sheet wh-sheet-sample" : "wh-sheet"}>
                {detailIsSample ? <p className="wh-sample-banner"><Pill tone="grey">Sample</Pill> Example only, not a request you received.</p> : null}
                <dl className="wh-meta">
                  <div><dt>Method</dt><dd>{detail.method}</dd></div>
                  {detailIsSample ? <div><dt>Path</dt><dd className="wh-mono">{SAMPLE_REQUEST.path}</dd></div> : null}
                  <div><dt>Received</dt><dd>{detailIsSample ? "Sample, not received" : new Date(detail.receivedAt).toLocaleString()}</dd></div>
                  {detailIsSample ? null : <div><dt>Request id</dt><dd className="wh-mono">{detail.id}</dd></div>}
                </dl>
                <h3>Headers</h3>
                <pre>{formatHeaders(detail.headers) || "(no headers)"}</pre>
                <h3 className="wh-payload-head">
                  Payload <Pill tone="grey">{payload.isJson ? "JSON" : "Text"}</Pill>
                  {detail.truncated ? <span className="wh-trunc">Cut at 65,536 characters</span> : null}
                </h3>
                <pre>{payload.pretty}</pre>
              </div>
            )}
          </section>
        </div>

        <p className="as-note">The capture route accepts GET, POST, PUT, PATCH and DELETE. Nothing here is a permanent record: treat it as a debugging aid.</p>
      </main>

      <AppFoot source={SOURCE} />

      <p className="as-sr" role="status" aria-live="polite">{announcement}</p>
      {pendingClear ? (
        <div
          className="as-toast"
          role="group"
          aria-label="Undo clear"
          onFocus={() => setToastFocused(true)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setToastFocused(false); }}
          onKeyDown={(event) => { if (event.key === "Escape") dismissToast(); }}
        >
          <span>Cleared {pendingClear.ids.length} {pendingClear.ids.length === 1 ? "request" : "requests"}</span>
          <button ref={undoButton} type="button" className="as-plain" onClick={handleUndo}>Undo</button>
        </div>
      ) : null}
    </div>
  );
}
