#!/usr/bin/env node
/**
 * F3 German leg: recorded supersession and manifest bookkeeping — 2026-12-07.
 *
 * D6 names the Bundesbank ZAR series as the German leg. The warehouse holds two things under that one
 * series key that the collection has to reconcile without deleting anything:
 *
 *   - 21 `DE2Y_PLACEHOLDER` rows on 21 January 2024 dates, each duplicating a verified ZAR row. They are
 *     marked superseded (revision_tag + metadata) and kept; nothing is deleted and no value is rewritten.
 *   - one manifest whose `row_count` and `coverage_end` describe the 2026-06-21 run. They are refreshed to
 *     describe what the table actually holds, and the run is appended to the manifest's own metadata.
 *
 * Default is a dry run that prints what would change. `--apply` performs it.
 */

const { fetchAllRows, getSupabaseHeaders } = require("../backtester/lib/historical_common");

const SERIES_KEY = "de_2y_yield";
const ZAR = "BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A";
const SUPERSEDED_TAG = "superseded_by_zar_20261207";

function env() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not in the child environment");
  return { url, key };
}

async function patch({ url, key }, table, filter, body) {
  const target = new URL(`${url}/rest/v1/${table}`);
  for (const [name, value] of Object.entries(filter)) target.searchParams.set(name, `eq.${value}`);
  const response = await fetch(target.toString(), {
    method: "PATCH",
    headers: getSupabaseHeaders(key, "return=minimal"),
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`PATCH ${table} failed: HTTP ${response.status} ${await response.text()}`);
  return response.status;
}

async function load({ url, key }) {
  const rows = await fetchAllRows(url, key, "historical_macro_series", (target) => {
    target.searchParams.set("series_key", `eq.${SERIES_KEY}`);
    target.searchParams.set("select", "id,source_manifest_id,observation_date,value_numeric,vendor_symbol,revision_tag,metadata");
    target.searchParams.set("order", "observation_date.asc");
  });
  const manifests = await fetchAllRows(url, key, "historical_source_manifests", (target) => {
    target.searchParams.set("select", "id,manifest_name,vendor_name,asset_scope,coverage_start,coverage_end,row_count,source_uri,metadata,created_at");
    target.searchParams.set("vendor_name", "in.(Bundesbank,RuntimeValidationPlaceholder)");
  });
  return { rows, manifests };
}


function placeholderPlan(rows) {
  return rows
    .filter((row) => row.vendor_symbol === "DE2Y_PLACEHOLDER" && row.revision_tag !== SUPERSEDED_TAG)
    .map((row) => {
      const day = String(row.observation_date).slice(0, 10);
      const twin = rows.find(
        (other) => other.vendor_symbol === ZAR && String(other.observation_date).slice(0, 10) === day
      );
      return {
        id: row.id,
        date: day,
        value_preserved: row.value_numeric,
        verified_twin_id: twin ? twin.id : null,
        verified_twin_value: twin ? twin.value_numeric : null,
        metadata: Object.assign({}, row.metadata || {}, {
          supersession: {
            status: "superseded_not_deleted",
            superseded_by_series: ZAR,
            superseded_by_row_id: twin ? twin.id : null,
            basis:
              "Owner decision D6 of 2026-12-07 approved the Bundesbank ZAR 2.0-year derived yield as the German leg; this row is a runtime-validation placeholder, kept for provenance and no longer the reading for its date.",
            decided_on: "2026-12-07"
          }
        })
      };
    });
}

function manifestPlan(manifests, rows) {
  return manifests
    .filter((manifest) => manifest.asset_scope === "USD")
    .map((manifest) => {
      const own = rows.filter((row) => row.source_manifest_id === manifest.id);
      const dates = own.map((row) => String(row.observation_date).slice(0, 10)).sort();
      // What this run supersedes: the placeholder rows this manifest holds. Already-tagged rows stay counted.
      const superseded = own.filter(
        (row) => row.vendor_symbol === "DE2Y_PLACEHOLDER" || row.revision_tag === SUPERSEDED_TAG
      ).length;
      return {
        id: manifest.id,
        manifest_name: manifest.manifest_name,
        recorded: { coverage_start: manifest.coverage_start, coverage_end: manifest.coverage_end, row_count: manifest.row_count },
        measured: {
          coverage_start: dates[0] || manifest.coverage_start,
          coverage_end: dates[dates.length - 1] || manifest.coverage_end,
          row_count: own.length,
          superseded_rows: superseded,
          current_rows: own.length - superseded
        }
      };
    });
}


function manifestHoldsTheLeg(entry, rows) {
  return rows.some((row) => row.source_manifest_id === entry.id && row.vendor_symbol === ZAR);
}

(async () => {
  const apply = process.argv.includes("--apply");
  const connection = env();
  const { rows, manifests } = await load(connection);
  const placeholders = placeholderPlan(rows);
  const manifestRows = manifestPlan(manifests, rows);

  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    placeholder_rows_to_supersede: placeholders.length,
    placeholder_dates: placeholders.map((entry) => entry.date),
    placeholder_sample: placeholders.slice(0, 3),
    every_placeholder_has_a_verified_twin: placeholders.every((entry) => entry.verified_twin_id !== null),
    placeholder_values_match_their_twin: placeholders.every((entry) => entry.verified_twin_value === entry.value_preserved),
    manifests: manifestRows
  }, null, 2));

  if (!apply) return;

  let patched = 0;
  for (const entry of placeholders) {
    await patch(connection, "historical_macro_series", { id: entry.id }, {
      revision_tag: SUPERSEDED_TAG,
      metadata: entry.metadata
    });
    patched += 1;
  }

  const stamped = new Date().toISOString();
  for (const entry of manifestRows) {
    const current = (manifests.find((manifest) => manifest.id === entry.id) || {}).metadata || {};
    const holdsTheLeg = manifestHoldsTheLeg(entry, rows);
    await patch(connection, "historical_source_manifests", { id: entry.id }, {
      coverage_start: entry.measured.coverage_start,
      coverage_end: entry.measured.coverage_end,
      row_count: entry.measured.row_count,
      metadata: Object.assign({}, current, holdsTheLeg ? {
        source_series: ZAR,
        source_title:
          "Yields, derived from the term structure of interest rates, on listed Federal securities with annual coupon payments / residual maturity of 2.0 years / daily data",
        convention_note:
          "Annual-coupon, model-derived par-type yield. It is not a semi-annual par constant maturity and is not converted or re-based here.",
        last_reconciled_at: stamped,
        last_reconciliation: {
          decision: "D6 approved by the owner on 2026-12-07",
          rows_written_20261207: 151,
          rows_written_range: "2026-05-01..2026-11-30",
          reused_verified_rows: 2113,
          superseded_placeholder_rows: entry.measured.superseded_rows,
          note: "Rows dated on or before 2026-04-30 were compared against the same fetch (0 mismatches) and reused rather than rewritten."
        }
      } : {
        last_reconciled_at: stamped,
        last_reconciliation: {
          decision: "D6 approved by the owner on 2026-12-07",
          superseded_rows: entry.measured.superseded_rows,
          note: "Rows in this manifest are runtime-validation placeholders. They are kept and marked superseded by the approved Bundesbank ZAR series; no value is deleted or rewritten."
        }
      })
    });
  }

  const after = await load(connection);
  const zarDates = new Map();
  for (const row of after.rows) {
    if (row.vendor_symbol !== ZAR) continue;
    const day = String(row.observation_date).slice(0, 10);
    zarDates.set(day, (zarDates.get(day) || 0) + 1);
  }
  const ordered = [...zarDates.keys()].sort();
  console.log(JSON.stringify({
    applied_at: stamped,
    placeholder_rows_patched: patched,
    zar_rows: after.rows.filter((row) => row.vendor_symbol === ZAR).length,
    zar_distinct_dates: zarDates.size,
    zar_duplicate_dates: [...zarDates.values()].filter((value) => value > 1).length,
    placeholder_rows_remaining: after.rows.filter((row) => row.vendor_symbol === "DE2Y_PLACEHOLDER").length,
    placeholder_rows_marked_superseded: after.rows.filter((row) => row.vendor_symbol === "DE2Y_PLACEHOLDER" && row.revision_tag === SUPERSEDED_TAG).length,
    first_zar_date: ordered[0],
    last_zar_date: ordered[ordered.length - 1]
  }, null, 2));
})().catch((error) => {
  console.error("RECONCILE FAIL", error.stack || error.message);
  process.exitCode = 1;
});

