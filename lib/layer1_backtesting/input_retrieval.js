"use strict";

/**
 * Historical input retrieval through a model's declared input contract (research only).
 *
 * The committed panel is a reconstruction: its values are the latest published prints aligned to the 05:00
 * cutoff after the fact. That is enough to replay a decision and not enough to claim the value was knowable
 * at the cutoff. This module keeps the two apart.
 *
 * For every key a model declares it returns:
 *   - the source the declared catalogue names, with its provider, series and publication lag;
 *   - the saved value, its observation date and the clock the panel carries (timestamp, date only, none);
 *   - a reconstruction digest that identifies exactly the value that was replayed;
 *   - a receipt only when a contemporaneous capture exists, was taken at or before the cutoff, and matches
 *     the saved value. No capture means no receipt - never a placeholder, never a hash presented as one.
 *
 * A capture that disagrees with the panel is reported as a conflict and neither value is chosen silently.
 * A capture taken after the cutoff is reported as unusable rather than back-dated.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const sources = require("./input_sources");

const RETRIEVAL_VERSION = "usd-l1-input-retrieval-v1";
const CAPTURE_SCHEMA = "usd-l1-input-capture-v1";
const CAPTURE_DIR = path.join(__dirname, "..", "..", "data", "usd-layer1-backtester", "captures");

const MODES = Object.freeze({
  contemporaneous: "contemporaneous_capture",
  reconstructed: "reconstructed_panel",
  unavailable: "unavailable"
});

const CAPTURE_STATES = Object.freeze({
  none: "no_capture",
  usable: "usable",
  conflict: "value_conflict",
  afterCutoff: "captured_after_cutoff",
  noReceipt: "capture_without_receipt",
  fixture: "fixture_capture_ignored",
  malformed: "malformed_capture"
});

/**
 * How a morning value's availability at the cutoff is evidenced.
 *
 * Two different questions are kept apart here, because conflating them is the mistake this module exists to
 * prevent:
 *   - a *contemporaneous capture* is a retrieval that happened: it needs a capture taken at or before the
 *     cutoff, matching the replayed value, carrying a receipt id;
 *   - a *historical reconstruction* is a value rebuilt after the fact from a source whose declared publication
 *     lag puts the observation in the public domain before the cutoff. It is admissible without a receipt, and
 *     demanding one would require a capture made years ago for every reconstructed morning.
 *
 * A capture taken *after* the cutoff is a recent download. It says what the value is now, not that it was
 * available then, so it never counts as availability evidence on its own. Timing that is declared rather than
 * verified is reported as declared, never promoted to verified.
 */
const AVAILABILITY_KINDS = Object.freeze({
  receipted: "contemporaneous_capture",
  published: "published_before_cutoff",
  recentDownload: "recent_download_only",
  unavailable: "no_value",
  undetermined: "undetermined"
});

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => canonical(entry)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

/** Read the capture corpus. A missing directory is an empty corpus, not an error. */
function loadCaptures({ dir = CAPTURE_DIR, allowFixtures = false } = {}) {
  const corpus = { files: [], captures: new Map(), rejected: [], fixtures: 0, usable: 0 };
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".json")).sort();
  } catch (error) {
    return corpus;
  }
  for (const name of names) {
    const file = path.join(dir, name);
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      corpus.rejected.push({ file: name, reason: `not readable JSON: ${error.message}` });
      continue;
    }
    corpus.files.push(name);
    if (doc.schema_version !== CAPTURE_SCHEMA) {
      corpus.rejected.push({ file: name, reason: `unexpected schema ${doc.schema_version}` });
      continue;
    }
    if (doc.fixture === true) {
      corpus.fixtures += 1;
      if (!allowFixtures) continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(doc.date || ""))) {
      corpus.rejected.push({ file: name, reason: "capture has no real YYYY-MM-DD date" });
      continue;
    }
    const entries = Array.isArray(doc.entries) ? doc.entries : [];
    for (const entry of entries) {
      if (!entry || typeof entry.key !== "string") {
        corpus.rejected.push({ file: name, reason: "an entry carries no key" });
        continue;
      }
      const byKey = corpus.captures.get(doc.date) || new Map();
      byKey.set(entry.key, Object.assign({ capture_file: name, fixture: doc.fixture === true }, entry, {
        captured_at: entry.captured_at || doc.captured_at || null,
        cutoff_at_utc: doc.cutoff_at_utc || null
      }));
      corpus.captures.set(doc.date, byKey);
      corpus.usable += 1;
    }
  }
  return corpus;
}

