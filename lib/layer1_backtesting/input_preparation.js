/**
 * Historical input preparation for the Layer 1 backtest engine (V2).
 *
 * This is the step before a decision. Given a model's *declared* input contract and a session window, it
 * loads the committed evidence for every declared input, stamps each morning with the 05:00 Europe/London
 * cutoff it belongs to, and records what is missing. It never fills a gap: a morning with no evidence is
 * left without a value so the deterministic validator has something unambiguous to block.
 *
 * Three rules are structural, not stylistic:
 *   - The contract comes from the model, not from a list in this file. Nothing here knows how many inputs
 *     a model has or what they are called; `prepareInputs` iterates whatever the contract declares.
 *   - The cutoff is 05:00 Europe/London on the session date, converted to UTC with the offset that was in
 *     force on that date. A fixed +00:00 or +01:00 would be wrong for half the panel.
 *   - The window is explicit. The default is three years ending at the last committed session, and the
 *     record states the requested start, the start that actually exists and the shortfall between them.
 *     The end comes from the run artefact, never from the machine clock, so a rebuild reproduces.
 *
 * Lookback history is part of the input, not a convenience: a five-interval transform is only a declared
 * operand if the five earlier observations travel with it. `prepareInputs` therefore keeps the operand
 * list of every record and reports how far back it reaches before the window opens.
 *
 * Research only. Nothing here reads the network, a production path or the browser.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { hashTextFile } = require("./engine");
const gathererDataset = require("./gatherer_dataset");

const SCHEMA_VERSION = "usd-l1-input-preparation-v1";
const DEFAULT_EVIDENCE_DIR = "data/usd-layer1-backtester/h1-v1";
const DEFAULT_YEARS = 3;
const ZONE = "Europe/London";
const CUTOFF_HOUR = 5;
const CUTOFF_MINUTE = 0;
const MINUTE = 60000;
const DAY = 86400000;

function pad(value, width = 2) {
  return String(value).padStart(width, "0");
}

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function stamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/* ------------------------------------------------------------------------------------------------
 * The 05:00 Europe/London cutoff
 * ---------------------------------------------------------------------------------------------- */

/**
 * The zone offset, in minutes, that Europe/London was using at an instant. Read from the tz database
 * through Intl so a platform patch cannot silently change a boundary date.
 */
function tzOffsetMinutes(utcMs, timeZone = ZONE) {
  const instant = Math.floor(utcMs / 1000) * 1000;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const field = (type) => Number(parts.find((part) => part.type === type).value);
  const asIfUtc = Date.UTC(field("year"), field("month") - 1, field("day"), field("hour"), field("minute"), field("second"));
  return Math.round((asIfUtc - instant) / MINUTE);
}

