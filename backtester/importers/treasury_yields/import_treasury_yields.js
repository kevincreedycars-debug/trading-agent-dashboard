#!/usr/bin/env node
/**
 * Import the US Treasury's own daily yield-curve files into `historical_macro_series`.
 *
 * Why this importer exists rather than the FRED one
 * ------------------------------------------------
 * The USD 25-factor legs the register names are FRED identifiers (DGS2, DGS10, DFII10, DFII5), but the
 * rights lane for FRED records `storage_in_supabase` as UNRESOLVED for non-personal or third-party
 * series, while the lane for US Treasury data records it as PUBLIC_GOVERNMENT_DATA. The Treasury
 * publishes the very curve FRED republishes, so the storage-authorised route to the same numbers is the
 * Treasury's own file. This importer therefore reads captured Treasury CSVs - it never calls a provider
 * itself - and writes only the dates the stored series does not already carry.
 *
 * What it refuses
 * ---------------
 *   * a capture whose column is missing, whose dates repeat, or whose values are non-numeric;
 *   * an identity claim that is not checked: every date the capture and the stored series share is
 *     compared, and the run stops before any write if the two disagree by more than the publishers'
 *     own printing resolution - including for a key this batch introduced, so a second run compares
 *     against what the first run wrote instead of appending it again;
 *   * an overlap too small to be identity evidence (for a key another route already carried);
 *   * a write of a date the stored series already holds (that is a duplicate, not a gap).
 *
 * Usage
 * -----
 *   node backtester/importers/treasury_yields/import_treasury_yields.js \
 *     --par-dir <dir of captured par-yield CSVs> --real-dir <dir of captured real-yield CSVs> \
 *     --start 2024-12-02 --end 2026-11-30 [--apply]
 *
 * Without --apply the run is a dry plan and writes nothing.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const {
  assertDateRange,
  ensureManifest,
  fetchAllRows,
  requireEnv,
  updateManifest,
  upsertRows,
} = require("../../lib/historical_common");

const TABLE = "historical_macro_series";
const MANIFEST = Object.freeze({
  vendorName: "U.S. Department of the Treasury",
  manifestName: "US Treasury daily par and real yield curve",
  assetScope: "USD",
  datasetName: "Daily Treasury par yield curve and daily Treasury real yield curve",
  sourceUri: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates",
});
const IMPORTER = "backtester/importers/treasury_yields/import_treasury_yields.js";
const NORMALIZATION_VERSION = "treasury_yields_importer_v1";
const REVISION_TAG = "treasury_direct";
const ON_CONFLICT = Object.freeze(["series_key", "observed_at", "source_manifest_id", "revision_tag"]);
// Both publishers print two decimals of a percentage point; a difference smaller than that is the same number.
const PRINTING_RESOLUTION = 0.005;
const FILE_PATTERN = { par: /par-yield-curve.*\.csv$/i, real: /real-yield.*\.csv$/i };


/**
 * One row per stored series. `existing: true` means the series key is already carried by another route
 * (FRED here), so every shared date must pass the identity test and the overlap must be large enough to
 * be evidence. `existing: false` means the key is new to storage: the whole captured range is written on
 * first apply, and a later run compares against those rows instead of writing them a second time.
 */