function keysOf(contract) {
  const rows = (contract && Array.isArray(contract.keys)) ? contract.keys : [];
  return rows.map((row) => (typeof row === "string" ? row : row && row.key)).filter(Boolean);
}

/**
 * Decide how one key's availability at the cutoff is evidenced, without ever inventing it.
 *
 * The declared publication lag is the only clock this checkout has for a reconstruction, so it is used as
 * declared: `timing_verified` records whether the publisher's time was actually confirmed, and a declared lag is
 * never printed as a verified one. When the lag is unknown, or the observation is younger than its own lag, no
 * availability claim is made and the key is reported as undetermined rather than assumed.
 */
function availabilityFor({ source, present, staleness, receipted, captureState }) {
  const publication = (source && source.publication) || {};
  const lag = Number.isFinite(publication.declared_lag_business_days) ? publication.declared_lag_business_days : null;
  const bound = Number.isFinite(publication.minimum_observed_staleness_business_days)
    ? publication.minimum_observed_staleness_business_days
    : null;
  const verified = publication.timing_verified === true;
  const age = Number.isFinite(staleness) ? staleness : null;
  const base = {
    publication_lag_business_days: lag,
    minimum_observed_staleness_business_days: bound,
    observation_age_business_days: age,
    timing_verified: verified,
    receipt_required: false
  };
  if (!present) {
    return Object.assign(base, {
      kind: AVAILABILITY_KINDS.unavailable,
      strength: "none",
      statement: "no value is replayed for this key on this morning, so there is nothing to date"
    });
  }
  if (receipted) {
    return Object.assign(base, {
      kind: AVAILABILITY_KINDS.receipted,
      strength: verified ? "receipt_verified" : "receipt",
      statement:
        "a capture taken at or before the cutoff matches this value and carries a receipt, so the availability is a recorded retrieval rather than a reconstruction"
    });
  }
  if (lag !== null && age !== null && age >= lag) {
    return Object.assign(base, {
      kind: AVAILABILITY_KINDS.published,
      strength: verified ? "publication_clock_verified" : "publication_clock_declared",
      statement: `reconstructed from a source whose declared publication lag is ${lag} business day(s) and whose observation is ${age} business day(s) old at the cutoff, so it was published before the cutoff without a receipt being owed`
    });
  }
  if (lag === null && bound !== null && age !== null && age >= bound) {
    return Object.assign(base, {
      kind: AVAILABILITY_KINDS.published,
      strength: verified ? "publication_clock_verified" : "observed_staleness_bound",
      statement: `reconstructed from a source that publishes on a schedule rather than after a fixed lag; the inventory records this series as never fresher than ${bound} business day(s) at the cutoff and this observation is ${age} business day(s) old, so its release precedes the cutoff`
    });
  }
  if (captureState === CAPTURE_STATES.afterCutoff) {
    return Object.assign(base, {
      kind: AVAILABILITY_KINDS.recentDownload,
      strength: "none",
      statement:
        "the only capture of this key was taken after the cutoff, which is a recent download and not evidence that the value was available at the cutoff"
    });
  }
  return Object.assign(base, {
    kind: AVAILABILITY_KINDS.undetermined,
    strength: "none",
    statement:
      lag === null && bound === null
        ? "the source declares no publication lag and no observed staleness bound, so availability at the cutoff is not established"
        : `the observation is ${age === null ? "undated" : `${age} business day(s) old`} against a ${lag !== null ? `declared ${lag}-business-day lag` : `minimum observed staleness of ${bound} business day(s)`}, so publication before the cutoff is not established`
  });
}