function abbreviationFor(offsetMinutes) {
  if (offsetMinutes === 0) return "GMT";
  if (offsetMinutes === 60) return "BST";
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absolute = Math.abs(offsetMinutes);
  return `UTC${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
}

/**
 * The cutoff a session opened at: 05:00 local on that date.
 *
 * The offset is solved in place (guess, correct, re-read) rather than assumed, so a session on either
 * side of a DST change converts to the instant the clock actually showed. `at_utc` is the only value the
 * validator compares against; `offset_minutes` and `offset_abbrev` are published so a reader can see the
 * season the morning fell in.
 *
 * @param {string} date local calendar date, `YYYY-MM-DD`
 * @returns {object} cutoff record
 */
function cutoffFor(date) {
  if (!isDate(date)) throw new Error(`input preparation: ${JSON.stringify(date)} is not a YYYY-MM-DD date`);
  const [year, month, day] = date.split("-").map(Number);
  const naive = Date.UTC(year, month - 1, day, CUTOFF_HOUR, CUTOFF_MINUTE);
  let instant = naive;
  for (let pass = 0; pass < 3; pass += 1) {
    const candidate = naive - tzOffsetMinutes(instant) * MINUTE;
    if (candidate === instant) break;
    instant = candidate;
  }
  const offsetMinutes = tzOffsetMinutes(instant);
  return {
    date,
    local_time: `${pad(CUTOFF_HOUR)}:${pad(CUTOFF_MINUTE)}`,
    zone: ZONE,
    offset_minutes: offsetMinutes,
    offset_abbrev: abbreviationFor(offsetMinutes),
    at_utc: new Date(instant).toISOString(),
  };
}

function shiftDays(date, days) {
  const base = Date.parse(`${date}T00:00:00.000Z`);
  return new Date(base + days * DAY).toISOString().slice(0, 10);
}

/** Calendar-year shift that keeps the month and day, except for 29 February. */
function shiftYears(date, years) {
  const [year, month, day] = date.split("-").map(Number);
  const targetYear = year - years;
  const leapSafeDay = month === 2 && day === 29 ? 28 : day;
  return `${pad(targetYear, 4)}-${pad(month)}-${pad(leapSafeDay)}`;
}

/* ------------------------------------------------------------------------------------------------
 * The window: an explicit start, an explicit end, and the shortfall between the request and the archive
 * ---------------------------------------------------------------------------------------------- */

/**
 * One session: the cutoff it opened at and the endpoint it closed at.
 *
 * A committed run-v1 session is authoritative when the date is in it. A date outside the run is built
 * from the session contract instead (05:00 local to 05:00 the next local day), so a caller can prepare a
 * window the panel does not cover yet without borrowing a cutoff from a different morning.
 */
function sessionFor(date, committed = null) {
  if (committed && committed.cutoff_at_utc && committed.endpoint_at_utc) {
    return {
      date,
      cutoff_at_utc: committed.cutoff_at_utc,
      endpoint_at_utc: committed.endpoint_at_utc,
      cutoff_offset_abbrev: committed.cutoff_offset_abbrev || cutoffFor(date).offset_abbrev,
      cutoff_source: "committed run-v1",
    };
  }
  const cutoff = cutoffFor(date);
  const endpoint = cutoffFor(shiftDays(date, 1));
  return {
    date,
    cutoff_at_utc: cutoff.at_utc,
    endpoint_at_utc: endpoint.at_utc,
    cutoff_offset_abbrev: cutoff.offset_abbrev,
    cutoff_source: "session contract (05:00 local to 05:00 the next local day)",
  };
}

/**
 * Select the window.
 *
 * `years` is the default span: the start is `years` back from the end, then snapped forward to the first
 * session that exists. The snap is published rather than hidden, because a window that claims three years
 * and holds 2.85 is a coverage gap and not a rounding detail.
 *
 * @param {object} options
 * @param {Array<object>} options.sessions committed session rows (at least `date`)
 * @param {number} [options.years] span to request when `start` is absent
 * @param {string} [options.start] explicit first session date
 * @param {string} [options.end] explicit last session date
 * @returns {object} window record
 */
function sessionWindow({ sessions, years = DEFAULT_YEARS, start = null, end = null } = {}) {
  if (!Array.isArray(sessions) || !sessions.length) throw new Error("input preparation: sessions are required");
  if (!Number.isFinite(years) || years <= 0) throw new Error("input preparation: years must be a positive number");
  const dates = sessions.map((session) => session && session.date).filter(isDate).sort();
  if (!dates.length) throw new Error("input preparation: no session carries a YYYY-MM-DD date");
  const lastAvailable = dates[dates.length - 1];
  const endDate = end || lastAvailable;
  if (!isDate(endDate)) throw new Error(`input preparation: end ${JSON.stringify(endDate)} is not a YYYY-MM-DD date`);
  if (endDate > lastAvailable) {
    throw new Error(`input preparation: end ${endDate} is after the last committed session ${lastAvailable}`);
  }
  const requestedStart = start || shiftYears(endDate, years);
  if (!isDate(requestedStart)) {
    throw new Error(`input preparation: start ${JSON.stringify(requestedStart)} is not a YYYY-MM-DD date`);
  }
  if (requestedStart > endDate) throw new Error(`input preparation: start ${requestedStart} is after end ${endDate}`);
  const inWindow = dates.filter((date) => date >= requestedStart && date <= endDate);
  if (!inWindow.length) {
    throw new Error(`input preparation: no committed session between ${requestedStart} and ${endDate}`);
  }
  const shortfallDays = Math.round(
    (Date.parse(`${inWindow[0]}T00:00:00.000Z`) - Date.parse(`${requestedStart}T00:00:00.000Z`)) / DAY
  );
  const coveredDays =
    (Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${inWindow[0]}T00:00:00.000Z`)) / DAY;
  return {
    requested_years: years,
    requested_start: requestedStart,
    start: inWindow[0],
    end: endDate,
    session_count: inWindow.length,
    sessions: inWindow,
    start_snapped: inWindow[0] !== requestedStart,
    shortfall_days: shortfallDays,
    covered_years: Math.round((coveredDays / 365.25) * 100) / 100,
    basis:
      "explicit start and end; the default span is the requested years back from the last committed session, " +
      "snapped forward to the first session that exists, with the shortfall published",
  };
}

