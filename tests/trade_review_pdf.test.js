// The daily trade review: what it reads, what it states, and the line between building a page and sending one.
//
// The PDF itself is printed by a browser and is not asserted here - a test that needs a browser belongs to the
// browser suite. What is held here is the arithmetic and the wording: which trades a day holds, which marked line a
// fill belongs to, whether the three legs were complete before the fill, how the exit is named, and that a run with
// no relay configured builds the document and sends nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const review = require("../scripts/build-trade-review-pdf.js");
const mail = require("../lib/smtp_client.js");

const MAGIC = 20261004;
// A five-minute grid on one Prague session, so a leg can be named by its hour alone in a fixture.
function bar(time, open, close, spread = 0.4) {
  return {
    time_utc: time,
    open,
    high: Math.max(open, close) + spread,
    low: Math.min(open, close) - spread,
    close
  };
}

function levels(instrument, prices) {
  return {
    schema_version: "l2l-levels-v1",
    instruments: [{ symbol: instrument, dashboard_asset: null, levels: prices.map(price => ({ price, role: "seed", label: `seed ${price}` })) }]
  };
}

function closedTrade(over = {}) {
  return {
    position_id: 311628131,
    symbol: "XAUUSD",
    dashboard_asset: "GOLD",
    side: "buy",
    volume: 0.01,
    price_open: 3639.72,
    price_close: 3625.84,
    stop_loss: 3625.85,
    take_profit: 3711.63,
    profit: -13.88,
    commission: -0.06,
    swap: 0,
    net_profit: -13.94,
    magic: MAGIC,
    comment: "l2l-rule-gold",
    deal_count: 2,
    entry_deal: 1,
    exit_deal: 2,
    opened: { time_server: "2026-11-30T15:24:57+00:00", time_utc: "2026-11-30T13:24:57+00:00" },
    closed: { time_server: "2026-11-30T15:34:24+00:00", time_utc: "2026-11-30T13:34:24+00:00" },
    duration_seconds: 567,
    ...over
  };
}

function feedWith(bars, closedTrades) {
  const last = bars.length ? bars[bars.length - 1].close : 0;
  return {
    schema_version: "live-trading-feed-v4",
    generated_at_utc: "2026-11-30T20:50:21.149865+00:00",
    stale_after_seconds: 900,
    positions: [],
    orders: [],
    closed_trades: closedTrades,
    instruments: [
      {
        symbol: "XAUUSD",
        dashboard_asset: "GOLD",
        available: true,
        digits: 2,
        point: 0.01,
        quote: { bid: last, ask: last },
        m5: { bars }
      }
    ]
  };
}

// The 30 November shape, in three closes: held above the line, left below it, and back above it - or not, in the
// first trade's case, which filled while the newest close before it was still the one that held the line.
const HELD_BEFORE = bar("2026-11-30T13:10:00+00:00", 3646, 3647.02);
const HELD = bar("2026-11-30T13:15:00+00:00", 3646, 3647.38);
const EXCURSION = bar("2026-11-30T13:20:00+00:00", 3642, 3639.18);
const RECLAIM = bar("2026-11-30T15:05:00+00:00", 3640, 3641.91);
const GOLD_LADDER = [3568.67, 3640.15, 3711.63];

test("a day holds the lane's own closes on that day, oldest first, and nothing else", () => {
  const feed = feedWith([], [
    closedTrade({ position_id: 2, closed: { time_utc: "2026-11-30T18:08:38+00:00" } }),
    closedTrade({ position_id: 1, closed: { time_utc: "2026-11-30T13:34:24+00:00" } }),
    closedTrade({ position_id: 3, closed: { time_utc: "2026-11-29T23:31:01+00:00" } }),
    closedTrade({ position_id: 4, magic: 20261005, closed: { time_utc: "2026-11-30T15:00:00+00:00" } }),
    closedTrade({ position_id: 5, comment: "hand trade", closed: { time_utc: "2026-11-30T15:00:00+00:00" } })
  ]);
  const rows = review.selectTrades(feed, { day: "2026-11-30", magic: MAGIC });
  assert.deepEqual(rows.map(row => row.position_id), [1, 2]);
  // The review day is the London day, and a close at 00:10 UTC on the 30th is the 30th's in London all winter.
  assert.equal(review.reviewDay(Date.parse("2026-11-30T23:31:01Z")), "2026-11-30");
  assert.equal(review.reviewDay(Date.parse("2026-11-30T00:10:00Z")), "2026-11-30");
});