/**
 * Decide what one key's evidence is, without ever inventing one.
 *
 * The saved value must agree exactly with the capture. A capture naming the same key with a different value
 * is a conflict: the panel and the capture disagree about history, and choosing one would hide that.
 */
function assessKey({ key, saved, observedAt, staleness, legend, cutoff, capture, allowFixtures }) {
  const source = sources.sourceFor(key);
  const present = typeof saved === "number" && Number.isFinite(saved);
  const base = {
    key,
    present,
    value: present ? saved : null,
    observed_at: observedAt || null,
    staleness_business_days: Number.isFinite(staleness) ? staleness : null,
    clock: observedAt && String(observedAt).includes("T") ? "timestamp" : (observedAt ? "date_only" : "none"),
    source: {
      known: source.known,
      provider: source.provider,
      series: source.series,
      frequency: source.frequency,
      units: source.units,
      transform: source.transform,
      parents: source.parents,
      publication: source.publication,
      revision_note: source.revision_note
    },
    panel_source_legend: legend || null,
    receipt: null,
    capture_state: CAPTURE_STATES.none,
    capture_detail: null
  };
  if (!present) {
    return Object.assign(base, {
      mode: MODES.unavailable,
      reconstruction_digest: null,
      availability: availabilityFor({ source, present: false, staleness, receipted: false, captureState: null }),
      statement: "no saved value exists for this key on this morning; nothing is filled and nothing is estimated"
    });
  }
  const reconstruction = sha256(canonical({
    date: base.observed_at,
    key,
    value: saved,
    observed_at: observedAt || null,
    source: { provider: source.provider, series: source.series }
  }));
  let captureState = CAPTURE_STATES.none;
  let detail = null;
  let usable = false;
  if (capture) {
    if (capture.fixture === true && !allowFixtures) {
      captureState = CAPTURE_STATES.fixture;
      detail = "a labelled fixture capture is present and is ignored by a research artefact";
    } else if (!capture.captured_at || !Number.isFinite(Date.parse(capture.captured_at))) {
      captureState = CAPTURE_STATES.malformed;
      detail = "the capture carries no parseable captured_at";
    } else if (cutoff && Number.isFinite(Date.parse(cutoff)) && Date.parse(capture.captured_at) > Date.parse(cutoff)) {
      captureState = CAPTURE_STATES.afterCutoff;
      detail = `captured ${capture.captured_at}, after the ${cutoff} cutoff`;
    } else if (typeof capture.value !== "number" || !Number.isFinite(capture.value) || capture.value !== saved) {
      captureState = CAPTURE_STATES.conflict;
      detail = "the capture and the committed panel disagree on this value; neither is chosen silently";
    } else if (!capture.receipt_id) {
      captureState = CAPTURE_STATES.noReceipt;
      detail = "the capture carries no receipt id, so it cannot evidence a retrieval";
    } else {
      captureState = CAPTURE_STATES.usable;
      usable = true;
    }
  }
  if (usable) {
    return Object.assign(base, {
      mode: MODES.contemporaneous,
      capture_state: captureState,
      capture_detail: null,
      reconstruction_digest: reconstruction,
      availability: availabilityFor({ source, present: true, staleness, receipted: true, captureState }),
      receipt: {
        receipt_id: capture.receipt_id,
        captured_at: capture.captured_at,
        publication_at: capture.publication_at || null,
        provider: capture.provider || source.provider,
        series: capture.series || source.series,
        capture_file: capture.capture_file,
        digest: sha256(canonical({ key, value: saved, captured_at: capture.captured_at, receipt_id: capture.receipt_id }))
      },
      statement: "a contemporaneous capture exists for this key, taken at or before the cutoff, and it matches the saved value"
    });
  }
  return Object.assign(base, {
    mode: MODES.reconstructed,
    capture_state: captureState,
    capture_detail: detail,
    reconstruction_digest: reconstruction,
    availability: availabilityFor({ source, present: true, staleness, receipted: false, captureState }),
    statement:
      "reconstructed from the committed panel and not a contemporaneous capture: the value was aligned to this cutoff after the fact, so this digest identifies what was replayed and is not a retrieval receipt"
  });
}