const SERIES = Object.freeze([
  {
    id: "par_10y",
    seriesKey: "us_10y_yield",
    column: "10 Yr",
    family: "rates",
    unit: "percent",
    existing: true,
    vendorSymbol: "TREASURY:DAILY_PAR_YIELD_CURVE:10Yr",
    registerName: "DGS10",
    fileKind: "par",
  },
  {
    id: "par_2y",
    seriesKey: "us_2y_yield",
    column: "2 Yr",
    family: "rates",
    unit: "percent",
    existing: true,
    vendorSymbol: "TREASURY:DAILY_PAR_YIELD_CURVE:2Yr",
    registerName: "DGS2",
    fileKind: "par",
  },
  {
    id: "par_5y",
    seriesKey: "us_5y_yield",
    column: "5 Yr",
    family: "rates",
    unit: "percent",
    existing: false,
    vendorSymbol: "TREASURY:DAILY_PAR_YIELD_CURVE:5Yr",
    registerName: "DGS5",
    fileKind: "par",
  },
  {
    id: "real_10y",
    seriesKey: "us_10y_real_yield",
    column: "10 YR",
    family: "rates",
    unit: "percent",
    existing: true,
    vendorSymbol: "TREASURY:DAILY_REAL_YIELD_CURVE:10YR",
    registerName: "DFII10",
    fileKind: "real",
  },
  {
    id: "real_5y",
    seriesKey: "us_5y_real_yield",
    column: "5 YR",
    family: "rates",
    unit: "percent",
    existing: false,
    vendorSymbol: "TREASURY:DAILY_REAL_YIELD_CURVE:5YR",
    registerName: "DFII5",
    fileKind: "real",
  },
]);

function parseArgs(argv) {
  const args = { apply: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--apply") args.apply = true;
    else if (token === "--help" || token === "-h") args.help = true;
    else if (token.startsWith("--")) {
      const [key, ...rest] = token.slice(2).split("=");
      const value = rest.length ? rest.join("=") : argv[++index];
      if (value === undefined) throw new Error(`--${key} needs a value`);
      args[key] = value;
    } else throw new Error(`unexpected argument ${token}`);
  }
  return args;
}

function usage() {
  return [
    `${IMPORTER} --par-dir <dir> --real-dir <dir> [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--apply]`,
    "",
    "Reads captured Treasury CSVs only; issues no provider request. Without --apply it writes nothing.",
    `Writes ${TABLE} rows under the manifest "${MANIFEST.vendorName} / ${MANIFEST.manifestName}".`,
  ].join("\n");
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/** Treasury prints dates as MM/DD/YYYY. Anything else is a parse failure, not a guess. */
function toIsoDate(raw) {
  const text = String(raw || "").trim().replace(/^"|"$/g, "");
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) throw new Error(`date ${JSON.stringify(text)} is not MM/DD/YYYY`);
  return `${match[3]}-${match[1]}-${match[2]}`;
}

function parseCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      cells.push(cell);
      cell = "";
      continue;
    }
    cell += char;
  }
  cells.push(cell);
  return cells;
}

/**
 * Read one captured file for one column. A blank cell is not zero and is not written: it is counted so the
 * caller can report a date the publisher left empty rather than filling it in.
 */
function readCapture(filePath, column) {
  const buffer = fs.readFileSync(filePath);
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = parseCsvLine(lines[0]).map((cell) => cell.trim());
  const index = header.indexOf(column);
  if (index === -1) {
    throw new Error(`${path.basename(filePath)} has no column ${JSON.stringify(column)}; header is ${header.join("|")}`);
  }
  const values = new Map();
  const blankDates = [];
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    if (!cells.length || !cells[0].trim()) continue;
    const date = toIsoDate(cells[0]);
    const raw = (cells[index] || "").trim();
    if (!raw) {
      blankDates.push(date);
      continue;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      throw new Error(`${path.basename(filePath)} ${date} ${column}: ${JSON.stringify(raw)} is not numeric`);
    }
    if (values.has(date)) throw new Error(`${path.basename(filePath)} repeats ${date} in column ${column}`);
    values.set(date, value);
  }
  return {
    fileName: path.basename(filePath),
    sha256: sha256(buffer),
    bytes: buffer.length,
    values,
    blankDates,
  };
}

function collectSeries(series, dir, files) {
  const merged = new Map();
  const sources = [];
  for (const file of files) {
    const capture = readCapture(file, series.column);
    for (const [date, value] of capture.values.entries()) {
      if (merged.has(date)) throw new Error(`${series.seriesKey}: ${date} appears in more than one captured file`);
      merged.set(date, value);
    }
    sources.push({
      file: capture.fileName,
      sha256: capture.sha256,
      bytes: capture.bytes,
      dated_rows: capture.values.size,
      blank_dates: capture.blankDates,
    });
  }
  // The publisher's files run newest-first, so the merge order is not date order: sort it once here and let
  // every later step (the plan, the write, the report) read the same ascending sequence.
  const sorted = new Map([...merged.entries()].sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0)));
  return { series, dir, map: sorted, sources };
}

