// The corner lamp for the cTrader relay, the fourth strip in the rack the three trader lanes have shared since
// 2026-11-13.
//
// It is a lamp, not a control, and it reads a document of its own - `data/live-ctrader-copier.json`, built by the
// trading host from the copier's health file and one read of the destination account. It never borrows the FTMO 1
// trader's heartbeat: a green trader lamp may not make a silent relay look busy, and a running relay may not hide
// behind a stale one. The word is decided from the document alone, most severe fact first:
//
//   Unavailable  the document, the relay's own poll record or the destination read is not published, or the mode is
//                not stated, so the page cannot say what the relay is doing
//   Error        the last poll failed: the source account could not be read, the destination read did not connect,
//                or the copier recorded a failure
//   Paused       the copier is stopped on purpose: the kill switch file exists, or it is in dry run and sends nothing
//   Stale        the record has aged out of its window - the copy itself, or the poll the copy carries - so the page
//                states the silence instead of repeating an old OK
//   Active       a fresh poll, allowed to send, that finished ok or partial. A relay with nothing to copy is Active
//                too: an idle account is not a fault, and the tooltip says so rather than leaving a reader to guess
//
// Both ages are measured twice: once from the times the document writes, and once against this browser's clock at
// the moment the strip paints, because a published OK that nobody republishes stops being true and must not stay
// green. The reason behind the word, the last poll and the last publication open on hover and on keyboard focus -
// a native title tooltip never opens for a keyboard - and the strip itself is a link into the copier's own view.
(() => {
  const strip = document.getElementById("liveTraderStatusCtraderRelay");
  if (!strip) return;
  const tip = document.getElementById("liveTraderStatusCtraderRelayTip");
  const slot = strip.querySelector(".live-trader-detail");
  const DOCUMENT_PATH = "data/live-ctrader-copier.json";
  const MODEL = "Live L2L Directional";
  // The copier publishes every 60s. A copy may age to its own stale_after_seconds (30m) and a poll to 25m - the
  // window the copier itself uses to call its heartbeat stale - so a hand-read page cannot claim to be fresher
  // than the record it repeats.
  const PUBLISH_WINDOW_SECONDS = 1800;
  const POLL_WINDOW_SECONDS = 1500;
  const REFRESH_MS = 60000;
  const HEALTHY = new Set(["ok", "partial"]);
  const FAILED = new Set(["failed", "error", "source_unreadable", "unreadable"]);

  function object(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  }

  function span(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (total < 60) return total + "s";
    const minutes = Math.round(total / 60);
    if (minutes < 60) return minutes + "m";
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? hours + "h " + rest + "m" : hours + "h";
  }

  function clock(value) {
    const at = Date.parse(String(value || ""));
    if (!Number.isFinite(at)) return "never";
    return new Date(at).toISOString().replace("T", " ").slice(0, 19) + " UTC";
  }

  // Seconds between a written time and now, or null when the value cannot be dated at all. A time in the future -
  // two clocks that disagree - reads as zero rather than as a negative age.
  function ageOf(value, now) {
    const at = Date.parse(String(value || ""));
    if (!Number.isFinite(at)) return null;
    return Math.max(0, (now - at) / 1000);
  }

  function verdict(word, tone, lines, reason) {
    return { word, tone, lead: lines.lead, poll: lines.poll, published: lines.published, reason };
  }

  // Everything the strip says, from one document and one clock. Pure: the same document at the same instant always
  // gives the same word, which is what makes the five states provable without a trading host in the room.
  function judge(doc, now) {
    const record = object(doc);
    const copier = record ? object(record.copier) || {} : {};
    const health = object(copier.health);
    const heartbeat = object(copier.heartbeat);
    const connection = record ? object(record.connection) : null;
    const source = record ? object(record.source) : null;
    const destination = record ? object(record.destination) : null;
    const environment = String(
      (connection && connection.environment) || (destination && destination.environment) || "demo"
    ).toLowerCase();
    const lane = source ? String(source.lane || "").trim() : "";
    const origin = lane ? lane.replace(/[-_]+/g, " ").toUpperCase() : "FTMO 1";
    const lead = "Copies " + MODEL + " (" + origin + ") to cTrader " + (environment === "live" ? "live" : "demo");

    if (!record) {
      return verdict("Unavailable", "unknown", { lead, poll: null, published: null },
        "The copier's document could not be read, so nothing here can say whether the relay is copying.");
    }

    const publishedAge = ageOf(record.generated_at_utc, now);
    const publishWindow = Number(record.stale_after_seconds) > 0
      ? Number(record.stale_after_seconds)
      : PUBLISH_WINDOW_SECONDS;
    const pollStamp = copier.last_poll_utc || (heartbeat && heartbeat.last_poll_utc) || null;
    const pollAge = ageOf(pollStamp, now);
    const lines = {
      lead,
      poll: pollAge === null
        ? "No poll time in the document"
        : "Last poll " + clock(pollStamp) + " (" + span(pollAge) + " ago)",
      published: publishedAge === null
        ? "No publication time in the document"
        : "Published " + clock(record.generated_at_utc) + " (" + span(publishedAge) + " ago)"
    };

    // A document nobody can date cannot vouch for anything, however many ok fields it carries.
    if (publishedAge === null) {
      return verdict("Stale", "stale", lines,
        "The document carries no readable publish time, so the last poll in it cannot be dated.");
    }

    const status = String((health && health.status) || "").trim().toLowerCase();
    const beat = String((heartbeat && heartbeat.state) || "").trim().toLowerCase();
    const mode = String(copier.mode || "").trim().toLowerCase();
    const sourceRead = health ? object(health.source) : null;
    const connected = connection ? connection.connected !== false : null;
    const notes = health && Array.isArray(health.notes)
      ? health.notes.filter(note => typeof note === "string" && note.trim())
      : [];
    const idle = Boolean(sourceRead && sourceRead.ok !== false && Number(sourceRead.positions) === 0);

    if (FAILED.has(status) || beat === "error" || connected === false || (sourceRead && sourceRead.ok === false)) {
      const cause = notes.length
        ? notes[0].trim()
        : connected === false
          ? "the destination read did not connect"
          : sourceRead && sourceRead.ok === false
            ? "the source account could not be read"
            : String((heartbeat && heartbeat.detail) || "").trim() || "the last poll reported " + (status || "an error");
      return verdict("Error", "error", lines, "The last poll could not copy: " + cause + ".");
    }

    // A deliberate stop is not a failure, and it is the one state a reader may be looking for on purpose.
    if (status === "killed" || beat === "killed") {
      return verdict("Paused", "waiting", lines,
        "The copier's kill switch is present: it read the source account and sent nothing.");
    }
    if (mode === "dry run" || (health && health.dry_run === true)) {
      return verdict("Paused", "waiting", lines,
        "The copier is in dry run: it reads and logs, and sends nothing to the destination.");
    }

    // No stated mode, no poll record, no destination read: the relay's own document does not say enough to be
    // called copying, and a page that cannot say must not paint the one colour that reads as "all is well".
    if (mode !== "live") {
      return verdict("Unavailable", "unknown", lines,
        "The document does not say which mode the copier runs in, so nothing here can call it copying.");
    }
    if (!health || !heartbeat || beat === "missing") {
      return verdict("Unavailable", "unknown", lines,
        "The relay's own poll record is not published, so nothing here can say whether it is copying.");
    }
    if (connected === null) {
      return verdict("Unavailable", "unknown", lines,
        "The document carries no destination read, so nothing here can say whether the copier could send.");
    }

    // The copy ages even when nobody republishes it, and so does the poll the copy carries: a published OK is a
    // report on the moment it was written, never on now.
    if (publishedAge > publishWindow) {
      return verdict("Stale", "stale", lines,
        "No new copy of the document for " + span(publishedAge) + ", past its " + span(publishWindow)
          + " window, so the page says nothing about the relay now.");
    }
    if (beat === "stale" || pollAge === null || pollAge > POLL_WINDOW_SECONDS) {
      return verdict("Stale", "stale", lines, pollAge === null
        ? "The document carries no poll time, so the last poll cannot be dated."
        : "No poll for " + span(pollAge) + ", past the " + span(POLL_WINDOW_SECONDS)
          + " a 60s poll may age between publishes.");
    }
    if (!HEALTHY.has(status)) {
      return verdict("Stale", "stale", lines,
        "The last poll finished " + (status || "without a recorded result")
          + " rather than ok, so it is not counted as copying.");
    }

    return verdict("Active", "live", lines,
      "The last poll finished " + span(pollAge) + " ago and reported " + status
        + (idle
          ? ". Nothing is open on the source account, which is a relay with nothing to copy rather than a stopped one"
          : "")
        + ".");
  }

  function paint(result) {
    strip.className = "live-trader-status " + result.tone;
    // Write the word only when it changes: the detail is a polite live region, and an impatient paint every 60s
    // would repeat the same word at a reader who is listening rather than looking.
    if (slot && slot.textContent !== result.word) slot.textContent = result.word;
    if (!tip) return;
    // One sentence a line, so the tooltip reads as a small card rather than as a paragraph run together.
    tip.textContent = [result.lead, result.poll, result.published, result.reason].filter(Boolean).join("\n");
  }

  async function readDocument() {
    try {
      const response = await fetch(DOCUMENT_PATH, { cache: "no-store" });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  let timer = null;
  let reading = false;

  async function refresh() {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (reading) return;
    reading = true;
    try {
      paint(judge(await readDocument(), Date.now()));
    } catch {
      paint(judge(null, Date.now()));
    } finally {
      reading = false;
      timer = window.setTimeout(refresh, REFRESH_MS);
    }
  }

  // A tab left open in the background throttles its timers, so a reader coming back to it can be looking at a paint
  // that is hours old. Repainting on the way in measures the same record against the clock in front of them.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });

  refresh();
})();
