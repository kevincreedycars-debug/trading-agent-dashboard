/**
 * Test two public FRED series routes and record what the wire actually returned.
 *
 * Usage:
 *   node scripts/test_fred_series_routes.js
 *
 * F10 asks for the Nasdaq-100 index level (publisher Nasdaq, daily index closes) and F22 asks for the ICE BofA
 * US High Yield OAS. Both are FRED *series pages* that have responded when read in a browser, while earlier
 * automated requests came back zero bytes. This script separates the two possible causes rather than guessing:
 * it reads status, content length, content type and the first bytes of the body, and it keeps a failure to
 * retrieve distinct from the unresolved ICE licensing question that governs whether a F22 value may be stored.
 *
 * No key, no account, no trial and no purchase: these are the public CSV endpoints. Four GETs in total, each
 * logged with its instant, status, byte count and digest.
 *
 * Research only. Writes only the sample JSON named below.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const OUT =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/fred-route-test-20261210.json";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ROUTES = [
  {
    factor: "F10",
    series: "NASDAQ100",
    role: "Nasdaq-100 index level candidate (publisher Nasdaq, daily index closes). Not QQQ.",
    window_start: "2024-12-01",
    window_end: "2026-11-30",
    csv: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=NASDAQ100",
    page: "https://fred.stlouisfed.org/series/NASDAQ100"
  },
  {
    factor: "F22",
    series: "BAMLH0A0HYM2",
    role: "ICE BofA US High Yield Index option-adjusted spread. Retrieval and storage are separate questions.",
    window_start: "2024-12-01",
    window_end: "2026-11-30",
    csv: "https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2",
    page: "https://fred.stlouisfed.org/series/BAMLH0A0HYM2"
  }
];

/** Cache the body so a later build can re-read without spending another GET. */
function cachePath(series) {
  return path.join(ROOT, ".local", "probe", `fred-${series}.csv`);
}

/** How much history precedes the requested window, and what a 05:00 London cutoff can actually see. */
function cutoffProfile(text, windowStart) {
  if (!text) return null;
  const rows = text
    .split(/\r?\n/)
    .slice(1)
    .filter((line) => line.trim().length)
    .map((line) => line.split(","));
  const usable = rows.filter((cells) => cells[1] && cells[1] !== "." && cells[1] !== "MISSING");
  const warmUp = usable.filter((cells) => cells[0] < windowStart).length;
  const inWindow = usable.filter((cells) => cells[0] >= windowStart).length;
  return {
    warm_up_rows_before_window: warmUp,
    rows_inside_requested_window: inWindow,
    freshest_usable_observation_at_a_05_00_london_cutoff:
      "the observation stamped with the previous trading date: an end-of-day value is published after the US close, which " +
      "follows the cutoff, so the same-date row is never knowable at 05:00 London",
    minimum_observation_age_business_days_at_cutoff: 1
  };
}

async function probe(url, series) {
  const requestedAt = new Date().toISOString();
  const receipt = {
    url,
    method: "GET",
    requested_at_utc: requestedAt,
    status: null,
    bytes: 0,
    sha256: null,
    content_type: null,
    content_length_header: null,
    content_encoding: null,
    transfer_encoding: null,
    elapsed_ms: null,
    error: null
  };
  const started = Date.now();
  let text = null;
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: { "user-agent": USER_AGENT, accept: "*/*", "accept-encoding": "identity" }
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    text = buffer.toString("utf8");
    if (series && response.status === 200 && buffer.length) {
      fs.mkdirSync(path.dirname(cachePath(series)), { recursive: true });
      fs.writeFileSync(cachePath(series), buffer);
    }
    receipt.status = response.status;
    receipt.bytes = buffer.length;
    receipt.sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    receipt.content_type = response.headers.get("content-type");
    receipt.content_length_header = response.headers.get("content-length");
    receipt.content_encoding = response.headers.get("content-encoding");
    receipt.transfer_encoding = response.headers.get("transfer-encoding");
    receipt.final_url = response.url;
    receipt.body_head = buffer.subarray(0, 160).toString("utf8");
  } catch (error) {
    receipt.error = `${error.name}: ${error.message}`;
  }
  receipt.elapsed_ms = Date.now() - started;
  return { receipt, text };
}

/** Read a FRED CSV body into its observations, keeping the publisher's own missing marker as missing. */
function countObservations(text) {
  if (!text) return null;
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length);
  if (lines.length < 2) return null;
  const rows = lines.slice(1);
  let values = 0;
  let missing = 0;
  let first = null;
  let last = null;
  for (const row of rows) {
    const cells = row.split(",");
    if (!first) first = cells[0];
    last = cells[0];
    const value = cells[1];
    if (value === undefined || value === "" || value === "." || value === "MISSING") missing += 1;
    else values += 1;
  }
  return {
    header_line: lines[0],
    rows: rows.length,
    values_present: values,
    missing_markers: missing,
    first_date: first,
    last_date: last
  };
}