/**
 * Summarise how a set of keys evidences availability at the cutoff.
 *
 * The claim is about the keys that carry a value: a missing key is a missing input, reported separately, and is
 * never allowed to make availability look established or unestablished. A receipt is owed only by a
 * contemporaneous claim; a reconstruction whose declared publication clock places it before the cutoff is
 * admissible on its own.
 */
function availabilitySummary(keys) {
  const present = keys.filter((entry) => entry.present);
  const count = (kind) => present.filter((entry) => entry.availability && entry.availability.kind === kind).length;
  const kinds = {
    contemporaneous_capture: count(AVAILABILITY_KINDS.receipted),
    published_before_cutoff: count(AVAILABILITY_KINDS.published),
    recent_download_only: count(AVAILABILITY_KINDS.recentDownload),
    undetermined: count(AVAILABILITY_KINDS.undetermined)
  };
  const verified = present.filter((entry) => entry.availability && entry.availability.strength === "publication_clock_verified").length;
  const declaredOnly = present.filter((entry) => entry.availability && entry.availability.strength === "publication_clock_declared").length;
  let claim;
  if (!present.length) claim = "unavailable";
  else if (kinds.contemporaneous_capture === present.length) claim = "contemporaneous_availability_established";
  else if (kinds.contemporaneous_capture + kinds.published_before_cutoff === present.length) {
    claim = "historical_availability_supported";
  } else claim = "availability_not_established";
  return {
    keys_with_a_value: present.length,
    kinds,
    publication_clocks: { verified, declared_only: declaredOnly },
    claim,
    statement:
      claim === "contemporaneous_availability_established"
        ? "every key with a value carries a capture taken at or before the cutoff that matches the replayed value and carries a receipt"
        : claim === "historical_availability_supported"
          ? "every key with a value is either receipted or reconstructed from a source whose declared publication lag places the observation before the cutoff; no receipt is owed by a reconstruction"
          : claim === "unavailable"
            ? "no key carries a value on this morning, so availability is not asserted either way"
            : "at least one key with a value is neither receipted nor shown by its declared publication clock to have been published before the cutoff, so availability is not established"
  };
}