/* ------------------------------------------------------------------------------------------------
 * The contract: whatever the model declares, validated once so a typo cannot become a silent pass
 * ---------------------------------------------------------------------------------------------- */

const KINDS = ["series", "schedule"];
const LOOKBACK_RULES = ["operands", "present", "schedule"];

function operandValid(operand) {
  return (
    operand &&
    typeof operand === "object" &&
    finite(operand.value) &&
    stamp(operand.observed_at_utc) !== null &&
    nonEmpty(operand.vintage) &&
    (operand.published_at_utc === undefined || operand.published_at_utc === null || stamp(operand.published_at_utc) !== null)
  );
}

/**
 * Normalise a declared input contract.
 *
 * Nothing is inferred about *which* inputs a model needs; the contract says so. What is enforced is that
 * every declared input is complete enough to validate against: a named source, instrument and transform,
 * a freshness bound in hours, and a lookback rule. An incomplete declaration throws here rather than
 * passing every morning for the wrong reason.
 *
 * @param {object} contract
 * @param {Array<object>} contract.inputs declared inputs
 * @param {Array<object>} [contract.factors] factor rows that read those inputs
 * @returns {object} normalised contract
 */
function normaliseContract({ inputs = [], factors = [] } = {}) {
  if (!Array.isArray(inputs) || !inputs.length) {
    throw new Error("input preparation: a contract declares at least one input");
  }
  if (!Array.isArray(factors)) throw new Error("input preparation: contract factors must be an array");
  const seen = new Set();
  const declared = inputs.map((raw, index) => {
    const where = `input ${index + 1}`;
    if (!raw || typeof raw !== "object") throw new Error(`input preparation: ${where} is not an object`);
    if (!nonEmpty(raw.key)) throw new Error(`input preparation: ${where} declares no key`);
    const key = raw.key.trim();
    if (seen.has(key)) throw new Error(`input preparation: duplicate input key ${key}`);
    seen.add(key);
    for (const field of ["source", "instrument", "transform"]) {
      if (!nonEmpty(raw[field])) throw new Error(`input preparation: ${key} declares no ${field}`);
    }
    // A contract may replace the age bound with a declared freshness rule (H1-A04 / CAL-RULE-2 for the
    // calendar): then the rule decides the fresh rung and no max_age_hours is required or read.
    const hasFreshnessRule =
      Boolean(raw.freshness_rule) && typeof raw.freshness_rule === "object" && nonEmpty(raw.freshness_rule.rule_id);
    if (!hasFreshnessRule && (!finite(raw.max_age_hours) || raw.max_age_hours < 0)) {
      throw new Error(`input preparation: ${key} declares no finite max_age_hours`);
    }
    const minOperands = raw.min_operands === undefined ? 1 : raw.min_operands;
    if (!Number.isInteger(minOperands) || minOperands < 1) {
      throw new Error(`input preparation: ${key} declares min_operands ${JSON.stringify(raw.min_operands)}`);
    }
    const kind = raw.kind || "series";
    if (!KINDS.includes(kind)) throw new Error(`input preparation: ${key} declares kind ${JSON.stringify(kind)}`);
    const lookbackRule = raw.lookback_rule || (kind === "schedule" ? "schedule" : "operands");
    if (!LOOKBACK_RULES.includes(lookbackRule)) {
      throw new Error(`input preparation: ${key} declares lookback_rule ${JSON.stringify(lookbackRule)}`);
    }
    const requiredTypes = Array.isArray(raw.required_types) ? raw.required_types.filter(nonEmpty) : [];
    if (kind === "schedule" && !requiredTypes.length) {
      throw new Error(`input preparation: ${key} is a schedule input with no required_types`);
    }
    return {
      order: index,
      key,
      label: nonEmpty(raw.label) ? raw.label : key,
      source: raw.source,
      instrument: raw.instrument,
      transform: raw.transform,
      max_age_hours: hasFreshnessRule ? null : raw.max_age_hours,
      freshness_rule: hasFreshnessRule ? raw.freshness_rule : null,
      min_operands: minOperands,
      kind,
      lookback_rule: lookbackRule,
      required_types: requiredTypes,
      type_equivalents: raw.type_equivalents && typeof raw.type_equivalents === "object" ? raw.type_equivalents : {},
    };
  });

  const factorRows = factors.map((raw, index) => {
    const where = `factor ${index + 1}`;
    if (!raw || typeof raw !== "object") throw new Error(`input preparation: ${where} is not an object`);
    if (!nonEmpty(raw.id)) throw new Error(`input preparation: ${where} declares no id`);
    if (!nonEmpty(raw.input)) throw new Error(`input preparation: factor ${raw.id} declares no input`);
    if (!seen.has(raw.input)) {
      throw new Error(`input preparation: factor ${raw.id} reads undeclared input ${JSON.stringify(raw.input)}`);
    }
    return {
      id: raw.id,
      name: nonEmpty(raw.name) ? raw.name : raw.id,
      role: nonEmpty(raw.role) ? raw.role : null,
      input: raw.input,
    };
  });

  return {
    inputs: declared,
    factors: factorRows,
    counts: {
      inputs: declared.length,
      factors: factorRows.length,
      inputs_with_factors: new Set(factorRows.map((factor) => factor.input)).size,
    },
  };
}

