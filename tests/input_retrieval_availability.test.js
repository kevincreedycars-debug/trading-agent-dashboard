"use strict";

// The two cases the retrieval rules must never collapse, tested in both directions:
//   - a historical reconstruction is admissible when the source's declared publication clock places the
//     observation before the 05:00 London cutoff. It owes no receipt, so demanding a capture made years ago
//     for every reconstructed morning is a defect, not a safeguard;
//   - a contemporaneous capture needs a receipt from at or before that cutoff, and a capture taken after it is
//     a recent download that proves nothing about the morning.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const retrieval = require(path.join(ROOT, "lib", "layer1_backtesting", "input_retrieval"));
const registry = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "model_registry"));
const dataset = require(path.join(ROOT, "data", "usd-layer1-backtester", "run-v1.json"));
const artefact = require(path.join(ROOT, "data", "usd-layer1-backtester", "input-retrieval-v1.json"));

const entry = registry.requireModel("challenger_v1");
const fullSession = dataset.sessions.find((session) => entry.input_keys.every((key) => Number.isFinite(session.saved_inputs[key])));

function sourceWith({ lag = null, bound = null, verified = false } = {}) {
  return { known: true, publication: { declared_lag_business_days: lag, minimum_observed_staleness_business_days: bound, timing_verified: verified } };
}

function lateCapture(session) {
  const capturedAt = new Date(Date.parse(session.cutoff_at_utc) + 3600000).toISOString();
  return {
    schema_version: retrieval.CAPTURE_SCHEMA,
    fixture: false,
    date: session.date,
    cutoff_at_utc: session.cutoff_at_utc,
    captured_at: capturedAt,
    entries: entry.input_keys.map((key) => ({
      key,
      value: session.saved_inputs[key],
      receipt_id: `receipt-${key}`,
      captured_at: capturedAt
    }))
  };
}

function corpusOf(doc) {
  return {
    files: ["late.json"],
    captures: new Map([[doc.date, new Map(doc.entries.map((item) => [item.key, Object.assign({ capture_file: "late.json", fixture: false }, item)]))]]),
    rejected: [],
    fixtures: 0,
    usable: doc.entries.length
  };
}

test("a declared publication clock admits a reconstruction without a receipt", () => {
  const published = retrieval.availabilityFor({
    source: sourceWith({ lag: 1 }),
    present: true,
    staleness: 1,
    receipted: false,
    captureState: "no_capture"
  });
  assert.equal(published.kind, "published_before_cutoff");
  assert.equal(published.strength, "publication_clock_declared");
  assert.equal(published.receipt_required, false);
  assert.match(published.statement, /without a receipt being owed/);

  const verified = retrieval.availabilityFor({
    source: sourceWith({ bound: 3, verified: true }),
    present: true,
    staleness: 3,
    receipted: false,
    captureState: "no_capture"
  });
  assert.equal(verified.kind, "published_before_cutoff");
  assert.equal(verified.strength, "publication_clock_verified");
});

test("an observation younger than its own declared lag is not shown to be published", () => {
  const undetermined = retrieval.availabilityFor({
    source: sourceWith({ lag: 2 }),
    present: true,
    staleness: 1,
    receipted: false,
    captureState: "no_capture"
  });
  assert.equal(undetermined.kind, "undetermined");
  assert.equal(undetermined.strength, "none");
  assert.match(undetermined.statement, /not established/);

  const undated = retrieval.availabilityFor({
    source: sourceWith({ lag: 1 }),
    present: true,
    staleness: null,
    receipted: false,
    captureState: "no_capture"
  });
  assert.equal(undated.kind, "undetermined");
  assert.match(undated.statement, /undated/);
});

test("a capture taken after the cutoff is a recent download and evidences nothing", () => {
  const recent = retrieval.availabilityFor({
    source: { known: true, publication: {} },
    present: true,
    staleness: 1,
    receipted: false,
    captureState: retrieval.CAPTURE_STATES.afterCutoff
  });
  assert.equal(recent.kind, "recent_download_only");
  assert.equal(recent.strength, "none");
  assert.match(recent.statement, /not evidence that the value was available at the cutoff/);
});

