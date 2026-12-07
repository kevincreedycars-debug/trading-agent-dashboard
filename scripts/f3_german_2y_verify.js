#!/usr/bin/env node
/**
 * Post-collection read-back for F3's German leg: what the warehouse holds now, and the ids that were
 * marked superseded. Prints only counts, tags, dates and identifiers — no series values.
 */

const { fetchAllRows } = require("../backtester/lib/historical_common");

const SERIES_KEY = "de_2y_yield";
const ZAR = "BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A";

(async () => {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not in the child environment");

  const rows = await fetchAllRows(url, key, "historical_macro_series", (target) => {
    target.searchParams.set("series_key", `eq.${SERIES_KEY}`);
    target.searchParams.set("select", "id,source_manifest_id,observation_date,vendor_symbol,revision_tag,metadata");
    target.searchParams.set("order", "observation_date.asc");
  });
  const manifests = await fetchAllRows(url, key, "historical_source_manifests", (target) => {
    target.searchParams.set("select", "id,manifest_name,vendor_name,coverage_start,coverage_end,row_count,metadata");
    target.searchParams.set("vendor_name", "in.(Bundesbank,RuntimeValidationPlaceholder)");
  });

  const zar = rows.filter((row) => row.vendor_symbol === ZAR);
  const placeholders = rows.filter((row) => row.vendor_symbol === "DE2Y_PLACEHOLDER");
  const zarDates = new Set(zar.map((row) => String(row.observation_date).slice(0, 10)));
  const inWindow = [...zarDates].filter((day) => day >= "2024-12-02" && day <= "2026-11-30").length;
  const warmup = [...zarDates].filter((day) => day >= "2024-10-28" && day < "2024-12-02").length;
  const ordered = [...zarDates].sort();

  console.log(JSON.stringify({
    read_at_utc: new Date().toISOString(),
    rows_under_the_key: rows.length,
    zar_rows: zar.length,
    zar_distinct_dates: zarDates.size,
    zar_revision_tags: [...new Set(zar.map((row) => row.revision_tag))],
    zar_first: ordered[0],
    zar_last: ordered[ordered.length - 1],
    zar_inside_window_2024_12_02_to_2026_11_30: inWindow,
    zar_in_warmup_2024_10_28_to_2024_12_01: warmup,
    placeholder_rows: placeholders.length,
    placeholder_revision_tags: [...new Set(placeholders.map((row) => row.revision_tag))],
    placeholder_rows_untagged_base: placeholders.filter((row) => row.revision_tag === "base").length,
    placeholder_ids: placeholders.map((row) => ({ id: row.id, date: String(row.observation_date).slice(0, 10), revision_tag: row.revision_tag })),
    every_placeholder_records_its_supersession: placeholders.every(
      (row) => row.metadata && row.metadata.supersession && row.metadata.supersession.status === "superseded_not_deleted"
    ),
    dates_with_two_rows: [...rows.reduce((map, row) => {
      const day = String(row.observation_date).slice(0, 10);
      map.set(day, (map.get(day) || 0) + 1);
      return map;
    }, new Map()).entries()].filter(([, count]) => count > 1).length,
    manifests: manifests.map((manifest) => ({
      id: manifest.id,
      vendor_name: manifest.vendor_name,
      coverage_start: manifest.coverage_start,
      coverage_end: manifest.coverage_end,
      row_count: manifest.row_count,
      metadata_keys: Object.keys(manifest.metadata || {}),
      source_series: (manifest.metadata || {}).source_series || null,
      convention_note: (manifest.metadata || {}).convention_note || null,
      last_reconciliation: (manifest.metadata || {}).last_reconciliation || null
    }))
  }, null, 2));
})().catch((error) => {
  console.error("VERIFY FAIL", error.stack || error.message);
  process.exitCode = 1;
});