/* ------------------------------------------------------------------------------------------------
 * Evidence bundles
 * ---------------------------------------------------------------------------------------------- */

/**
 * Validate one bundle against one declared input.
 *
 * This is the same ladder the H1 audit applies (bundle identity, non-empty record set, a dated original
 * operand list of the declared depth, no duplicate morning), generalised over the contract instead of a
 * fixed key list. A bundle with one bad record is invalid: a malformed operand must not quietly vanish
 * from the denominator.
 *
 * @param {object|Array} raw parsed bundle
 * @param {string} key declared input
 * @param {object} contract normalised declared input
 * @param {object} [options]
 * @param {string} [options.file] path recorded on the result and in messages
 * @returns {object} `{ valid, errors, records, path }`
 */
function validateBundle(raw, key, contract, { file = null } = {}) {
  const errors = [];
  const records = new Map();
  const bundle = Array.isArray(raw) ? { records: raw } : raw;
  if (!bundle || typeof bundle !== "object") {
    return { valid: false, errors: ["bundle is not an object or an array"], records, path: file };
  }
  if (bundle.input !== undefined && bundle.input !== key) errors.push(`bundle input ${bundle.input} is not ${key}`);
  for (const field of ["source", "instrument", "transform"]) {
    if (bundle[field] !== undefined && bundle[field] !== contract[field]) {
      errors.push(`bundle ${field} ${JSON.stringify(bundle[field])} is not ${JSON.stringify(contract[field])}`);
    }
  }
  if (!Array.isArray(bundle.records)) {
    errors.push("bundle.records must be an array");
    return { valid: false, errors, records, path: file };
  }
  if (!bundle.records.length) errors.push("bundle carries no records");
  for (const [index, record] of bundle.records.entries()) {
    const where = `record ${index + 1}`;
    if (!record || typeof record !== "object") {
      errors.push(`${where}: not an object`);
      continue;
    }
    if (!nonEmpty(record.session_date)) errors.push(`${where}: session_date is required`);
    if (!finite(record.value)) errors.push(`${where}: value must be a finite number`);
    if (stamp(record.observed_at_utc) === null) errors.push(`${where}: observed_at_utc must be an ISO timestamp`);
    if (stamp(record.published_at_utc) === null) errors.push(`${where}: published_at_utc must be an ISO timestamp`);
    if (record.received_at_utc !== null && record.received_at_utc !== undefined && stamp(record.received_at_utc) === null) {
      errors.push(`${where}: received_at_utc must be an ISO timestamp or null`);
    }
    if (!nonEmpty(record.vintage)) errors.push(`${where}: vintage is required`);
    if (record.original !== true) errors.push(`${where}: original must be true`);
    for (const field of ["source", "instrument", "transform"]) {
      if (record[field] !== undefined && record[field] !== contract[field]) {
        errors.push(`${where}: ${field} differs from the declared contract`);
      }
    }
    const operands = Array.isArray(record.operands) ? record.operands : [];
    if (operands.length < contract.min_operands) {
      errors.push(`${where}: ${operands.length} operands, ${contract.min_operands} required`);
    }
    for (const [operandIndex, operand] of operands.entries()) {
      if (!operandValid(operand)) errors.push(`${where}: operand ${operandIndex + 1} is not a dated original observation`);
    }
    if (nonEmpty(record.session_date) && records.has(record.session_date)) {
      errors.push(`${where}: duplicate session_date ${record.session_date}`);
    } else if (nonEmpty(record.session_date)) {
      records.set(record.session_date, record);
    }
  }
  return { valid: errors.length === 0, errors, records, path: file };
}