test("a capture at or before the cutoff with a receipt is the only contemporaneous evidence", () => {
  const receipted = retrieval.availabilityFor({
    source: sourceWith({ lag: 1 }),
    present: true,
    staleness: 1,
    receipted: true,
    captureState: retrieval.CAPTURE_STATES.usable
  });
  assert.equal(receipted.kind, "contemporaneous_capture");
  assert.match(receipted.statement, /recorded retrieval rather than a reconstruction/);
});

test("the committed panel supports historical availability and claims no capture", () => {
  const morning = retrieval.retrieveMorning({ date: fullSession.date, session: fullSession, contract: entry.input_contract });
  assert.equal(morning.summary.contemporaneous, 0);
  assert.equal(morning.availability.claim, "historical_availability_supported");
  assert.equal(morning.availability.kinds.contemporaneous_capture, 0);
  assert.equal(morning.availability.kinds.published_before_cutoff, morning.availability.keys_with_a_value);
  assert.match(morning.availability.statement, /no receipt is owed by a reconstruction/);

  const model = artefact.models.challenger_v1;
  assert.equal(model.availability.state, "historical_availability_supported");
  assert.equal(model.availability.keys.contemporaneous_capture, 0);
  assert.equal(model.availability.keys.undetermined, 0);
  assert.equal(model.availability.keys.published_before_cutoff, model.totals.key_values_present);
  assert.ok(model.availability.publication_clocks.declared_only > 0, "declared clocks are counted as declared");
  assert.ok(model.availability.publication_clocks.verified > 0, "verified clocks are counted as verified");
});

test("a recent download does not turn a reconstruction into a capture", () => {
  const morning = retrieval.retrieveMorning({
    date: fullSession.date,
    session: fullSession,
    contract: entry.input_contract,
    captures: corpusOf(lateCapture(fullSession))
  });
  assert.equal(morning.summary.contemporaneous, 0);
  assert.equal(morning.summary.after_cutoff_captures, morning.keys.length);
  // The clock already answers the availability question, so the late capture is neither promoted to evidence
  // nor allowed to erase an availability the source clock establishes.
  assert.equal(morning.availability.claim, "historical_availability_supported");
  for (const key of morning.keys) {
    assert.notEqual(key.availability.kind, "contemporaneous_capture");
    assert.equal(key.receipt, null);
  }
});

test("a recent download on an unclocked key leaves availability unestablished", () => {
  const session = {
    date: "2024-01-10",
    cutoff_at_utc: "2024-01-10T05:00:00.000Z",
    saved_inputs: { unclocked_key: 4.2 },
    input_meta: [["unclocked_key", "2024-01-09", 1, 0]],
    source_legend: []
  };
  const stubDataset = { generated_at: "2024-01-11T00:00:00Z", run: { run_version: "stub" }, sessions: [session] };
  const stubRegistry = {
    ENTRIES: [{
      key: "stub",
      identity: "stub",
      label: "Stub",
      role: "control",
      kind: "model",
      input_keys: ["unclocked_key"],
      input_contract: { contract_version: "stub", keys: [{ key: "unclocked_key" }] }
    }]
  };
  const capturedAt = "2024-01-10T09:00:00.000Z";
  const corpus = {
    files: ["late.json"],
    captures: new Map([[session.date, new Map([["unclocked_key", { key: "unclocked_key", value: 4.2, captured_at: capturedAt, receipt_id: "receipt-1", capture_file: "late.json", fixture: false }]])]]),
    rejected: [],
    fixtures: 0,
    usable: 1
  };
  const built = retrieval.buildRetrievalArtefact({ dataset: stubDataset, registry: stubRegistry, captures: corpus, generatedAt: "2024-01-11T00:00:00Z" });
  const model = built.models.stub;
  assert.equal(model.availability.keys.recent_download_only, 1);
  assert.equal(model.availability.keys.published_before_cutoff, 0);
  assert.equal(model.availability.state, "recent_download_only");
  assert.equal(model.availability.keys.contemporaneous_capture, 0);
  assert.match(model.availability.statement, /recent download/);
});

test("a declared clock is never printed as a verified one", () => {
  const declared = retrieval.availabilityFor({
    source: sourceWith({ lag: 1, verified: false }),
    present: true,
    staleness: 1,
    receipted: false,
    captureState: "no_capture"
  });
  assert.equal(declared.timing_verified, false);
  assert.equal(declared.strength, "publication_clock_declared");
  assert.match(declared.statement, /declared publication lag/);
});