test("the level is the marked line the fill can be tied to, and a dense ladder says so instead of guessing", () => {
  const gold = levels("XAUUSD", GOLD_LADDER);
  const line = review.nearestMarkedLine(gold, "XAUUSD", 3639.72, 0.01);
  assert.equal(line.level, 3640.15);
  assert.equal(line.provisional, false, "71 points from the next mark is a line a fill belongs to");
  // Past half a step the fill is between two lines and no level is named: a ladder with a 300 point gap and a fill
  // half way between its marks is that case.
  const wide = levels("XAUUSD", [3400, 3700]);
  assert.equal(review.nearestMarkedLine(wide, "XAUUSD", 3560, 0.01).level, 3700);
  // A single mark with no step cannot state where its step is, so a fill 200 points off it is not tied to it.
  assert.equal(review.nearestMarkedLine(levels("XAUUSD", [3400]), "XAUUSD", 3600, 0.01).level, null);
  // An FX ladder whose marks are a few points apart cannot say which line a fill belongs to.
  const fx = levels("EURUSD", [1.09361, 1.09371, 1.09381]);
  const dense = review.nearestMarkedLine(fx, "EURUSD", 1.0936, 0.00001);
  assert.equal(dense.level, 1.09361);
  assert.equal(dense.provisional, true);
  assert.equal(review.nearestMarkedLine({ instruments: [] }, "XAUUSD", 3639.72, 0.01).level, null);
});

test("the three legs are read at the fill, and a fill with no completed reclaim behind it is incomplete", () => {
  const bars = [
    HELD_BEFORE,
    HELD,
    bar("2026-11-30T13:25:00+00:00", 3639, 3636),
    bar("2026-11-30T13:30:00+00:00", 3636, 3628)
  ];
  const doc = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  // The fill is at 13:24:57, so the newest close that had finished was 13:15's - above the line, with no excursion
  // before it: the sequence had no second leg when the account filled. The 13:20 excursion closed three seconds
  // before the fill and is excluded, which is the reading the lane's own gate makes at the moment it fills.
  assert.equal(doc.sequence.verdict, "invalid");
  assert.equal(doc.sequence.complete, false);
  assert.equal(doc.sequence.missing, "excursion");
  assert.equal(doc.sequence.reclaim.time_utc, "2026-11-30T13:15:00+00:00");
  assert.match(review.sequenceSentence(doc), /never left/);
  assert.equal(doc.window.bars > 0, true);
});