function withinRange(map, start, end) {
  return new Map([...map.entries()].filter(([date]) => date >= start && date <= end));
}

function buildRow(series, date, value) {
  return {
    source_manifest_id: null,
    series_key: series.seriesKey,
    series_family: series.family,
    asset_scope: MANIFEST.assetScope,
    region_scope: "US",
    observed_at: `${date}T00:00:00Z`,
    observation_date: date,
    observation_timezone: "UTC",
    value_numeric: value,
    value_text: null,
    unit: series.unit,
    frequency: "daily",
    vendor_symbol: series.vendorSymbol,
    vendor_field: series.column,
    is_revised: false,
    revision_tag: REVISION_TAG,
    metadata: {
      publisher: MANIFEST.vendorName,
      dataset:
        series.fileKind === "par"
          ? "Daily Treasury Par Yield Curve Rates"
          : "Daily Treasury Real Yield Curve Rates",
      column: series.column,
      register_name: series.registerName,
      importer: IMPORTER,
      new_series_key: !series.existing,
    },
  };
}

async function readStored(supabaseUrl, serviceRoleKey, seriesKeys) {
  const stored = new Map();
  for (const seriesKey of seriesKeys) {
    const rows = await fetchAllRows(supabaseUrl, serviceRoleKey, TABLE, (url) => {
      url.searchParams.set("select", "series_key,observation_date,value_numeric,source_manifest_id,revision_tag");
      url.searchParams.set("series_key", `eq.${seriesKey}`);
      url.searchParams.set("order", "observation_date.asc");
    });
    stored.set(seriesKey, new Map(rows.map((row) => [row.observation_date, row])));
  }
  return stored;
}



/**
 * Decide what may be written for one series.
 *
 * The stored rows are compared whatever the key's history: a date both sides hold must agree to the publishers'
 * printing resolution, and only dates the stored series does not hold are offered for writing, so a re-run cannot
 * duplicate a date. The minimum-overlap guard is the identity test for a key another route already carried; a key
 * this batch introduced has no earlier route to be identical to, so it is compared and deduplicated but not gated.
 */
