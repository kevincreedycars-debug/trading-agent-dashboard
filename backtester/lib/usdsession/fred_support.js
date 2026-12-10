"use strict";

/**
 * The four acquisition helpers the 05:00 macro as-of frame builder needs, kept in one place.
 *
 * Provenance: `backtester/lib/usd24h/acquire.js` was the accepted source for `sha256`, `ensureDir`,
 * `fredUrl` and `parseFredCsv`, and the frame builder in
 * `backtester/scripts/build_macro_asof_inventory.js` required them from there. That whole `usd24h`
 * library was retired from this checkout (its last tree is c1ea8ab24), which is why the documented
 * frame build could not run even though its two output artefacts are committed. These four functions
 * are copied **verbatim** from that file - same URL, same parser, same hashing - so a rebuild produces
 * the same bytes it produced in 2026-10-13; only the surrounding dead library (Yahoo, Bundesbank and
 * local-cache acquisition, none of which the frame uses) was left behind.
 *
 * Do not add features here. If the frame ever needs a different acquisition rule, that is a new
 * version, not an edit to this one.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

/** FRED's public CSV endpoint: no API key, no account, and the same URL shape the 2026-10-13 build used. */
function fredUrl(seriesId, start, end) {
  return `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}&cosd=${start}&coed=${end}`;
}

function parseFredCsv(text) {
  const observations = [];
  const lines = String(text).trim().split(/\r?\n/);
  for (const line of lines.slice(1)) {
    const [rawDate, rawValue] = line.split(",");
    const dateLiteral = String(rawDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateLiteral)) continue;
    const valueText = String(rawValue ?? "").trim();
    const value = valueText === "" || valueText === "." ? null : Number(valueText);
    if (value !== null && !Number.isFinite(value)) continue;
    observations.push({ date: dateLiteral, value });
  }
  return observations;
}

/**
 * Per-series counts used by the inventory. Copied verbatim from the same retired file: counting
 * `null` observations matters because FRED writes "." on holidays and those cells must not be
 * mistaken for real values.
 */
function summarize(observations) {
  const dates = observations.map((entry) => entry.date).sort();
  return {
    observation_count: observations.length,
    missing_values: observations.filter((entry) => entry.value === null).length,
    first_date: dates.length ? dates[0] : null,
    last_date: dates.length ? dates[dates.length - 1] : null
  };
}

module.exports = { sha256, ensureDir, fredUrl, parseFredCsv, summarize };