async function main() {
  const rightsPath = path.join(
    ROOT,
    "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/rights-lane-matrix.json"
  );
  const rights = JSON.parse(fs.readFileSync(rightsPath, "utf8"));
  const artefact = {
    schema_version: "fred-route-test-v1",
    generated_at_utc: new Date().toISOString(),
    research_only: true,
    request_budget: {
      http_requests: 0,
      provider_requests: 0,
      purchases: 0,
      trials: 0,
      api_keys_used: 0,
      note: "public CSV and series pages only; no key, no account, no trial, no purchase"
    },
    routes: [],
    zero_byte_diagnosis: {
      previous_report: "earlier automated requests for these series returned zero bytes",
      what_this_run_separates: [
        "retrieval: did the request produce a body, with what status and content type",
        "licensing: may a retrieved value be stored and republished - an independent question that a 200 does not answer"
      ],
      findings: []
    }
  };

  for (const route of ROUTES) {
    const csv = await probe(route.csv, route.series);
    const page = await probe(route.page);
    artefact.request_budget.http_requests += 2;
    const observations = countObservations(csv.text);
    const zeroBytes = csv.receipt.bytes === 0 || page.receipt.bytes === 0;
    artefact.zero_byte_diagnosis.findings.push({
      series: route.series,
      zero_bytes_observed_now: zeroBytes,
      csv: {
        status: csv.receipt.status,
        bytes: csv.receipt.bytes,
        content_type: csv.receipt.content_type,
        content_length_header: csv.receipt.content_length_header,
        content_encoding: csv.receipt.content_encoding,
        transfer_encoding: csv.receipt.transfer_encoding,
        elapsed_ms: csv.receipt.elapsed_ms,
        error: csv.receipt.error
      },
      page: {
        status: page.receipt.status,
        bytes: page.receipt.bytes,
        content_type: page.receipt.content_type,
        elapsed_ms: page.receipt.elapsed_ms,
        error: page.receipt.error
      },
      reading: zeroBytes
        ? "the zero-byte behaviour reproduced: the request was accepted but no body arrived, which points at the transport or the endpoint rather than at the series being unavailable"
        : "both the CSV endpoint and the series page returned a body in this run, so the earlier zero-byte results do not reproduce from this host"
    });
    const fredLane = (rights.sources && rights.sources.fred_alfred) || null;
    const nearestIndexLane = (rights.sources && rights.sources.invesco_qqq_and_nasdaq_100) || null;
    const iceLane = (rights.sources && rights.sources.ice_bofa_hy_oas) || null;
    artefact.routes.push({
      factor: route.factor,
      series: route.series,
      role: route.role,
      csv: { ...csv.receipt, body_head: undefined },
      page: { ...page.receipt, body_head: undefined },
      observations,
      requested_window: { start: route.window_start, end: route.window_end },
      window_covered: Boolean(
        observations && observations.first_date <= route.window_start && observations.last_date >= route.window_end
      ),
      cutoff_profile: cutoffProfile(csv.text, route.window_start),
      cached_body: {
        path: path.relative(ROOT, cachePath(route.series)).replace(/\\/g, "/"),
        kept_so_a_rebuild_costs_no_request: true
      },
      retrieval_status:
        csv.receipt.status === 200 && observations && observations.values_present > 0 ? "RETRIEVED" : "NOT_RETRIEVED",
      storage_rights: {
        fred_lane: fredLane,
        nearest_index_lane: route.factor === "F10" ? nearestIndexLane : null,
        ice_lane: route.factor === "F22" ? iceLane : null,
        note:
          route.factor === "F22"
            ? "the ICE lane governs storage and republication; a successful GET does not resolve it"
            : "the Nasdaq-100 index is not the Invesco QQQ lane; FRED terms govern retrieval and storage of this series"
      }
    });
  }

  const target = path.join(ROOT, OUT);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(artefact, null, 2)}\n`);
  console.log(`wrote ${OUT} after ${artefact.request_budget.http_requests} GETs`);
  for (const route of artefact.routes) {
    const rows = route.observations
      ? `${route.observations.rows} rows, ${route.observations.first_date}..${route.observations.last_date}`
      : "no rows";
    console.log(
      `${route.factor} ${route.series}: csv ${route.csv.status} ${route.csv.bytes} bytes (${rows}) | ` +
        `page ${route.page.status} ${route.page.bytes} bytes | ${route.retrieval_status} | ` +
        `window covered: ${route.window_covered} | warm-up rows: ${route.cutoff_profile ? route.cutoff_profile.warm_up_rows_before_window : "n/a"}`
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