/**
 * Load one input's bundle. A missing file is not an error: it means the input has no imported evidence,
 * which the validator reports as a blocked morning rather than as a file problem.
 */
function loadBundle({ root, dir = DEFAULT_EVIDENCE_DIR, key, contract }) {
  const relative = `${dir}/${key}.json`;
  const file = root ? path.join(root, relative) : null;
  if (!file || !fs.existsSync(file)) {
    return { present: false, valid: false, errors: [], records: new Map(), path: relative, sha256: null, bytes: null };
  }
  const buffer = fs.readFileSync(file);
  const digest = hashTextFile(buffer);
  try {
    const raw = JSON.parse(buffer.toString("utf8"));
    const checked = validateBundle(raw, key, contract, { file: relative });
    return { present: true, ...checked, sha256: digest.sha256, bytes: digest.bytes };
  } catch (error) {
    return {
      present: true,
      valid: false,
      errors: [`cannot read ${relative}: ${error.message}`],
      records: new Map(),
      path: relative,
      sha256: digest.sha256,
      bytes: digest.bytes,
    };
  }
}

/**
 * Load the bundle of one input from a gatherer dataset version the caller selected.
 *
 * This is `loadBundle` with two differences and no third: the directory and file come from the dataset
 * selection (`gatherer/<key>.v<version>.json`) instead of the fixed H1 bundle directory, and a refusal to
 * select is returned as the bundle's own error rather than as an exception, so a missing or mislabelled
 * version blocks the input instead of falling back to a different dataset.
 *
 * The records are validated by the same `validateBundle` the H1 bundles go through: a gatherer dataset is
 * held to the contract's shape, not to a looser one because it arrived later.
 *
 * @param {object} options
 * @param {object} options.selection output of `gathererDataset.resolve`
 * @param {string} options.key declared input key
 * @param {object} options.contract normalised declared input
 * @returns {object} `{ present, valid, errors, records, path, sha256, bytes, dataset }`
 */