test("a fill after a completed sequence is valid even when the dip began before the previous exit", () => {
  const bars = [HELD, EXCURSION, bar("2026-11-30T14:50:00+00:00", 3641, 3637.99), RECLAIM];
  const doc = review.buildCase({
    trade: closedTrade({
      position_id: 311894851,
      price_open: 3640.14,
      price_close: 3625.68,
      net_profit: -14.52,
      opened: { time_utc: "2026-11-30T15:10:32+00:00" },
      closed: { time_utc: "2026-11-30T16:30:05+00:00" }
    }),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: { lanes: [{ id: "ftmo-1", label: "Live L2L Directional", strategy: { grid: "full" }, account_login_masked: "***614" }] },
    laneId: "ftmo-1",
    state: { placements: [{ symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: "2026-11-30T15:01:33.682Z", order_ticket: 311894000 }] },
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  assert.equal(doc.sequence.verdict, "valid");
  assert.equal(doc.sequence.held.time_utc, "2026-11-30T13:15:00+00:00");
  assert.equal(doc.sequence.excursion.time_utc, "2026-11-30T14:50:00+00:00");
  assert.equal(doc.sequence.reclaim.time_utc, "2026-11-30T15:05:00+00:00");
  assert.match(review.sequenceSentence(doc), /reclaimed at 15:05/);
  // The placement is matched on the level and the pair, and the page says the limit was resting before the reclaim
  // close finished - the fact the 2026-11-30 review turned on.
  assert.equal(doc.placement.before_sequence, true);
  assert.equal(doc.lane.label, "Live L2L Directional");
});


test("an exit is named by the price it left at, and a stop a person did not set is not invented", () => {
  assert.equal(review.exitEnding(closedTrade(), 0.01).ending, "stop");
  assert.equal(review.exitEnding(closedTrade({ price_close: 3711.6 }), 0.01).ending, "target");
  assert.equal(review.exitEnding(closedTrade({ price_close: 3668.74 }), 0.01).ending, "other");
  // A ticket with no stop-move row states the stop the entry was placed with and nothing more.
  assert.deepEqual(review.stopMovesFor({ moves: [] }, closedTrade()), []);
  const moves = review.stopMovesFor({ moves: [{ ticket: 311628131, from: 3625.85, to: 3639.72, at_r: 1, at_utc: "2026-11-30T13:30:00Z" }] }, closedTrade());
  assert.equal(moves.length, 1);
  assert.equal(moves[0].to, 3639.72);
});

test("the document states the day, the facts and the rule, and adds no page it cannot fill", () => {
  const bars = [HELD, EXCURSION, RECLAIM];
  const doc = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  const html = review.documentHtml([doc], {
    day: "2026-11-30",
    laneId: "ftmo-1",
    generatedAt: "2026-12-01T21:00:00.000Z",
    feedPath: "feed.json",
    levelsPath: "levels.json",
    statePath: null,
    sources: { generated_at_utc: "2026-11-30T20:50:21Z" }
  });
  ["Entry reason", "Stop movements", "Exit reason", "Result", "What this is not", "leave-and-reclaim"].forEach(phrase => {
    assert.match(html, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `the document states ${phrase}`);
  });
  assert.equal((html.match(/class="page"/g) || []).length, 2, "a cover and one page per trade");
  assert.match(html, /311628131/);
  // A day with nothing closed is still a document, and says so rather than inventing a page per trade.
  const empty = review.documentHtml([], {
    day: "2026-12-01",
    laneId: "ftmo-1",
    generatedAt: "2026-12-02T21:00:00.000Z",
    feedPath: "feed.json",
    levelsPath: "levels.json",
    statePath: null,
    sources: {}
  });
  assert.match(empty, /carries no closed trade/);
  assert.equal((empty.match(/class="page"/g) || []).length, 1);
});


test("the run builds the day's files and sends nothing when no relay is configured", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-"));
  const bars = [HELD, EXCURSION, RECLAIM];
  const feedPath = path.join(dir, "feed.json");
  const levelsPath = path.join(dir, "levels.json");
  fs.writeFileSync(feedPath, JSON.stringify(feedWith(bars, [closedTrade()])), "utf8");
  fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
  const lines = [];
  const rendered = [];
  const saved = process.env;
  const env = {};
  for (const [key, value] of Object.entries(saved)) if (!key.startsWith("TRADE_REVIEW_")) env[key] = value;
  process.env = env;
  let code;
  try {
    code = await review.main(
      ["--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--out", dir, "--send"],
      {
        now: () => Date.parse("2026-12-01T21:00:00Z"),
        log: message => lines.push(String(message)),
        render: async (html, outPath) => {
          rendered.push({ html, outPath });
          fs.writeFileSync(outPath, "PDF", "utf8");
          return outPath;
        }
      }
    );
  } finally {
    process.env = saved;
  }
  assert.equal(code, 0, lines.join("\n"));
  assert.equal(rendered.length, 1);
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.pdf")));
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.html")));
  const doc = JSON.parse(fs.readFileSync(path.join(dir, "trade-review-2026-11-30.json"), "utf8"));
  assert.equal(doc.cases.length, 1);
  assert.equal(doc.cases[0].sequence.verdict, "invalid");
  // The message is assembled and written beside the PDF, the missing variables are named, and nothing is sent.
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.eml")));
  assert.match(lines.join("\n"), /TRADE_REVIEW_SMTP_HOST/);
  assert.match(lines.join("\n"), /nothing was sent/);
});

test("a dry run without a send is refused, and a send names the variables it is missing", async () => {
  // A command line that cannot do what it says exits 2 with the usage line rather than building nothing quietly.
  assert.equal(await review.main(["--dry-run"], { log: () => {} }), 2);
  assert.throws(() => review.parseArgs(["--date", "30-11-2026"]), /not a YYYY-MM-DD day/);
  assert.throws(() => review.parseArgs(["--nope"]), /Unknown option/);
  assert.equal(review.parseArgs([]).magic, MAGIC);
  const report = review.emailConfigReport(mail.readConfig({}));
  assert.equal(report.ok, false);
  assert.deepEqual(report.missing_variables, ["TRADE_REVIEW_SMTP_HOST", "TRADE_REVIEW_SMTP_FROM", "TRADE_REVIEW_MAIL_TO"]);
  const configured = mail.readConfig({
    TRADE_REVIEW_SMTP_HOST: "smtp.example.com",
    TRADE_REVIEW_SMTP_PORT: "587",
    TRADE_REVIEW_SMTP_USER: "review",
    TRADE_REVIEW_SMTP_PASSWORD: "secret",
    TRADE_REVIEW_SMTP_FROM: "review@example.com",
    TRADE_REVIEW_MAIL_TO: "owner@example.com"
  });
  const described = mail.describeConfig(configured);
  assert.equal(described.ok, true);
  assert.equal(described.mode, "starttls");
  assert.equal(described.has_password, true);
});

test("the message is a multipart document with the PDF attached, and its dots are escaped for DATA", () => {
  const built = mail.buildMessage({
    from: "Review <review@example.com>",
    to: "owner@example.com, second@example.com",
    subject: "Trade review 2026-11-30",
    text: ".a line starting with a dot\nand another",
    attachment: { filename: "trade-review-2026-11-30.pdf", content: Buffer.from("%PDF-1.4 test"), contentType: "application/pdf" },
    date: new Date("2026-12-01T21:00:00Z"),
    messageId: "<fixed@example.com>"
  });
  assert.deepEqual(built.recipients, ["owner@example.com", "second@example.com"]);
  assert.match(built.message, /Content-Type: multipart\/mixed; boundary=/);
  assert.match(built.message, /filename="trade-review-2026-11-30.pdf"/);
  assert.match(built.message, /Content-Transfer-Encoding: base64/);
  assert.match(built.message, /Message-ID: <fixed@example\.com>/);
  const stuffed = mail.dotStuff(".dot\nplain");
  assert.match(stuffed, /^\.\.dot\r\nplain\r\n\.\r\n$/);
  assert.throws(() => mail.buildMessage({ from: "nobody", to: "owner@example.com" }), /not a mailbox address/);
});


// --- the n8n route: what it posts, what it retries, and what it refuses -------------------------------------------

const n8nMail = require("../lib/n8n_mail_client.js");

// A fetch that answers a fixed queue of statuses, so a retry ladder can be held without a socket or a wait.
function fakeFetch(answers, seen = []) {
  return async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    const answer = answers.shift();
    if (!answer || answer.throw) throw new Error(answer?.throw || "no answer queued");
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      text: async () => (typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? {}))
    };
  };
}