/** Retrieve every key one model declares for one morning. */
function retrieveMorning({ date, session, contract, captures = null, allowFixtures = false } = {}) {
  if (!session) {
    return {
      version: RETRIEVAL_VERSION,
      date: date || null,
      present: false,
      keys: [],
      summary: { keys: 0, present: 0, missing: 0, contemporaneous: 0, reconstructed: 0, conflicts: 0, claim: "unavailable" },
      statement: "the morning is not in the committed panel; a missing morning is a refusal, not a value"
    };
  }
  const cutoff = session.cutoff_at_utc || null;
  const legend = Array.isArray(session.source_legend) ? session.source_legend : [];
  const meta = new Map();
  for (const entry of Array.isArray(session.input_meta) ? session.input_meta : []) {
    if (!Array.isArray(entry) || typeof entry[0] !== "string") continue;
    const [key, observedAt, staleness, sourceIndex] = entry;
    meta.set(key, {
      observed_at: observedAt || null,
      staleness_business_days: Number.isFinite(staleness) ? staleness : null,
      legend: Array.isArray(legend) && Number.isInteger(sourceIndex) ? legend[sourceIndex] || null : null
    });
  }
  const values = session.saved_inputs || session.values || {};
  const dayCaptures = captures && captures.captures ? captures.captures.get(date) : null;
  const keys = keysOf(contract).map((key) => {
    const metaEntry = meta.get(key) || {};
    const source = sources.sourceFor(key);
    let observedAt = metaEntry.observed_at || null;
    let staleness = metaEntry.staleness_business_days;
    // A derived value has no print of its own, and the panel does not always carry a staleness row for it.
    // Its declared parents do, so the derived key inherits the oldest leg's age: that is the same rule the
    // source catalogue states in its revision note, applied rather than assumed.
    if ((observedAt === null || !Number.isFinite(staleness)) && Array.isArray(source.parents) && source.parents.length) {
      const legs = source.parents.map((parent) => meta.get(parent)).filter(Boolean);
      if (legs.length === source.parents.length) {
        if (observedAt === null) {
          observedAt = legs.map((leg) => leg.observed_at).filter(Boolean).sort()[0] || null;
        }
        if (!Number.isFinite(staleness)) {
          const ages = legs.map((leg) => leg.staleness_business_days).filter((age) => Number.isFinite(age));
          if (ages.length === legs.length) staleness = Math.max(...ages);
        }
      }
    }
    return assessKey({
      key,
      saved: values[key],
      observedAt,
      staleness,
      legend: metaEntry.legend || null,
      cutoff,
      capture: dayCaptures ? dayCaptures.get(key) || null : null,
      allowFixtures
    });
  });
  const summary = {
    keys: keys.length,
    present: keys.filter((entry) => entry.present).length,
    missing: keys.filter((entry) => !entry.present).length,
    contemporaneous: keys.filter((entry) => entry.mode === MODES.contemporaneous).length,
    reconstructed: keys.filter((entry) => entry.mode === MODES.reconstructed).length,
    conflicts: keys.filter((entry) => entry.capture_state === CAPTURE_STATES.conflict).length,
    after_cutoff_captures: keys.filter((entry) => entry.capture_state === CAPTURE_STATES.afterCutoff).length,
    timestamped: keys.filter((entry) => entry.clock === "timestamp").length,
    date_only: keys.filter((entry) => entry.clock === "date_only").length
  };
  summary.claim = summary.keys > 0 && summary.contemporaneous === summary.keys
    ? "contemporaneous_availability_established"
    : "availability_not_established";
  const availability = availabilitySummary(keys);
  return {
    version: RETRIEVAL_VERSION,
    date,
    cutoff_at_utc: cutoff,
    present: true,
    keys,
    summary,
    availability,
    statement: summary.claim === "contemporaneous_availability_established"
      ? "every declared key carries a contemporaneous capture before the cutoff that matches the replayed value"
      : "at least one declared key is a reconstruction rather than a contemporaneous capture, so historical availability is not established for this morning"
  };
}

/**
 * Aggregate retrieval evidence per model over the committed panel.
 *
 * The artefact stores counts, one source declaration per key and a digest of each replayed series. It never
 * stores a receipt it did not receive: with an empty capture corpus every key is `reconstructed_panel` and
 * the availability claim is `not_established`, which is the truthful state of this checkout.
 */
