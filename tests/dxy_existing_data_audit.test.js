"use strict";

/**
 * The DXY existing-data audit quotes digests, counts and date lists. This test keeps them honest:
 * it re-derives every internal total, re-checks the digests against the committed artefacts, and
 * recomputes the F5 tail from the accepted H.10 coverage record. It never reads the broker tape,
 * because the tape is git-ignored and absent from a clean checkout.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const ROOT = path.resolve(__dirname, "..");
const AUDIT = path.join(
  ROOT,
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/dxy-existing-data-audit-20261210.json"
);
const ICE = path.join(ROOT, "data", "usd-layer1-backtester", "h1-v1", "ice.json");
const BROAD = path.join(ROOT, "data", "usd-layer1-backtester", "h1-v1", "broad.json");
const COVERAGE = path.join(
  ROOT,
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/broad-dollar-coverage-20261208.json"
);

const audit = JSON.parse(fs.readFileSync(AUDIT, "utf8"));
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function weekdays(start, end) {
  const dates = [];
  for (let ms = Date.parse(`${start}T00:00:00Z`); ms <= Date.parse(`${end}T00:00:00Z`); ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day >= 1 && day <= 5) dates.push(new Date(ms).toISOString().slice(0, 10));
  }
  return dates;
}

test("the audit claims no request, no purchase and no storage write", () => {
  const budget = audit.request_budget;
  assert.equal(budget.http_requests, 0);
  assert.equal(budget.provider_requests, 0);
  assert.equal(budget.purchases, 0);
  assert.equal(budget.trials, 0);
  assert.equal(budget.storage_reads, 0);
  assert.equal(budget.storage_writes, 0);
});

test("the tape digest the audit quotes is the digest the committed bundle pins", () => {
  const tape = audit.artefacts.find((a) => a.id === "ftmo_dxy_cash_h1_csv");
  const ice = JSON.parse(fs.readFileSync(ICE, "utf8"));
  assert.equal(tape.sha256, ice.provenance.tape_sha256_verified, "audit and bundle must pin the same bytes");
  assert.equal(tape.sha256, ice.provenance.sha256);
  assert.equal(tape.bars, ice.provenance.bars);
  assert.equal(tape.first_bar_utc, ice.provenance.first_bar_utc);
  assert.equal(tape.last_bar_utc, ice.provenance.last_bar_utc);
  assert.equal(tape.instrument_kind, "broker_cfd");
  assert.equal(tape.is_official_cash_dxy, false, "the broker tape is never the official cash index");
  assert.equal(tape.provider, "FTMO Global Markets Ltd");
});

test("the ICE-named file is a broker CFD and its bytes still hash to what the audit says", () => {
  const ice = audit.artefacts.find((a) => a.id === "h1_ice_bundle");
  const bytes = fs.statSync(ICE).size;
  assert.equal(bytes, ice.bytes, "a re-generated bundle must refresh the audit");
  assert.equal(sha256(ICE), ice.sha256);
  const body = JSON.parse(fs.readFileSync(ICE, "utf8"));
  assert.equal(body.input, "ice", "`ice` is the lane key");
  assert.equal(body.provenance.is_official_cash_dxy, false);
  assert.equal(body.provenance.label, "DXY.cash (FTMO spot CFD)");
  assert.match(body.provenance.what_it_is_not, /not the ICE cash index/);
});

test("the broker sample's pointer to ice.json still resolves", () => {
  const sample = JSON.parse(
    fs.readFileSync(
      path.join(
        ROOT,
        "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/dxy-broker-local-sample.json"
      ),
      "utf8"
    )
  );
  assert.equal(sample.source.file_sha256, sha256(ICE));
  assert.equal(sample.source.official_cash_dxy, false);
  assert.equal(sample.report.records, 455);
  assert.equal(sample.report.observed_equals_published, true);
});

test("the F11 gap list partitions the measured shortfall exactly", () => {
  const f11 = audit.measurements.f11;
  const grid = 521;
  assert.equal(f11.sessions_priced + f11.sessions_missing, grid);
  assert.equal(
    f11.missing_head.length + f11.missing_interior.length + f11.missing_tail.length,
    f11.sessions_missing
  );

  const all = [...f11.missing_head, ...f11.missing_interior, ...f11.missing_tail];
  assert.equal(new Set(all).size, all.length, "no date may be counted twice");
  for (const date of all) {
    assert.ok(date >= "2024-12-02" && date <= "2026-11-30", `${date} sits outside the declared window`);
  }
  assert.ok(f11.missing_head.every((d) => d < "2024-12-12"));
  assert.ok(f11.missing_tail.every((d) => d > "2026-11-11"));
  assert.ok(f11.missing_interior.every((d) => d >= "2024-12-12" && d <= "2026-11-11"));

  // 7 before the instrument's first bar, 22 interior (16 export hole + 6 venue closures), 13 after the export.
  assert.equal(f11.missing_head.length, 7);
  assert.equal(f11.missing_tail.length, 13);
  assert.equal(f11.missing_interior.length, 22);

  assert.ok(f11.momentum_1s_usable < f11.sessions_priced, "a trailing change needs a second priced session");
  assert.ok(f11.momentum_5s_usable < f11.momentum_1s_usable, "five sessions back is stricter than one");
  assert.equal(f11.momentum_5s_first_session, "2024-12-18");
});

test("the window the audit measured is the window the model declares", () => {
  assert.deepEqual(audit.measurements.session_grid.window, ["2024-12-02", "2026-11-30"]);
  assert.equal(audit.measurements.session_grid.sessions, weekdays("2024-12-02", "2026-11-30").length);
  assert.equal(audit.measurements.session_grid.sessions, 521);
  const mix = audit.measurements.session_grid.offset_mix;
  assert.equal(mix.GMT + mix.BST, 521);
});

test("the F5 stored series reconciles against the accepted H.10 coverage record", () => {
  const coverage = JSON.parse(fs.readFileSync(COVERAGE, "utf8"));
  const closures = new Set(coverage.closures.dates.map((entry) => entry.date));
  const f5 = audit.measurements.f5;

  const upToStoredEnd = weekdays("2024-12-02", f5.stored_series_last);
  const closuresUpTo = upToStoredEnd.filter((date) => closures.has(date)).length;
  assert.equal(upToStoredEnd.length - closuresUpTo, f5.stored_sessions_inside_window_from_the_register);
  assert.equal(upToStoredEnd.length - closuresUpTo, 456);

  const tail = weekdays(f5.stored_series_last, "2026-11-30").filter((date) => date > f5.stored_series_last);
  assert.equal(tail.length, f5.sessions_after_the_stored_series_ends);
  assert.equal(tail.length, 46);
  assert.equal(tail.filter((date) => closures.has(date)).length, f5.closure_days_in_that_tail.length);
  assert.equal(tail.length - f5.closure_days_in_that_tail.length, f5.valued_weekdays_in_that_tail);
  assert.equal(f5.valued_weekdays_in_that_tail, 43);
  assert.deepEqual(f5.closure_days_in_that_tail, ["2026-10-12", "2026-11-11", "2026-11-26"]);
});

test("the F5 H1 bundle shortfall is exactly the sessions after run-v1's last session", () => {
  const broad = JSON.parse(fs.readFileSync(BROAD, "utf8"));
  const f5 = audit.measurements.f5;
  assert.equal(broad.records.length, f5.broad_bundle_records);
  assert.equal(broad.records[broad.records.length - 1].session_date, f5.broad_bundle_last_session);
  const covered = new Set(broad.records.map((record) => record.session_date));
  const missing = weekdays("2024-12-02", "2026-11-30").filter((date) => !covered.has(date));
  assert.equal(missing.length, f5.broad_bundle_missing_sessions);
  assert.equal(missing[0], f5.broad_bundle_first_missing);
  assert.equal(missing[missing.length - 1], f5.broad_bundle_last_missing);
  assert.equal(missing.length, 35);

  // The bundle's instrument is the Fed broad index, never the broker CFD.
  assert.equal(broad.instrument, "DTWEXBGS");
  assert.equal(broad.source, "Federal Reserve H.10");
});

test("every factor verdict is stated and no verdict claims ICE as held", () => {
  const factors = audit.compatibility.map((entry) => entry.factor);
  assert.deepEqual(factors, ["F5", "F11", "F12", "F13"]);
  for (const entry of audit.compatibility) {
    assert.ok(entry.verdict.length > 10, `${entry.factor} needs a stated verdict`);
    assert.ok(entry.not_compatible.length > 20, `${entry.factor} must name what may not be substituted`);
    assert.ok(entry.reuse_instruction.length > 20, `${entry.factor} must say how to reuse what is held`);
  }
  const ice = audit.artefacts.find((a) => a.id === "ice_official_documents");
  assert.equal(ice.values_held, 0, "no ICE cash-index value is held");
  const tape = audit.artefacts.find((a) => a.id === "ftmo_dxy_cash_h1_csv");
  assert.equal(tape.rights_recorded, "NONE_IN_THIS_REPOSITORY", "the absence of a right is recorded as an absence");
});

test("the register's own wording is quoted, and no verdict claims to close it", () => {
  const check = audit.register_requirement_check;
  assert.match(check.f11_requirement_quoted, /^Official ICE DXY cash observations/);
  assert.match(check.f12_requirement_quoted, /cutoff quote C/);
  assert.match(check.f13_requirement_quoted, /frozen sampling grid/);
  assert.match(check.sharpening_1, /does not close CH-F11/);
  assert.match(check.effect_on_this_audit, /UNRESOLVED/);
  // Whatever is reusable is a labelled proxy lane, never the official series.
  for (const entry of audit.compatibility) {
    if (entry.factor === "F5") continue;
    assert.match(entry.verdict, /broker CFD|HOURLY GRID|hourly resolution/i);
  }
});