const quietLog = () => {};

test("the n8n route names both variables it needs, and never echoes the token", () => {
  const empty = n8nMail.describeConfig(n8nMail.readConfig({}));
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.missing, ["webhook", "token"]);
  assert.equal(empty.has_token, false);
  assert.equal(empty.transport, "n8n");
  const described = n8nMail.describeConfig(
    n8nMail.readConfig({ TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/secret-path", TRADE_REVIEW_N8N_TOKEN: "abc123" })
  );
  assert.equal(described.ok, true);
  assert.equal(described.has_token, true);
  assert.equal(described.webhook, "https://n8n.example.com/…");
  assert.ok(!JSON.stringify(described).includes("secret-path"), "the webhook path is a secret and must not be printed whole");
  assert.ok(!JSON.stringify(described).includes("abc123"), "the token must never be printed");
});

test("the payload carries the PDF's own hash, size and bytes, and defaults its slot to the review day", () => {
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4 a review"), subject: "s", text: "t" });
  assert.equal(payload.send_key, "2026-12-01");
  assert.equal(payload.pdf_name, "trade-review-2026-12-01.pdf");
  assert.equal(payload.pdf_bytes, 17);
  assert.match(payload.pdf_sha256, /^[0-9a-f]{64}$/);
  assert.equal(Buffer.from(payload.pdf_base64, "base64").toString("utf8"), "%PDF-1.4 a review");
  assert.equal(n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("x"), sendKey: "2026-12-01-test" }).send_key, "2026-12-01-test");
  assert.throws(() => n8nMail.buildPayload({ day: "2026-12-01" }), /no PDF was supplied/);
  assert.throws(() => n8nMail.buildPayload({ pdf: Buffer.from("x") }), /no review day/);
});