function loadSelectedBundle({ selection, key, contract } = {}) {
  const dataset = {
    provider: gathererDataset.PROVIDER,
    selected_version: selection ? selection.version : null,
    path: selection ? selection.path || null : null,
    checked_against: (selection && selection.checked_against) || gathererDataset.STATUS_PATH,
    state: selection && selection.ok ? "selected" : "refused",
    reason: selection ? selection.reason : "no selection was made",
    version: selection && selection.dataset ? selection.dataset.dataset_version : null,
    component: selection && selection.dataset ? selection.dataset.component_id || null : null,
    window: selection && selection.dataset ? selection.dataset.window || null : null,
    read_via: selection && selection.dataset ? selection.dataset.read_via || null : null,
    read_at_utc: selection && selection.dataset ? selection.dataset.read_at_utc || null : null,
    packages: (selection && selection.dataset && selection.dataset.packages) || [],
    package_count: ((selection && selection.dataset && selection.dataset.packages) || []).length,
    hashes_reproduced: selection && selection.dataset ? selection.dataset.hashes_reproduced : null,
    status_agreement: (selection && selection.status_agreement) || null,
    blocked: (selection && selection.dataset && selection.dataset.blocked) || []
  };
  if (!selection || !selection.ok) {
    return {
      present: false,
      valid: false,
      errors: [`gatherer dataset ${dataset.selected_version} was not loaded: ${dataset.reason}`],
      records: new Map(),
      path: dataset.path || `gatherer/${key}.v${dataset.selected_version}.json`,
      sha256: null,
      bytes: null,
      dataset
    };
  }
  const buffer = fs.readFileSync(selection.absolute);
  const digest = hashTextFile(buffer);
  let raw = null;
  try {
    raw = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    return {
      present: true,
      valid: false,
      errors: [`cannot read ${selection.path}: ${error.message}`],
      records: new Map(),
      path: selection.path,
      sha256: digest.sha256,
      bytes: digest.bytes,
      dataset
    };
  }
  const checked = validateBundle(raw, key, contract, { file: selection.path });
  return { present: true, ...checked, sha256: digest.sha256, bytes: digest.bytes, dataset };
}

/* ------------------------------------------------------------------------------------------------
 * Preparation
 * ---------------------------------------------------------------------------------------------- */
/**
 * Prepare the declared inputs over a window.
 *
 * The result is JSON-serialisable on purpose: it is the thing a reader, a test and the designer interface
 * all look at. The date-indexed records and the per-session cutoffs ride along as non-enumerable
 * properties, because they are the validator's working set and not something to persist twice.
 *
 * @param {object} options
 * @param {object} options.contract declared contract (normalised here if raw)
 * @param {object} options.window window from `sessionWindow`
 * @param {string} [options.root] repository root; omit to prepare without touching disk
 * @param {string} [options.dir] evidence directory relative to `root`
 * @param {number} [options.datasets] map of input key to gatherer dataset version, e.g. `{ front: 3 }`; an
 *   input named here is read from `data/usd-layer1-backtester/gatherer/<key>.v<version>.json` and every
 *   other input keeps reading `dir`. Absent, every input reads `dir`, which is the behaviour before this
 *   selection existed.
 * @param {Array<object>} [options.sessions] committed sessions carrying `cutoff_at_utc`
 * @returns {object} prepared inputs
 */
