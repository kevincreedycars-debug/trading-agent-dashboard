/**
 * The input contract and the two-year window.
 *
 * These tests guard the two artefacts the collection workflow is built against: that every factor row is mapped
 * to a named series or is deliberately unmeasurable, that the two contracts stay separate, and that the window is
 * an explicit two-year window rather than the 725-morning research panel by another name.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  WINDOW,
  SERIES,
  UNRESOLVED,
  buildContract,
  buildWindow,
  eligibleSessions,
  weekdayOnOrAfter,
  serialise,
  main,
} = require("../scripts/build_usd_l1_input_contract");

const ROOT = path.resolve(__dirname, "..");
const CONTRACT_FILE = path.join(ROOT, "data", "usd-layer1-inputs", "contract-v1.json");
const WINDOW_FILE = path.join(ROOT, "data", "usd-layer1-inputs", "window-v1.json");

test("the contract names both models and keeps their vocabularies apart", () => {
  const payload = buildContract();
  assert.equal(payload.schema_version, "usd-l1-input-contract-v1");
  assert.equal(payload.research_only, true);
  assert.equal(payload.models.length, 2);

  const book = payload.models.find((model) => model.role === "intended_book");
  const h1 = payload.models.find((model) => model.role === "h1_candidate");
  assert.equal(book.key, "usd_candidate_25f_v1");
  assert.equal(book.version, "usd-l1-factor-rulebook-v1.0.0");
  assert.equal(book.status, "FROZEN_EXPERIMENTAL");
  assert.equal(book.fields, 23);
  assert.equal(h1.key, "usd_l1_25f_h1");
  assert.equal(h1.version, "USD-L1-25F-H1-v0.1.0");
  assert.equal(h1.fields, 9);
  // Neither contract is presented as the other, and the fields are not pooled into one denominator.
  assert.notEqual(book.fields, h1.fields);
  assert.match(book.note, /no unit and no operand depth/);
  assert.match(h1.note, /input-status-v1\.json audits/);
});

test("all 25 factor rows are mapped, excluded or named as unmeasurable", () => {
  const payload = buildContract();
  assert.equal(payload.factors.length, 25);
  assert.equal(payload.counts.factors, 25);
  assert.equal(payload.counts.factors_with_inputs, 18);
  assert.equal(payload.counts.factors_without_inputs, 7);

  const states = payload.factors.reduce((totals, factor) => {
    totals[factor.state] = (totals[factor.state] || 0) + 1;
    return totals;
  }, {});
  assert.deepEqual(states, { collectable: 11, blocked: 10, excluded: 2, unmeasurable: 2 });

  for (const factor of payload.factors) {
    if (factor.state === "excluded" || factor.state === "unmeasurable") {
      assert.equal(factor.series.length, 0, `${factor.id} claims a series but is ${factor.state}`);
      assert.ok(factor.role === "excluded" || factor.role === "event_missing", `${factor.id} role ${factor.role}`);
    } else {
      assert.ok(factor.series.length > 0, `${factor.id} has no series`);
      for (const id of factor.series) {
        assert.ok(SERIES.some((series) => series.id === id), `${factor.id} names unknown series ${id}`);
      }
    }
    assert.ok(factor.name, `${factor.id} has no name from the package row`);
  }

  // The rows the book derives from an archive rather than a market field are not called unmeasurable.
  const fedBias = payload.factors.find((factor) => factor.id === "live.f8-fed-bias");
  assert.equal(fedBias.state, "collectable");
  assert.deepEqual(fedBias.series, ["fomc_statement_archive"]);
  const releases = payload.factors.find((factor) => factor.id === "calendar.known-releases-between-cutoff-and-endpoint");
  assert.deepEqual(releases.series, ["us_release_schedule"]);
  assert.equal(releases.state, "blocked", "only FOMC is archived, so the calendar is not collectable yet");
  assert.ok(releases.unresolved.includes("U6"));
});

test("every book field resolves to a series and carries the age policy that governs it", () => {
  const payload = buildContract();
  assert.equal(payload.book_fields.length, 23);
  for (const field of payload.book_fields) {
    assert.ok(field.series, `${field.id} has no series`);
    assert.ok(SERIES.some((series) => series.id === field.series), `${field.id} names unknown series ${field.series}`);
    assert.ok(field.unit, `${field.id} has no unit`);
    assert.ok(field.form, `${field.id} has no form`);
    assert.ok(field.observations_required >= 1, `${field.id} declares no operand depth`);
    assert.ok(Number.isFinite(field.max_age_business_days), `${field.id} has no max age`);
    assert.ok(field.required_by.length > 0, `${field.id} is read by no factor`);
    assert.match(field.declared_by, /input_ages$/);
  }
  // The five-interval transforms need six observations, and the vol feature needs its 120 bars.
  assert.equal(payload.book_fields.find((field) => field.id === "us_2y_d5_bps").observations_required, 6);
  assert.equal(payload.book_fields.find((field) => field.id === "fx_eurusd_volatility_120h_pct").observations_required, 120);
  assert.equal(payload.book_fields.find((field) => field.id === "us_de_2y_spread_d5_bps").observations_required, 6);
});

test("the nine H1 inputs each resolve to exactly one series", () => {
  const payload = buildContract();
  assert.equal(payload.h1_inputs.length, 9);
  assert.deepEqual(
    payload.h1_inputs.map((input) => input.key),
    ["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]
  );
  for (const input of payload.h1_inputs) {
    assert.equal(input.series.length, 1, `${input.key} resolves to ${input.series.length} series`);
    assert.ok(input.min_operands >= 1, `${input.key} has no operand depth`);
    assert.ok(Number.isFinite(input.max_age_hours), `${input.key} has no freshness window`);
  }
  // The ICE input is the one with a zero-hour window: it is the 05:00 fixing itself, not a carried print.
  assert.equal(payload.h1_inputs.find((input) => input.key === "ice").max_age_hours, 0);
  assert.equal(payload.h1_inputs.find((input) => input.key === "vix").max_age_hours, 96);
  assert.equal(payload.h1_inputs.find((input) => input.key === "gold").reachability, "licensed");
  assert.equal(payload.h1_inputs.find((input) => input.key === "ice").reachability, "licensed");
  assert.equal(payload.h1_inputs.find((input) => input.key === "calendar").reachability, "partial");
});

test("two instruments that must never stand in for each other are declared as such", () => {
  const payload = buildContract();
  const gold = payload.series.find((series) => series.id === "xauusd_h1_tape");
  const lbma = payload.series.find((series) => series.id === "lbma_gold_pm_usd");
  assert.deepEqual(gold.not_interchangeable_with, ["lbma_gold_pm_usd"]);
  assert.deepEqual(lbma.not_interchangeable_with, ["xauusd_h1_tape"]);
  assert.notEqual(gold.instrument, lbma.instrument);
  assert.equal(gold.source, "cached one-hour tape (config decision rules: 'Cached XAU/USD H1, labelled as the Coinbase quote')");

  const nasdaq = payload.series.find((series) => series.id === "nasdaq100_h1_tape");
  const qqq = payload.series.find((series) => series.id === "nasdaq_qqq_official_close");
  assert.deepEqual(nasdaq.not_interchangeable_with, ["nasdaq_qqq_official_close"]);
  assert.deepEqual(qqq.not_interchangeable_with, ["nasdaq100_h1_tape"]);

  // The absent series cannot be read as a measured value: it declares no unit.
  const absent = payload.series.filter((series) => series.reachability === "absent");
  assert.equal(absent.length, 1);
  assert.equal(absent[0].units, "undefined");
});

test("the unresolved list is explicit and actionable", () => {
  const payload = buildContract();
  assert.ok(UNRESOLVED.length >= 10);
  assert.equal(payload.counts.unresolved, UNRESOLVED.length);
  assert.equal(new Set(UNRESOLVED.map((item) => item.id)).size, UNRESOLVED.length, "duplicate ids");
  for (const item of UNRESOLVED) {
    assert.ok(item.id && item.scope && item.what && item.why && item.next_action, `${item.id} is incomplete`);
  }
  // The storage gap is the one that would let collection succeed while every package stayed unclocked.
  const storage = UNRESOLVED.find((item) => item.id === "U12");
  assert.match(storage.next_action, /supabase\/migrations\/20261124_usd_l1_input_observations\.sql/);
  assert.ok(
    fs.existsSync(path.join(ROOT, "supabase", "migrations", "20261124_usd_l1_input_observations.sql")),
    "the migration named by U12 does not exist"
  );
});

test("the window is two explicit years, not the 725-morning panel", () => {
  const payload = buildWindow();
  assert.equal(payload.schema_version, "usd-l1-input-window-v1");
  assert.equal(payload.window.start, "2024-10-14");
  assert.equal(payload.window.end, "2026-10-12");
  assert.equal(payload.window.requested_start, "2024-10-12");
  assert.equal(payload.window.requested_years, 2);
  assert.equal(payload.window.session_count, 521);
  assert.equal(payload.window.holiday_exclusions, 0);

  assert.equal(payload.overlap.panel_sessions, 725);
  assert.equal(payload.overlap.shared_dates, 521);
  assert.equal(payload.overlap.panel_dates_outside_window, 204);
  assert.notEqual(payload.overlap.panel_start, payload.window.start);
  assert.match(payload.overlap.note, /The window is not the panel/);
});

test("every session carries its own 05:00 London cutoff and a 24-hour endpoint", () => {
  const payload = buildWindow();
  assert.equal(payload.sessions.length, 521);
  for (const session of payload.sessions) {
    const day = new Date(`${session.date}T00:00:00.000Z`).getUTCDay();
    assert.ok(day >= 1 && day <= 5, `${session.date} is a weekend`);
    assert.equal(session.window_hours, 24, `${session.date} is not a 24-hour session`);
    assert.equal(Date.parse(session.endpoint_at_utc) - Date.parse(session.cutoff_at_utc), 86400000);
    const cutoff = new Date(session.cutoff_at_utc);
    assert.equal(cutoff.getUTCMinutes(), 0);
    assert.ok([4, 5].includes(cutoff.getUTCHours()), `${session.date} cutoff ${session.cutoff_at_utc} is not 05:00 London`);
    assert.ok(["BST", "GMT"].includes(session.cutoff_offset_abbrev));
  }
  assert.deepEqual(payload.window.cutoff_offsets, { BST: 301, GMT: 220 });

  // Both sides of a DST boundary are represented, so a fixed offset would fail this.
  const summer = payload.sessions.find((session) => session.date === "2024-10-14");
  const winter = payload.sessions.find((session) => session.date === "2025-01-06");
  assert.equal(summer.cutoff_at_utc, "2024-10-14T04:00:00.000Z");
  assert.equal(winter.cutoff_at_utc, "2025-01-06T05:00:00.000Z");
});

test("collection starts before the window so lookbacks are complete on day one", () => {
  const payload = buildWindow();
  assert.equal(payload.collection.start, "2024-09-16");
  assert.equal(payload.collection.lead_days, 30);
  assert.ok(Date.parse(payload.collection.start) <= Date.parse(payload.window.start) - 28 * 86400000);
  assert.match(payload.collection.basis, /120 hourly bars/);
  assert.match(payload.collection.basis, /Bundesbank T\+1/);
  assert.equal(payload.collection.start, weekdayOnOrAfter("2024-09-14"));
});

test("the eligible session generator returns weekdays only and snaps forward", () => {
  assert.equal(weekdayOnOrAfter("2024-10-12"), "2024-10-14");
  assert.equal(weekdayOnOrAfter("2024-10-14"), "2024-10-14");
  const week = eligibleSessions("2024-10-12", "2024-10-20");
  assert.deepEqual(week, ["2024-10-14", "2024-10-15", "2024-10-16", "2024-10-17", "2024-10-18"]);
  assert.equal(eligibleSessions("2024-10-14", "2026-10-12").length, 521);
});

test("the committed artefacts are a rebuild of the committed inputs", () => {
  assert.ok(fs.existsSync(CONTRACT_FILE), "contract-v1.json is missing");
  assert.ok(fs.existsSync(WINDOW_FILE), "window-v1.json is missing");
  assert.equal(fs.readFileSync(CONTRACT_FILE, "utf8"), serialise(buildContract()));
  assert.equal(fs.readFileSync(WINDOW_FILE, "utf8"), serialise(buildWindow()));
});

test("a rebuild is byte-identical twice in a row", () => {
  assert.equal(serialise(buildContract()), serialise(buildContract()));
  assert.equal(serialise(buildWindow()), serialise(buildWindow()));
});

test("the builder rejects an unknown flag and honours --help", () => {
  assert.equal(main(["--nonsense"]), 2);
  assert.equal(main(["--help"]), 0);
  assert.equal(WINDOW.end, "2026-10-12");
});