test("a send posts the token header and the PDF, and survives a 5xx by trying again", async () => {
  const seen = [];
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4"), subject: "s", text: "t", to: "owner@example.com" });
  const result = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [1, 1],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch(
      [
        { status: 503, body: "upstream is busy" },
        { status: 200, body: { ok: true, message_id: "18f2", sent_to: "owner@example.com", attachment: "trade-review-2026-12-01.pdf" } }
      ],
      seen
    )
  });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].init.headers["x-review-token"], "t0ken");
  assert.equal(seen[0].body.pdf_base64, Buffer.from("%PDF-1.4").toString("base64"));
  assert.equal(seen[0].init.method, "POST");
  assert.equal(result.sent, true);
  assert.equal(result.message_id, "18f2");
  assert.equal(result.attempts, 2);
  assert.deepEqual(result.recipients, ["owner@example.com"]);
  assert.equal(result.pdf_bytes, 8);
});

test("a refusal is reported once and never retried, and a 200 without ok:true is not a delivery", async () => {
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4") });
  const seen = [];
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1, 1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ status: 401, body: { message: "Authorization data is wrong" } }], seen) }),
    /n8n refused the review: HTTP 401/
  );
  assert.equal(seen.length, 1, "a 4xx must not be retried");
  const seenAgain = [];
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ status: 200, body: { ok: false, reason: "already sent" } }], seenAgain) }),
    /without ok:true/
  );
  assert.equal(seenAgain.length, 1);
  // A transport failure that never recovers is stated with the number of attempts rather than thrown on the first.
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ throw: "socket hang up" }, { throw: "socket hang up" }]) }),
    /not delivered after 2 attempts: the request did not complete: socket hang up/
  );
  await assert.rejects(n8nMail.send({ config: {}, payload, log: quietLog, fetchImpl: async () => ({}) }), /TRADE_REVIEW_N8N_WEBHOOK, TRADE_REVIEW_N8N_TOKEN was not supplied/);
});

