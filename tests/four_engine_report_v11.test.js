"use strict";

/**
 * The v1.1 rebuild of the Four-Engine Comparative Backtest Report: eight pages rendered from the sealed
 * 2026-12-28 Data Gatherer package and from nothing else.
 *
 * The v1.0 suite (tests/four_engine_report.test.js) holds the v1.0 copy. This one holds the rebuild: the committed
 * HTML against a fresh render of the sealed JSON, the page IDs, the numbers the pages print against the figures the
 * sealed files carry, the digests the build is pinned to, and the build's refusal when a digest moves.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const { loadSealed, sealedRoot, PINS } = require("../scripts/four_engine_report/sources_v11");
const { renderReport } = require("../scripts/four_engine_report/pages_v11");
const { buildView, ENGINES, ALL, FRAME, VENUE, RULE, COND, MARKETS } = require("../scripts/four_engine_report/view_v11");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "docs", "reports", "four-engine-comparative-20261228");
const HTML_PATH = path.join(DIR, "four-engine-comparative-report-v1.1.html");
const PDF_PATH = path.join(DIR, "four-engine-comparative-report-v1.1.pdf");
const REPORT_PATH = path.join(DIR, "evidence-v1.1", "build-report.json");
const html = fs.readFileSync(HTML_PATH, "utf8");
const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
const PAGE_IDS = ["FEC-R01", "FEC-R02", "FEC-R03", "FEC-R04", "FEC-R05", "FEC-R06", "FEC-R07", "FEC-R08"];
const plain = html.replace(/\u2212/g, "-");

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function pageSlice(id) {
  const start = html.indexOf(`<section class="page" id="${id}"`);
  assert.ok(start >= 0, `page ${id} must exist`);
  const end = html.indexOf("</section>", start);
  return html.slice(start, end);
}

// The sealed package lives outside this clone. A test that needs its figures says so and skips rather than fails.
function sealedOrSkip(t) {
  try {
    return loadSealed({});
  } catch (error) {
    if (/source missing/.test(error.message)) {
      t.skip("the sealed 2026-12-28 package is not reachable here; see FOUR_ENGINE_SEALED_DIR");
      return null;
    }
    throw error;
  }
}

test("the committed v1.1 HTML is one fresh render of the sealed package, byte for byte", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  const fresh = renderReport({ sealed });
  assert.equal(fresh.pages, 8, "the rebuild renders eight pages");
  assert.equal(fresh.html, html, "the committed HTML must equal a fresh render; rebuild with node scripts/build_four_engine_report_v11.js");
});

test("eight pages FEC-R01 to FEC-R08 in order, each with its own furniture and a Review copy badge", () => {
  PAGE_IDS.forEach((id, i) => {
    const slice = pageSlice(id);
    assert.match(slice, /class="eyebrow"/, `${id}: eyebrow`);
    assert.match(slice, /class="badge">Review copy</, `${id}: review badge`);
    assert.match(slice, /<h1 class="title">/, `${id}: title`);
    assert.match(slice, /class="rule"/, `${id}: accent rule`);
    assert.match(slice, /class="lead"/, `${id}: standfirst`);
    assert.match(slice, /class="content"/, `${id}: content`);
    assert.match(slice, /class="note/, `${id}: closing callout`);
    assert.match(slice, /class="evidence"/, `${id}: evidence strip`);
    assert.match(slice, new RegExp(`${id} · ${i + 1} / 8`), `${id}: footer page number`);
  });
  assert.equal((html.match(/<section class="page"/g) || []).length, 8, "exactly eight pages");
  assert.ok(html.includes("Four-Engine Comparative Backtest Report · Review copy · v1.1 · 28 December 2026"), "footer names the copy");
  assert.ok(!html.includes("FEC-01"), "no v1.0 page ID leaks into the rebuild");
});

test("the 88-session accuracies are the sealed package's own and no engine's Wilson bound clears another's", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  const V = buildView(sealed);
  ENGINES.forEach((e) => {
    const o = V.dir(FRAME.union, e, "DXY").overall;
    assert.equal(o.evaluated_sessions, 88, `engine ${e} answers the 88-session union`);
    assert.ok(plain.includes(o.accuracy_pct.toFixed(2)), `engine ${e}: accuracy ${o.accuracy_pct.toFixed(2)} must be printed`);
    assert.ok(plain.includes(o.wilson_lower_95_pct.toFixed(2)), `engine ${e}: Wilson ${o.wilson_lower_95_pct.toFixed(2)} must be printed`);
  });
  const d = V.derive;
  assert.equal(d.separation88.separated, false, "no engine separates on the 88 union");
  assert.equal(d.separation521.separated, false, "no engine separates on the 521 window");
  assert.equal(d.separation88.leader, "A");
  assert.ok(d.separation88.maxWilson < d.separation88.bestOther,
    `the best Wilson ${d.separation88.maxWilson} stays under the best other point accuracy ${d.separation88.bestOther}`);
  assert.deepEqual(d.marketSeparation.map((m) => m.market), MARKETS);
  d.marketSeparation.forEach((m) => assert.equal(m.any_clears, false, `${m.market}: no engine clears the other three`));
  assert.ok(plain.includes("49.35") && plain.includes("42.19"), "the 88-union accuracy range is printed");
});

test("the execution anchors are the sealed ledger's: the 88 union leaves four arms above zero of forty", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  const V = buildView(sealed);
  const arms = [
    ["A", VENUE.ftmo, RULE.full, COND.max, "-19.90", 152],
    ["B", VENUE.ftmo, RULE.full, COND.max, "4.39", 149],
    ["C", VENUE.ftmo, RULE.full, COND.max, "-9.23", 141],
    ["D", VENUE.ftmo, RULE.full, COND.max, "-47.20", 132],
    ["C", VENUE.oanda, RULE.half, COND.max, "1.09", 156]
  ];
  arms.forEach(([e, v, r, c, net, orders]) => {
    const x = V.pooled(FRAME.union, e, v, r, c);
    assert.equal(x.net_r.toFixed(2), net, `${e} ${r} ${v} ${c}: net R`);
    assert.equal(x.orders, orders, `${e} ${r} ${v} ${c}: orders`);
    assert.ok(plain.includes(net), `the page prints ${net}`);
    assert.ok(plain.includes(`(${orders})`) || plain.includes(` ${orders}`) , `the page prints ${orders}`);
  });
  const positive = [];
  for (const e of ALL) {
    for (const v of [VENUE.ftmo, VENUE.oanda]) {
      for (const r of [RULE.full, RULE.half]) {
        for (const c of [COND.max, COND.native]) {
          const x = V.pooled(FRAME.union, e, v, r, c);
          if (x.net_r > 0) positive.push(`${e} ${r} ${v} ${c} ${x.net_r.toFixed(2)} (${x.orders})`);
        }
      }
    }
  }
  assert.equal(positive.length, 4, `arms above zero on the 88 union: ${positive.join(" | ")}`);
  assert.ok(plain.includes("4.01"), "the appendix arm's +4.01 R is printed");
  assert.equal(V.derive.frameAgreement.every((g) => g.identical), true, "D and D_alt answer the same cells in both frames");
  assert.equal(V.derive.xchecksPassed, V.derive.xchecks, "every sealed execution identity passes");
});

test("507 calls, 455 strict calls, a second and different 455, and the 14-call archive gap", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  const R = sealed.summary.reconciliation;
  const W = R.sealed_window_521;
  assert.equal(W.sessions, 521);
  assert.equal(W.directional_including_lean, 507);
  assert.equal(W.directional_non_lean_strict, 455);
  assert.equal(W.lean_calls, 52);
  assert.equal(W.directional_including_lean - W.lean_calls, W.directional_non_lean_strict, "507 less 52 lean calls is the 455");
  assert.equal(Object.values(W.label_counts).reduce((a, b) => a + b, 0), W.sessions, "the label counts close on the 521 sessions");
  const two = R.two_different_455s;
  assert.equal(two.both_are_455, true, "the supported 455 and the non-lean 455 are different sets");
  assert.equal(two.supported_and_strict + two.supported_and_lean + two.supported_and_no_clear_bias, two.supported_sessions);
  assert.equal(two.supported_and_strict + two.strict_but_not_supported, two.non_lean_directional_calls);
  const arch = R.archived_live_workflow_window_584;
  assert.equal(arch.engine_stored_archive.directional_calls, 511);
  assert.equal(arch.engine_replayed_asof.directional_calls, 497);
  assert.equal(arch.gap_directional_calls, arch.engine_stored_archive.directional_calls - arch.engine_replayed_asof.directional_calls);
  assert.equal(arch.gap_directional_calls, 14);
  assert.equal(arch.gap_pct_of_replay, 2.82);
  assert.equal(arch.engine_stored_archive.scheduled, arch.engine_replayed_asof.scheduled, "the same 584 sessions on both sides");
  ["507", "455", "511", "497", "14-call", "2.82"].forEach((fig) => assert.ok(plain.includes(fig), `the page prints ${fig}`));
});

test("six positive cells on the 521-session window, and the page prints those six and no more", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  const V = buildView(sealed);
  const cells = [];
  for (const e of ALL) {
    for (const v of [VENUE.ftmo, VENUE.oanda]) {
      for (const r of [RULE.full, RULE.half]) {
        for (const c of [COND.max, COND.native]) {
          const x = V.pooled(FRAME.window, e, v, r, c);
          if (x.net_r > 0) {
            cells.push(`${e} ${r === RULE.full ? "5R" : "3R"} ${v === VENUE.ftmo ? "FTMO" : "OANDA"} ${c.split("_")[0]} ${x.net_r > 0 ? "+" : "\u2212"}${Math.abs(x.net_r).toFixed(2)} R (${x.orders})`);
          }
        }
      }
    }
  }
  assert.equal(cells.length, 6, `positive cells on the 521 window: ${cells.join(" ; ")}`);
  assert.ok(html.includes(`${cells.join("; ")}.`), "the page prints exactly these six cells, in this order, and stops there");
  assert.equal(V.derive.bandSum.cells, 80, "eighty execution cells carry bands");
  assert.equal(V.derive.bandSum.moved, 10, "ten band sums differ from their pooled cell in the fourth decimal");
  assert.ok(V.derive.bandSum.max_abs <= 0.0002, `the largest band drift is ${V.derive.bandSum.max_abs} R`);
});

test("the sealed package is pinned: seven files at their digests, three of them parsed here", (t) => {
  const sealed = sealedOrSkip(t);
  if (!sealed) return;
  assert.equal(Object.keys(PINS).length, 7, "seven sealed files are pinned");
  const parsed = Object.entries(PINS).filter(([, p]) => p.parsed).map(([name]) => name).sort();
  assert.deepEqual(parsed, [
    "live-f7-f8-counterfactual-v1.json",
    "usd-l1-four-engine-evidence-summary-v1.json",
    "usd-l1-four-engine-execution-v1.json"
  ].sort(), "only the summary, the execution ledger and the counterfactual are parsed for figures");
  assert.equal(sealed.sources.length, 7);
  sealed.sources.forEach((s) => {
    const pin = PINS[s.path];
    assert.ok(pin, `unexpected source ${s.path}`);
    assert.equal(s.sha256, pin.sha256);
    assert.equal(s.bytes, pin.bytes);
    assert.equal(s.parsed, pin.parsed);
  });
  const p08 = pageSlice("FEC-R08");
  assert.ok(p08.includes("three are parsed here"), "the register says which of the seven files are parsed");
  assert.ok(p08.includes("verified and cited"), "the register says the other four are verified, not parsed");
  Object.values(PINS).forEach((pin) => {
    assert.ok(p08.includes(pin.sha256.slice(0, 16)), `page 8 prints the digest ${pin.sha256.slice(0, 16)} for ${pin.role}`);
  });
});

test("a tampered or missing sealed file is refused before a byte is rendered", (t) => {
  const src = sealedRoot();
  if (!Object.keys(PINS).every((n) => fs.existsSync(path.join(src, n)))) {
    t.skip("the sealed 2026-12-28 package is not reachable here; see FOUR_ENGINE_SEALED_DIR");
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fec-v11-"));
  const names = Object.keys(PINS);
  const copyAll = () => names.forEach((n) => fs.copyFileSync(path.join(src, n), path.join(dir, n)));
  try {
    copyAll();
    const tampered = path.join(dir, "live-f7-f8-counterfactual-v1.json");
    fs.appendFileSync(tampered, " ");
    assert.throws(() => loadSealed({ dir }), /source digest disagrees for live-f7-f8-counterfactual-v1\.json/);
    copyAll();
    fs.rmSync(path.join(dir, "armed-counts-v1.json"));
    assert.throws(() => loadSealed({ dir }), /source missing/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the evidence report names this PDF, this HTML and the eight page IDs, and every pinned source", () => {
  assert.equal(report.status, "ok");
  assert.deepEqual(report.problems, []);
  assert.equal(report.version, "v1.1");
  assert.deepEqual(report.page_ids, PAGE_IDS);
  assert.equal(report.pages, 8);
  assert.equal(report.html.sha256, sha256(fs.readFileSync(HTML_PATH)));
  const pdf = fs.readFileSync(PDF_PATH);
  assert.equal(report.pdf.sha256, sha256(pdf));
  assert.equal(report.pdf.bytes, pdf.length);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.equal(report.pdf.pages, 8);
  assert.equal(report.sources.length, Object.keys(PINS).length);
  report.sources.forEach((s) => {
    const pin = PINS[s.path];
    assert.ok(pin, `unexpected source ${s.path}`);
    assert.equal(s.sha256, pin.sha256);
    assert.equal(s.bytes, pin.bytes);
    assert.equal(s.parsed, pin.parsed);
  });
  assert.deepEqual(report.view_checks.sealed_checks, { directional: "15/15", execution: "16/16", summary: "10/10" });
  assert.equal(report.view_checks.execution_identities, "16/16");
  assert.equal(report.view_checks.armed_order_mismatches, 0);
  assert.equal(report.view_checks.trade_ledger_rows, 12361);
  assert.equal(report.view_checks.band_cells, 80);
  report.view_checks.market_separation.forEach((m) => assert.equal(m.any_clears, false, `${m.market}: no separation`));
  assert.equal(report.png.length, 8);
  report.png.forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), `${p} must exist`));
});

test("the builder's --check passes on the committed v1.1 copy", { timeout: 90000 }, () => {
  const { spawnSync } = require("node:child_process");
  const res = spawnSync(process.execPath, ["scripts/build_four_engine_report_v11.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /check ok: 8 pages/);
});