function buildRetrievalArtefact({ dataset, registry, captures = null, allowFixtures = false, generatedAt = null } = {}) {
  if (!dataset || !Array.isArray(dataset.sessions)) throw new Error("retrieval needs the committed panel");
  if (!registry || !Array.isArray(registry.ENTRIES)) throw new Error("retrieval needs the model registry");
  const corpus = captures || loadCaptures({ allowFixtures });
  const sessions = dataset.sessions;
  const models = {};
  for (const entry of registry.ENTRIES) {
    const contract = entry.input_contract || {};
    const catalogue = sources.catalogueFor(entry.input_keys);
    const rows = new Map(catalogue.map((source) => [source.key, {
      key: source.key,
      source: {
        provider: source.provider,
        series: source.series,
        frequency: source.frequency,
        units: source.units,
        transform: source.transform,
        parents: source.parents,
        publication: source.publication,
        known: source.known
      },
      mornings_with_value: 0,
      mornings_missing: 0,
      clocks: { timestamp: 0, date_only: 0, none: 0 },
      retrieval: { contemporaneous: 0, reconstructed: 0, conflicts: 0, after_cutoff: 0 },
      availability: { contemporaneous_capture: 0, published_before_cutoff: 0, recent_download_only: 0, undetermined: 0 },
      availability_strength: { publication_clock_verified: 0, publication_clock_declared: 0, observed_staleness_bound: 0, receipt: 0, receipt_verified: 0, none: 0 },
      series: []
    }]));
    let morningsWithAllKeys = 0;
    let morningsFullyContemporaneous = 0;
    const morningsByAvailability = {};
    for (const session of sessions) {
      const retrieval = retrieveMorning({ date: session.date, session, contract, captures: corpus, allowFixtures });
      morningsByAvailability[retrieval.availability.claim] = (morningsByAvailability[retrieval.availability.claim] || 0) + 1;
      let allPresent = true;
      for (const key of retrieval.keys) {
        const row = rows.get(key.key);
        if (!row) continue;
        if (key.present) {
          row.mornings_with_value += 1;
          row.series.push([session.date, key.value]);
          row.availability[key.availability.kind] = (row.availability[key.availability.kind] || 0) + 1;
          row.availability_strength[key.availability.strength] = (row.availability_strength[key.availability.strength] || 0) + 1;
        } else {
          row.mornings_missing += 1;
          allPresent = false;
        }
        row.clocks[key.clock] = (row.clocks[key.clock] || 0) + 1;
        if (key.mode === MODES.contemporaneous) row.retrieval.contemporaneous += 1;
        else if (key.mode === MODES.reconstructed) row.retrieval.reconstructed += 1;
        if (key.capture_state === CAPTURE_STATES.conflict) row.retrieval.conflicts += 1;
        if (key.capture_state === CAPTURE_STATES.afterCutoff) row.retrieval.after_cutoff += 1;
      }
      if (allPresent) morningsWithAllKeys += 1;
      if (retrieval.summary.claim === "contemporaneous_availability_established") morningsFullyContemporaneous += 1;
    }
    const keys = [...rows.values()].map((row) => ({
      key: row.key,
      source: row.source,
      mornings_with_value: row.mornings_with_value,
      mornings_missing: row.mornings_missing,
      clocks: row.clocks,
      retrieval: row.retrieval,
      availability: row.availability,
      availability_strength: row.availability_strength,
      series_digest: sha256(canonical(row.series)),
      series_scope: `${row.series.length} morning values, ${sessions.length} panel mornings`
    }));
    const totals = keys.reduce((acc, key) => ({
      key_values_present: acc.key_values_present + key.mornings_with_value,
      key_values_missing: acc.key_values_missing + key.mornings_missing,
      contemporaneous: acc.contemporaneous + key.retrieval.contemporaneous,
      reconstructed: acc.reconstructed + key.retrieval.reconstructed,
      conflicts: acc.conflicts + key.retrieval.conflicts
    }), { key_values_present: 0, key_values_missing: 0, contemporaneous: 0, reconstructed: 0, conflicts: 0 });
    const keyAvailability = keys.reduce((acc, key) => ({
      contemporaneous_capture: acc.contemporaneous_capture + key.availability.contemporaneous_capture,
      published_before_cutoff: acc.published_before_cutoff + key.availability.published_before_cutoff,
      recent_download_only: acc.recent_download_only + key.availability.recent_download_only,
      undetermined: acc.undetermined + key.availability.undetermined
    }), { contemporaneous_capture: 0, published_before_cutoff: 0, recent_download_only: 0, undetermined: 0 });
    const keyEvidence = keyAvailability.contemporaneous_capture + keyAvailability.published_before_cutoff
      + keyAvailability.recent_download_only + keyAvailability.undetermined;
    const availabilityState = keyEvidence === 0
      ? "not_established"
      : keyAvailability.undetermined > 0
        ? "not_established"
        : keyAvailability.recent_download_only > 0
          ? (keyAvailability.published_before_cutoff === 0 && keyAvailability.contemporaneous_capture === 0
            ? "recent_download_only"
            : "not_established")
          : keyAvailability.published_before_cutoff === 0
            ? "contemporaneous_availability_established"
            : "historical_availability_supported";
    models[entry.key] = {
      identity: entry.identity,
      label: entry.label,
      role: entry.role,
      kind: entry.kind,
      fixture: entry.kind === "fixture",
      contract_version: contract.contract_version || null,
      keys,
      totals,
      mornings: {
        panel: sessions.length,
        with_every_key_present: morningsWithAllKeys,
        fully_contemporaneous: morningsFullyContemporaneous,
        historical_availability_supported: morningsByAvailability.historical_availability_supported || 0,
        availability_not_established: morningsByAvailability.availability_not_established || 0
      },
      availability: {
        rule:
          "a value counts as a contemporaneous retrieval only when a capture taken at or before the cutoff matches it and carries a receipt; a reconstruction is admissible when the source's declared publication lag places the observation before the cutoff; a capture taken after the cutoff is a recent download and never counts as availability",
        keys: keyAvailability,
        publication_clocks: {
          verified: keys.reduce((sum, key) => sum + (key.availability_strength.publication_clock_verified || 0) + (key.availability_strength.receipt_verified || 0), 0),
          declared_only: keys.reduce((sum, key) => sum + (key.availability_strength.publication_clock_declared || 0), 0),
          observed_staleness_bound: keys.reduce((sum, key) => sum + (key.availability_strength.observed_staleness_bound || 0), 0)
        },
        state: availabilityState,
        statement:
          availabilityState === "contemporaneous_availability_established"
            ? "every declared key is evidenced by a capture taken at or before the cutoff that matches the replayed value and carries a receipt"
            : availabilityState === "historical_availability_supported"
              ? "every declared key with a value is either receipted or reconstructed from a source whose declared publication lag places it before the cutoff, so historical availability is supported without a receipt for each morning"
              : availabilityState === "recent_download_only"
                ? "the only capture evidence was taken after the cutoff, so it is a recent download and does not show the value was available at the cutoff"
                : "at least one declared key with a value is neither receipted nor shown by a declared publication clock to have been published before the cutoff"
      },
      availability_claim: totals.conflicts > 0
        ? "conflicted"
        : (sessions.length > 0 && morningsFullyContemporaneous > 0 ? "partially_established" : "not_established"),
      statement:
        "Reconstruction is not retrieval. A key counts as contemporaneous only when a capture taken at or before the cutoff matches the replayed value and carries a receipt id."
    };
  }
  return {
    schema_version: RETRIEVAL_VERSION,
    generated_at: generatedAt || dataset.generated_at || null,
    dataset: {
      path: "data/usd-layer1-backtester/run-v1.json",
      run_version: dataset.run && dataset.run.run_version ? dataset.run.run_version : null,
      generated_at: dataset.generated_at || null,
      sessions: sessions.length
    },
    inventory: {
      path: sources.INVENTORY_PATH,
      provenance_path: sources.PROVENANCE_PATH,
      outcome_series: sources.outcomeSeries()
    },
    capture_corpus: {
      directory: "data/usd-layer1-backtester/captures",
      files: corpus.files,
      entries: corpus.usable,
      fixtures_ignored: corpus.fixtures,
      rejected: corpus.rejected,
      schema: CAPTURE_SCHEMA,
      note:
        "a capture is only evidence when it was taken at or before the cutoff and carries a receipt id; fixture captures are ignored by this artefact"
    },
    models,
    statement:
      "Every value in this artefact is a reconstruction from the committed panel unless its receipt is non-null. No receipt is generated here, and an empty capture corpus is reported as an empty corpus."
  };
}

module.exports = {
  RETRIEVAL_VERSION,
  CAPTURE_SCHEMA,
  CAPTURE_DIR,
  MODES,
  CAPTURE_STATES,
  AVAILABILITY_KINDS,
  loadCaptures,
  retrieveMorning,
  availabilityFor,
  availabilitySummary,
  buildRetrievalArtefact,
  assessKey,
  keysOf
};