function prepareInputs({ contract, window, root = null, dir = DEFAULT_EVIDENCE_DIR, datasets = null, sessions = [] } = {}) {
  if (!window || !Array.isArray(window.sessions) || !window.sessions.length) {
    throw new Error("input preparation: a window with at least one session is required");
  }
  if (!window.start || !window.end) throw new Error("input preparation: the window needs a start and an end");
  const normalised =
    contract && Array.isArray(contract.inputs) && contract.counts ? contract : normaliseContract(contract || {});
  const committedByDate = new Map(
    (Array.isArray(sessions) ? sessions : [])
      .filter((session) => session && isDate(session.date))
      .map((session) => [session.date, session])
  );
  const sessionRows = window.sessions.map((date) => sessionFor(date, committedByDate.get(date)));

  const factorIndex = new Map();
  for (const factor of normalised.factors) {
    if (!factorIndex.has(factor.input)) factorIndex.set(factor.input, []);
    factorIndex.get(factor.input).push(factor);
  }

  const recordsByInput = Object.create(null);
  const inputs = normalised.inputs.map((declared) => {
    const selectedVersion = datasets && datasets[declared.key] !== undefined && datasets[declared.key] !== null
      ? datasets[declared.key]
      : null;
    const selection = selectedVersion === null ? null : gathererDataset.resolve({ root, key: declared.key, version: selectedVersion });
    const bundle = selection
      ? loadSelectedBundle({ selection, key: declared.key, contract: declared })
      : loadBundle({ root, dir, key: declared.key, contract: declared });
    const dataset =
      bundle.dataset ||
      Object.assign(
        {
          provider: "h1-bundle",
          selected_version: null,
          version: null,
          path: bundle.path,
          state: bundle.present ? "selected" : "absent",
          reason: null,
          packages: [],
          package_count: 0,
          hashes_reproduced: null,
          blocked: []
        },
        { note: "the bundle set this input path has always read: one file per declared input, undated by dataset version" }
      );
    recordsByInput[declared.key] = bundle.records;
    const factors = factorIndex.get(declared.key) || [];
    const firstRecord = bundle.records.get(window.start) || null;
    const operandDates =
      firstRecord && Array.isArray(firstRecord.operands)
        ? firstRecord.operands
            .map((operand) => (operand && typeof operand.observed_at_utc === "string" ? operand.observed_at_utc.slice(0, 10) : null))
            .filter(isDate)
            .sort()
        : [];
    return {
      order: declared.order,
      key: declared.key,
      label: declared.label,
      source: declared.source,
      instrument: declared.instrument,
      transform: declared.transform,
      max_age_hours: declared.max_age_hours,
      freshness_rule: declared.freshness_rule,
      min_operands: declared.min_operands,
      kind: declared.kind,
      lookback_rule: declared.lookback_rule,
      required_types: declared.required_types,
      type_equivalents: declared.type_equivalents,
      factors: factors.map((factor) => ({ id: factor.id, name: factor.name, role: factor.role })),
      factor_count: factors.length,
      bundle: {
        path: bundle.path,
        present: bundle.present,
        valid: bundle.valid,
        records: bundle.records.size,
        errors: bundle.errors,
        sha256: bundle.sha256,
        bytes: bundle.bytes,
      },
      // Which dataset fed this input, and what it carried. A reader can check the version that was
      // selected, the package identities and digests behind it, and the reason when nothing was selected.
      dataset,
      lookback: {
        window_start: window.start,
        record_present: Boolean(firstRecord),
        operands: firstRecord && Array.isArray(firstRecord.operands) ? firstRecord.operands.length : 0,
        operands_required: declared.lookback_rule === "operands" ? declared.min_operands : 0,
        earliest_operand_date: operandDates.length ? operandDates[0] : null,
        reaches_before_window: operandDates.length ? operandDates[0] < window.start : false,
      },
    };
  });

  const windowSummary = { ...window };
  delete windowSummary.sessions;
  const result = {
    schema_version: SCHEMA_VERSION,
    evidence_dir: dir,
    window: windowSummary,
    contract: { counts: normalised.counts, factors: normalised.factors },
    inputs,
    totals: {
      sessions: sessionRows.length,
      inputs: inputs.length,
      present: inputs.filter((input) => input.bundle.present).length,
      valid: inputs.filter((input) => input.bundle.valid).length,
      missing: inputs.filter((input) => !input.bundle.present).length,
      invalid: inputs.filter((input) => input.bundle.present && !input.bundle.valid).length,
      records: inputs.reduce((total, input) => total + input.bundle.records, 0),
      factors: normalised.counts.factors,
    },
  };
  Object.defineProperty(result, "records", { value: recordsByInput, enumerable: false });
  Object.defineProperty(result, "sessions", { value: sessionRows, enumerable: false });
  return result;
}

module.exports = {
  SCHEMA_VERSION,
  DEFAULT_EVIDENCE_DIR,
  DEFAULT_YEARS,
  ZONE,
  CUTOFF_HOUR,
  CUTOFF_MINUTE,
  DAY,
  isDate,
  stamp,
  cutoffFor,
  shiftDays,
  shiftYears,
  sessionFor,
  sessionWindow,
  normaliseContract,
  operandValid,
  validateBundle,
  loadBundle,
  loadSelectedBundle,
  prepareInputs,
};