test("the review posts itself to n8n, tags the subject with its slot, and states what it posted", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-n8n-"));
  const pdfPath = path.join(dir, "trade-review-2026-12-01.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4 the review");
  const seen = [];
  const lines = [];
  try {
    process.env = {
      TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p",
      TRADE_REVIEW_N8N_TOKEN: "t0ken",
      TRADE_REVIEW_MAIL_TO: "owner@example.com"
    };
    globalThis.fetch = fakeFetch([{ status: 200, body: { ok: true, message_id: "m-1", sent_to: "owner@example.com" } }], seen);
    const cases = [];
    const delivered = await review.deliver({
      options: { lane: "ftmo-1", mailKey: "2026-12-01-test", dryRun: false },
      cases,
      pdfPath,
      day: "2026-12-01",
      snapshot: "2026-12-01T19:50:21Z",
      log: message => lines.push(String(message))
    });
    assert.equal(delivered.sent, true);
    assert.equal(delivered.transport, "n8n");
    assert.equal(delivered.message_id, "m-1");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].body.send_key, "2026-12-01-test");
    assert.equal(seen[0].body.pdf_bytes, fs.statSync(pdfPath).size);
    assert.match(seen[0].body.subject, /^\[trade-review-2026-12-01-test\] Trade review 2026-12-01: 0 closed, 0 invalid$/);
    assert.match(lines.join("\n"), /posting trade-review-2026-12-01\.pdf to n8n: 19 bytes, sha256 [0-9a-f]{12}…, slot 2026-12-01-test/);
    assert.match(lines.join("\n"), /sent to owner@example\.com as m-1 after 1 attempt/);

    // A dry run names the same facts and posts nothing.
    const nothing = await review.deliver({
      options: { lane: "ftmo-1", mailKey: null, dryRun: true },
      cases,
      pdfPath,
      day: "2026-12-01",
      snapshot: null,
      log: message => lines.push(String(message))
    });
    assert.equal(nothing.sent, false);
    assert.equal(seen.length, 1);
    assert.equal(nothing.payload_summary.send_key, "2026-12-01");

    // A refusal leaves the caller with an error, which is what keeps the delivery marker unwritten.
    globalThis.fetch = fakeFetch([{ status: 401, body: { message: "Authorization data is wrong" } }]);
    await assert.rejects(
      review.deliver({ options: { lane: "ftmo-1", mailKey: null, dryRun: false }, cases, pdfPath, day: "2026-12-01", snapshot: null, log: quietLog }),
      /n8n refused the review: HTTP 401/
    );
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("a slot the workflow has already sent is answered as a duplicate, and the receipt says so", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-dup-"));
  const pdfPath = path.join(dir, "trade-review-2026-12-01.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4 the review");
  const sha = n8nMail.buildPayload({ day: "2026-12-01", pdf: fs.readFileSync(pdfPath) }).pdf_sha256;
  const seen = [];
  const lines = [];
  try {
    // The workflow's duplicate answer: ok, but naming the message that already carried this slot.
    process.env = { TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p", TRADE_REVIEW_N8N_TOKEN: "t0ken", TRADE_REVIEW_MAIL_TO: "owner@example.com" };
    globalThis.fetch = fakeFetch(
      [
        {
          status: 200,
          body: {
            ok: true,
            duplicate: true,
            message_id: "m-0",
            delivered_at_utc: "2026-12-01T21:14:54.506Z",
            send_key: "2026-12-01",
            sent_to: "owner@example.com",
            attachment: "trade-review-2026-12-01.pdf",
            attachment_sha256: sha
          }
        }
      ],
      seen
    );
    const delivered = await review.deliver({
      options: { lane: "ftmo-1", mailKey: null, dryRun: false },
      cases: [],
      pdfPath,
      day: "2026-12-01",
      snapshot: null,
      log: message => lines.push(String(message))
    });
    assert.equal(delivered.sent, false, "a duplicate is not a send");
    assert.equal(delivered.duplicate, true);
    assert.equal(delivered.message_id, "m-0");
    assert.equal(seen.length, 1);
    assert.match(lines.join("\n"), /already delivered to owner@example\.com as m-0 at 2026-12-01T21:14:54\.506Z: slot 2026-12-01 had been sent before, so nothing was posted a second time/);
    // The audit line is beside the PDF, holds no bytes and no token, and marks the run as a duplicate.
    const auditPath = path.join(dir, "deliveries.jsonl");
    const audit = fs.readFileSync(auditPath, "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert.equal(audit.length, 1);
    assert.equal(audit[0].duplicate, true);
    assert.equal(audit[0].message_id, "m-0");
    assert.equal(audit[0].pdf_sha256, sha);
    assert.equal(audit[0].pdf_bytes, 19);
    assert.ok(!fs.readFileSync(auditPath, "utf8").includes("pdf_base64"), "the audit line must not carry the PDF");
    assert.ok(!fs.readFileSync(auditPath, "utf8").includes("t0ken"), "the audit line must not carry the token");
    assert.match(lines.join("\n"), /delivery recorded in .*deliveries\.jsonl: day, slot, bytes, sha256, message id - no PDF bytes and no token/);
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the workflow's own statement of the attachment is checked against the bytes that were built", async () => {
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4") });
  const seen = [];
  // A send whose answer says a different file was attached is not a delivery of this review, so it is an error rather
  // than a receipt: the marker must stay unwritten and the mismatch has to be read.
  await assert.rejects(
    n8nMail.send({
      config,
      payload,
      log: quietLog,
      delays: [],
      sleepImpl: async () => {},
      fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-2", attachment_sha256: "f".repeat(64) } }], seen)
    }),
    /n8n attached a different file/
  );
  assert.equal(seen.length, 1, "a mismatch is not retried");
  // The same answer with the right hash is a send, and says the attachment was verified.
  const matched = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-3", attachment_sha256: payload.pdf_sha256 } }])
  });
  assert.equal(matched.sent, true);
  assert.equal(matched.duplicate, false);
  assert.equal(matched.attachment_verified, true);
  // And an answer that states nothing about the attachment is still a delivery, with no claim of verification.
  const silent = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-4" } }])
  });
  assert.equal(silent.sent, true);
  assert.equal(silent.attachment_verified, false);
});