function planOne(entry, storedForSeries, start, end, minimumOverlap) {
  const captured = withinRange(entry.map, start, end);
  const identity = { checked: false, shared_dates: 0, disagreements: [], max_abs_difference: null, guard: "none" };
  const rows = [];
  for (const [date, value] of captured.entries()) {
    const storedRow = storedForSeries.get(date);
    if (!storedRow) {
      rows.push(buildRow(entry.series, date, value));
      continue;
    }
    identity.shared_dates += 1;
    const difference = Math.abs(Number(storedRow.value_numeric) - value);
    identity.max_abs_difference =
      identity.max_abs_difference === null ? difference : Math.max(identity.max_abs_difference, difference);
    if (difference > PRINTING_RESOLUTION) {
      identity.disagreements.push({ date, captured: value, stored: Number(storedRow.value_numeric) });
    }
  }
  identity.checked = identity.shared_dates > 0;
  if (entry.series.existing) {
    identity.guard = "pre-existing key: overlap and value agreement enforced";
    if (identity.shared_dates < minimumOverlap) {
      throw new Error(
        `${entry.series.seriesKey}: only ${identity.shared_dates} shared date(s) between the capture and the stored ` +
          `series, below the ${minimumOverlap} this run requires before it may treat the two as one instrument`
      );
    }
  } else {
    identity.guard = identity.checked
      ? "key introduced by this batch: already stored dates compared and deduplicated, no overlap guard"
      : "key introduced by this batch with nothing stored yet";
  }
  if (identity.disagreements.length) {
    throw new Error(
      `${entry.series.seriesKey}: ${identity.disagreements.length} shared date(s) disagree by more than ` +
        `${PRINTING_RESOLUTION}: ${JSON.stringify(identity.disagreements.slice(0, 5))}`
    );
  }
  const storedInRange = [...storedForSeries.keys()].filter((date) => date >= start && date <= end);
  return {
    series_key: entry.series.seriesKey,
    register_name: entry.series.registerName,
    vendor_symbol: entry.series.vendorSymbol,
    existing_series_key: entry.series.existing,
    captured_dates_in_range: captured.size,
    stored_dates_in_range: storedInRange.length,
    identity,
    rows_to_write: rows.length,
    first_row: rows.length ? rows[0].observation_date : null,
    last_row: rows.length ? rows[rows.length - 1].observation_date : null,
    stored_dates_not_offered_by_the_capture: storedInRange.filter((date) => !captured.has(date)).length,
    sources: entry.sources,
    rows,
  };
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  const start = args.start || "2024-12-02";
  const end = args.end || "2026-11-30";
  assertDateRange(start, end);
  if (!args["par-dir"] || !args["real-dir"]) throw new Error("--par-dir and --real-dir are both required");
  const minimumOverlap = Number(args["min-overlap"] || 400);

  const supabaseUrl = requireEnv("SUPABASE_URL").replace(/\/$/, "");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

  const filesByKind = {};
  const dirByKind = { par: path.resolve(args["par-dir"]), real: path.resolve(args["real-dir"]) };
  for (const kind of ["par", "real"]) {
    const names = fs.readdirSync(dirByKind[kind]).filter((name) => FILE_PATTERN[kind].test(name)).sort();
    if (!names.length) throw new Error(`no ${kind} CSV under ${dirByKind[kind]}`);
    filesByKind[kind] = names.map((name) => path.join(dirByKind[kind], name));
  }

  const entries = SERIES.map((series) =>
    collectSeries(series, dirByKind[series.fileKind], filesByKind[series.fileKind])
  );
  const stored = await readStored(
    supabaseUrl,
    serviceRoleKey,
    SERIES.map((series) => series.seriesKey)
  );

  const plans = [];
  for (const entry of entries) {
    const plan = planOne(entry, stored.get(entry.series.seriesKey), start, end, minimumOverlap);
    plans.push(plan);
    const identityWords = plan.identity.checked
      ? `${plan.identity.shared_dates} shared date(s), max |difference| ${plan.identity.max_abs_difference}`
      : "no stored date inside the range to compare (nothing was stored for these dates yet)";
    console.log(
      `[plan] ${plan.series_key}: captured=${plan.captured_dates_in_range} stored=${plan.stored_dates_in_range} ` +
        `identity={${identityWords}} guard={${plan.identity.guard}} rows_to_write=${plan.rows_to_write} ` +
        `range=${plan.first_row || "-"}..${plan.last_row || "-"}`
    );
  }

  const totalRows = plans.reduce((sum, plan) => sum + plan.rows_to_write, 0);
  if (!totalRows) {
    console.log("Nothing to write: every captured date inside the range is already stored.");
    return;
  }
  if (!args.apply) {
    console.log(`Dry plan only: ${totalRows} row(s) would be written. Re-run with --apply to write them.`);
    return;
  }

  const manifestPayload = {
    manifest_name: MANIFEST.manifestName,
    source_type: "api_export",
    vendor_name: MANIFEST.vendorName,
    dataset_name: MANIFEST.datasetName,
    asset_scope: MANIFEST.assetScope,
    coverage_start: start,
    coverage_end: end,
    frequency: "daily",
    import_mode: "historical_backfill",
    schema_version: "v1",
    normalization_version: NORMALIZATION_VERSION,
    source_uri: MANIFEST.sourceUri,
    metadata: {
      importer: IMPORTER,
      revision_tag: REVISION_TAG,
      storage_right:
        "the rights lane records US Treasury data as PUBLIC_GOVERNMENT_DATA for storage; the FRED lane is " +
        "unresolved, so the publisher's own file is the storage-authorised route to the same curve",
      series: plans.map((plan) => ({
        series_key: plan.series_key,
        register_name: plan.register_name,
        vendor_symbol: plan.vendor_symbol,
        already_stored_by_another_route: plan.existing_series_key,
        rows_written: plan.rows_to_write,
        identity_shared_dates: plan.identity.shared_dates,
        identity_max_abs_difference: plan.identity.max_abs_difference,
      })),
      captures: plans.flatMap((plan) =>
        plan.sources.map((source) => ({ series_key: plan.series_key, ...source }))
      ),
      last_imported_at: new Date().toISOString(),
    },
  };
  const manifest = await ensureManifest(
    supabaseUrl,
    serviceRoleKey,
    { manifestName: MANIFEST.manifestName, vendorName: MANIFEST.vendorName, assetScope: MANIFEST.assetScope },
    manifestPayload
  );
  console.log(`[manifest] ${manifest.id}`);

  const rows = plans.flatMap((plan) =>
    plan.rows.map((row) => Object.assign({}, row, { source_manifest_id: manifest.id }))
  );
  const submitted = await upsertRows(supabaseUrl, serviceRoleKey, TABLE, rows, ON_CONFLICT);
  console.log(`[write] submitted ${submitted} row(s)`);

  const readBack = await fetchAllRows(supabaseUrl, serviceRoleKey, TABLE, (url) => {
    url.searchParams.set("select", "series_key,observation_date,value_numeric,revision_tag,source_manifest_id");
    url.searchParams.set("source_manifest_id", `eq.${manifest.id}`);
    url.searchParams.set("order", "series_key.asc,observation_date.asc");
  });
  const readBackByKey = new Map();
  for (const row of readBack) {
    if (!readBackByKey.has(row.series_key)) readBackByKey.set(row.series_key, new Map());
    readBackByKey.get(row.series_key).set(row.observation_date, row);
  }
  let mismatches = 0;
  for (const row of rows) {
    const seriesRows = readBackByKey.get(row.series_key);
    const found = seriesRows ? seriesRows.get(row.observation_date) : null;
    if (!found) {
      mismatches += 1;
      continue;
    }
    if (Math.abs(Number(found.value_numeric) - row.value_numeric) > 1e-9) mismatches += 1;
    else if (found.revision_tag !== REVISION_TAG) mismatches += 1;
  }
  console.log(
    `[read-back] ${readBack.length} row(s) under manifest ${manifest.id}; ` +
      `${mismatches} mismatch(es) against what was submitted`
  );

  await updateManifest(supabaseUrl, serviceRoleKey, manifest.id, {
    row_count: readBack.length,
    coverage_start: start,
    coverage_end: end,
    metadata: Object.assign({}, manifestPayload.metadata, {
      read_back_rows: readBack.length,
      read_back_mismatches: mismatches,
      read_back_at: new Date().toISOString(),
    }),
  });

  console.log(
    JSON.stringify(
      {
        manifest_id: manifest.id,
        range: { start, end },
        rows_submitted: submitted,
        rows_read_back: readBack.length,
        read_back_mismatches: mismatches,
        series: plans.map((plan) => ({
          series_key: plan.series_key,
          rows_written: plan.rows_to_write,
          first_row: plan.first_row,
          last_row: plan.last_row,
          identity_shared_dates: plan.identity.shared_dates,
          identity_max_abs_difference: plan.identity.max_abs_difference,
        })),
      },
      null,
      2
    )
  );
  if (mismatches > 0) throw new Error(`read-back found ${mismatches} mismatch(es)`);
}

if (require.main === module) {
  run().catch((error) => {
    console.error(`Treasury yield import refused or failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { SERIES, MANIFEST, parseArgs, parseCsvLine, toIsoDate, readCapture };
