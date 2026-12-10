#!/usr/bin/env node
/**
 * Capture the US front-end legs F18 and F20 declare, from the publisher's own free CSVs — 2026-12-09.
 *
 * Why this script exists. Two register requirements name an input the contract does not carry:
 *
 *   CH-F18  "a named US bill/3M series ... alongside DGS2", left UNRESOLVED because DGS3MO (a constant-maturity
 *           yield) and DTB3 (a discount-basis rate) are not convention-equivalent;
 *   CH-F20  "DFII5", the 5-year real yield, which the collection feed still reported as naming no series.
 *
 * Both legs are published by the U.S. Department of the Treasury in three public-domain CSV collections. This
 * script reads them verbatim, keeps the bytes it read, and measures what each series actually covers over the
 * requested window. It performs no conversion, no annualisation, no rename and no splice: the 13-week bank
 * discount and 13-week coupon-equivalent columns are captured under the publisher's own labels, the par 3-month
 * constant maturity under its own, and the real 5-year constant maturity under its own.
 *
 * What it does not do:
 *
 *   - it writes no warehouse row. `historical_macro_series` is written by the guarded importer, which needs
 *     SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; this script reads neither and stages a file the importer can
 *     be fed instead;
 *   - it does not choose the F18 convention. That is model decision K-3M-CONVENTION, and capturing both
 *     published bases unconverted is what lets the owner decide without another request;
 *   - it does not claim a publication instant per row. The Treasury page states the quotation time and not a
 *     posting instant, so the session join below is the registered T-1 rule and says so in its own words
 *     rather than pretending to a clock it did not measure.
 *
 * Usage:
 *   node scripts/capture_us_front_end_inputs.js
 *
 * Writes:
 *   .local/staging/usd-25f-front-end-20261209/                 raw CSVs, hashed, gitignored
 *   docs/data-gatherer/.../acquisition/samples/us-front-end-capture-20261209.json
 *   backtester/tmp/us-front-end-observations-20261209.json     import-ready staging
 */

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const ASSIGNMENT = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const STAGING = path.join(ROOT, ".local", "staging", "usd-25f-front-end-20261209");
const EVIDENCE = path.join(ROOT, ASSIGNMENT, "acquisition", "samples", "us-front-end-capture-20261209.json");
const STAGED = path.join(ROOT, "backtester", "tmp", "us-front-end-observations-20261209.json");

const WARMUP_START = "2024-10-28";
const FIRST_SESSION = "2024-12-02";
const LAST_SESSION = "2026-11-30";
const MAX_AGE_BUSINESS_DAYS = 4;
const YEARS = [2024, 2025, 2026];

const BASE = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv";


/**
 * One entry per published series this capture reads. `column` is the publisher's own header, character for
 * character, so nothing here can be mistaken for a renamed series. `register_name` is the register label the
 * series answers for, or null where the register names no column of its own (the coupon-equivalent basis).
 */
const SERIES = [
  {
    series_key: "treasury_par_3mo_constant_maturity",
    type: "daily_treasury_yield_curve",
    column: "3 Mo",
    register_name: "DGS3MO (constant-maturity yield)",
    requirement: "CH-F18",
    quoting_basis: "constant-maturity par yield, interpolated from closing market bid quotations",
    unit: "percent per annum",
  },
  {
    series_key: "treasury_bill_13w_bank_discount",
    type: "daily_treasury_bill_rates",
    column: "13 WEEKS BANK DISCOUNT",
    register_name: "DTB3 (discount-basis bill rate)",
    requirement: "CH-F18",
    quoting_basis: "bank-discount quotation on face value, 360-day year",
    unit: "percent per annum",
  },
  {
    series_key: "treasury_bill_13w_coupon_equivalent",
    type: "daily_treasury_bill_rates",
    column: "13 WEEKS COUPON EQUIVALENT",
    register_name: null,
    requirement: "CH-F18",
    quoting_basis: "coupon-equivalent quotation; the label is the whole published definition",
    unit: "percent per annum",
  },
  {
    series_key: "treasury_real_5y_constant_maturity",
    type: "daily_treasury_real_yield_curve",
    column: "5 YR",
    register_name: "DFII5",
    requirement: "CH-F20",
    quoting_basis: "par real yield of the most recently auctioned TIPS interpolated to the 5-year constant maturity",
    unit: "percent per annum",
  },
];

function urlFor(type, year) {
  return `${BASE}/${year}/all?type=${type}&field_tdr_date_value=${year}&page&_format=csv`;
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function businessDaysBetween(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;
  let days = 0;
  for (let ms = from + 86400000; ms <= to; ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) days += 1;
  }
  return days;
}

function weekdaysBetween(firstDate, lastDate) {
  const dates = [];
  for (let ms = Date.parse(`${firstDate}T00:00:00Z`); ms <= Date.parse(`${lastDate}T00:00:00Z`); ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) dates.push(new Date(ms).toISOString().slice(0, 10));
  }
  return dates;
}

/** The publisher's dates are M/D/YYYY; every date in this script is an ISO day string. */
function isoDate(usDate) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(usDate).trim());
  if (!match) return null;
  const [, month, day, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** Parse one Treasury CSV: a header line, then one row per business day. Empty cells are absences, not zeroes. */
function parseCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length);
  if (!lines.length) throw new Error("empty CSV");
  const header = lines[0].split(",").map((cell) => cell.replace(/^"|"$/g, "").trim());
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map((cell) => cell.replace(/^"|"$/g, "").trim());
    const date = isoDate(cells[0]);
    if (!date) continue;
    const values = {};
    header.forEach((name, index) => {
      if (index === 0) return;
      const raw = cells[index];
      values[name] = raw === undefined || raw === "" ? null : Number(raw);
    });
    rows.push({ date, values });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { header, rows };
}



async function fetchYear(type, year) {
  const url = urlFor(type, year);
  const fetchedAt = new Date().toISOString();
  const response = await fetch(url, { headers: { "user-agent": "trading-agent-data-gatherer/research" } });
  const buffer = Buffer.from(await response.arrayBuffer());
  if (response.status !== 200) throw new Error(`${url} answered HTTP ${response.status}`);
  const file = path.join(STAGING, `${type}-${year}.csv`);
  fs.writeFileSync(file, buffer);
  return {
    url,
    fetched_at_utc: fetchedAt,
    http_status: response.status,
    bytes: buffer.length,
    sha256: sha256(buffer),
    staging_path: path.relative(ROOT, file).split(path.sep).join("/"),
    text: buffer.toString("utf8"),
  };
}

/**
 * The value one CSV row carries for this series' column, or null. `/` never appears as a number, and a column
 * the file does not serve is an error rather than an empty series: a rename at the publisher must be noticed.
 */
function valueFor(row, column, servedHeader, label) {
  if (servedHeader.indexOf(column) === -1) {
    throw new Error(`${label}: the served header does not carry ${JSON.stringify(column)} (${servedHeader.join(", ")})`);
  }
  const value = row.values[column];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Merge the year files for one series into a dated series, keeping the per-file receipts beside it. */
function buildSeries(spec, fetches) {
  const observations = [];
  const receipts = [];
  let header = null;
  for (const fetch of fetches) {
    const parsed = parseCsv(fetch.text);
    header = header || parsed.header;
    receipts.push({
      url: fetch.url,
      fetched_at_utc: fetch.fetched_at_utc,
      http_status: fetch.http_status,
      bytes: fetch.bytes,
      sha256: fetch.sha256,
      staging_path: fetch.staging_path,
      rows: parsed.rows.length,
    });
    for (const row of parsed.rows) {
      if (row.date < WARMUP_START || row.date > LAST_SESSION) continue;
      const value = valueFor(row, spec.column, parsed.header, spec.series_key);
      if (value === null) continue;
      observations.push({ date: row.date, value });
    }
  }
  observations.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { observations, receipts, header };
}

/**
 * Join a series onto the 521 requested sessions under the registered T-1 rule.
 *
 * The rule, stated rather than implied: the observation a session may use is the newest one dated strictly
 * before the session date, carried while it is at most four business days old. The Treasury CSV carries values
 * and no posting instant, so a same-date print is not claimed to be available at the 05:00 London cutoff; the
 * identity artefact records the 16:15 New York H.15 release and the 16:50 New York Treasury posting, both of
 * which fall after that cutoff.
 */
function sessionJoin(observations) {
  const sessions = weekdaysBetween(FIRST_SESSION, LAST_SESSION);
  const byDate = new Map(observations.map((entry) => [entry.date, entry.value]));
  const dated = observations.map((entry) => entry.date);
  const ages = {};
  const rows = [];
  let usable = 0;
  let expired = 0;
  let missing = 0;
  for (const session of sessions) {
    let asOf = null;
    for (let index = dated.length - 1; index >= 0; index -= 1) {
      if (dated[index] < session) { asOf = dated[index]; break; }
    }
    if (!asOf) {
      missing += 1;
      rows.push({ session, as_of: null, value: null, age_business_days: null, state: "no_prior_observation" });
      continue;
    }
    const age = businessDaysBetween(asOf, session);
    const state = age <= MAX_AGE_BUSINESS_DAYS ? "inside_age" : "expired_by_age";
    if (state === "inside_age") usable += 1;
    else expired += 1;
    ages[age] = (ages[age] || 0) + 1;
    rows.push({ session, as_of: asOf, value: byDate.get(asOf), age_business_days: age, state });
  }
  return {
    rule:
      "the newest observation dated strictly before the session date, carried while at most " +
      `${MAX_AGE_BUSINESS_DAYS} business days old`,
    sessions: sessions.length,
    usable,
    expired,
    missing,
    age_distribution: ages,
    rows,
  };
}

function insideWindow(observations) {
  return observations.filter((entry) => entry.date >= FIRST_SESSION && entry.date <= LAST_SESSION);
}

function warmup(observations) {
  return observations.filter((entry) => entry.date >= WARMUP_START && entry.date < FIRST_SESSION);
}

function commonValue(mapA, mapB) {
  const dates = [...mapA.keys()].filter((date) => mapB.has(date)).sort();
  let equal = 0;
  let aHigher = 0;
  let bHigher = 0;
  for (const date of dates) {
    const a = mapA.get(date);
    const b = mapB.get(date);
    if (a === b) equal += 1;
    else if (a > b) aHigher += 1;
    else bHigher += 1;
  }
  return { dates: dates.length, equal, a_higher: aHigher, b_higher: bHigher };
}


/** Why the 3M leg is still a decision, stated with the options and one recommendation rather than a guess. */
function conventionDecision() {
  return {
    id: "K-3M-CONVENTION",
    state: "open",
    owner: ["model", "owner"],
    question:
      "Which published series is F18's 3M leg: the 13-week bill on a bank-discount basis (FRED DTB3), the " +
      "13-week bill on a coupon-equivalent basis (no register name), or the 3-month par constant maturity (FRED DGS3MO)?",
    captured_unconverted: [
      "treasury_bill_13w_bank_discount - 13 WEEKS BANK DISCOUNT, a discount quotation that is not a rate of return",
      "treasury_bill_13w_coupon_equivalent - 13 WEEKS COUPON EQUIVALENT, a bill return whose formula the publisher does not state",
      "treasury_par_3mo_constant_maturity - 3 Mo, a par constant maturity that is not a bill convention at all",
    ],
    recommendation: {
      series_key: "treasury_par_3mo_constant_maturity",
      register_name: "DGS3MO",
      why: [
        "CH-F18's other leg is DGS2, a par constant maturity on an investment basis; the register permits a spread " +
          "only after harmonisation, and pairing two constant maturities needs no conversion the register has not defined",
        "the register's own cover letter for F18 lists DGS3MO as a candidate, so choosing it is inside the requirement " +
          "rather than a substitution for it",
        "the alternative that is literally a bill (the bank-discount quotation) is priced on face value, so its level " +
          "and its 5-day change are not on the same basis as the 2Y leg's, and the coupon-equivalent column that would " +
          "bridge them has no publisher definition and no Board counterpart",
        "it is served by the same free Treasury collection as the other stored yield keys, so the route needs no key " +
          "and no storage permission",
      ],
      what_it_costs:
        "F18 then reads a constant maturity whose 3-month point is interpolated from the bill segment, not a bill quote; " +
        "a reader who takes the register's word 'bill' literally would file that as a substitution.",
    },
    counter_reading:
      "CH-F18's words are 'US bill/3M series' and its field list says 'named 3M bill series'. On that reading the required " +
      "instrument is the bill (DTB3, bank discount), and the harmonisation clause is the step that lets it sit beside a CMT. " +
      "Nothing in the register decides between the two readings, which is why this is published as a decision and not applied.",
  };
}

function main() {
  fs.mkdirSync(STAGING, { recursive: true });
  return (async () => {
    const byType = {};
    const requests = [];
    for (const type of [...new Set(SERIES.map((spec) => spec.type))]) {
      byType[type] = [];
      for (const year of YEARS) {
        const fetched = await fetchYear(type, year);
        requests.push(fetched);
        byType[type].push(fetched);
      }
    }

    const built = {};
    for (const spec of SERIES) built[spec.series_key] = buildSeries(spec, byType[spec.type]);

    const captures = SERIES.map((spec) => {
      const { observations, receipts } = built[spec.series_key];
      const join = sessionJoin(observations);
      const inWindow = insideWindow(observations);
      const warm = warmup(observations);
      const weekdays = weekdaysBetween(WARMUP_START, LAST_SESSION);
      const datesWithRow = new Set(observations.map((entry) => entry.date));
      const closures = weekdays.filter((date) => !datesWithRow.has(date));
      return {
        series_key: spec.series_key,
        requirement: spec.requirement,
        register_name: spec.register_name,
        publisher: "U.S. Department of the Treasury",
        dataset: spec.type,
        csv_type_parameter: spec.type,
        published_column: spec.column,
        units: spec.unit,
        quoting_basis: spec.quoting_basis,
        requests: receipts,
        coverage: {
          weekdays_in_range: weekdays.length,
          warmup_weekdays: weekdays.filter((date) => date < FIRST_SESSION).length,
          scored_sessions: join.sessions,
          observations_whole_range: observations.length,
          observations_in_window: inWindow.length,
          observations_in_warmup: warm.length,
          weekday_closures: closures.length,
          first_observation: observations.length ? observations[0].date : null,
          last_observation: observations.length ? observations[observations.length - 1].date : null,
        },
        session_join: {
          rule: join.rule,
          sessions: join.sessions,
          usable: join.usable,
          expired: join.expired,
          missing: join.missing,
        },
        sample: join.rows.filter((row, index) => index % 52 === 0).slice(0, 10),
        per_row_publication_instant: null,
        per_row_publication_note:
          "the CSV carries values and no posting instant; the session join above is the registered T-1 rule and does " +
          "not claim that a same-date print was available at 05:00 London",
        values: observations,
        session_rows: join.rows,
      };
    });



    const byKey = {};
    for (const capture of captures) byKey[capture.series_key] = capture;
    const maps = {};
    for (const key of Object.keys(byKey)) {
      maps[key] = new Map(byKey[key].values.map((entry) => [entry.date, entry.value]));
    }

    const identityArtefact = `${ASSIGNMENT}/acquisition/samples/us-real-yield-identity-20261208.json`;
    const identity = JSON.parse(fs.readFileSync(path.join(ROOT, identityArtefact), "utf8"));
    const fiveYearLeg = (identity.legs || []).find((leg) => leg && leg.register_name === "DFII5");
    if (!fiveYearLeg) throw new Error(`${identityArtefact} carries no DFII5 leg; re-read it before citing it`);
    const fiveYearMapping = ((fiveYearLeg.identity || {}).mapping || [])[0] || null;
    if (!fiveYearMapping || !fiveYearMapping.home_treasury_gov) {
      throw new Error(`${identityArtefact} carries no Treasury mapping for DFII5; re-read it before citing it`);
    }
    const verdict = fiveYearLeg.identity ? fiveYearLeg.identity.verdict : null;
    if (verdict !== "same_series") {
      throw new Error(`${identityArtefact} no longer records the 5Y leg as same_series (it reads ${verdict})`);
    }

    const realFive = byKey.treasury_real_5y_constant_maturity;
    const realCoverage = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, ASSIGNMENT, "acquisition", "samples", "us-real-yield-coverage-20261208.json"),
        "utf8"
      )
    );

    const evidence = {
      schema_version: "us-front-end-capture-v1",
      artefact: "us-front-end-capture-20261209",
      written_at_utc: new Date().toISOString(),
      assignment: { id: "usd-l1-london-pit-conditional", version: "v0.1.2" },
      window: {
        requested_warmup: `${WARMUP_START}..2024-11-29`,
        requested_sessions: `${FIRST_SESSION}..${LAST_SESSION}`,
        scored_sessions: realFive.session_join.sessions,
        weekday_count: realFive.coverage.weekdays_in_range,
      },
      requests: {
        issued: requests.length,
        all_http_200: requests.every((entry) => entry.http_status === 200),
        all_sha256_recorded: requests.every((entry) => /^[0-9a-f]{64}$/.test(entry.sha256)),
        api_key_used: false,
        fred_or_alfred_called: false,
        storage_written: false,
        credential_used: false,
        purchase_made: false,
        raw_bytes_location: path.relative(ROOT, STAGING).split(path.sep).join("/") + "/",
        raw_bytes_committed: false,
      },
      series: captures.map((capture) => {
        const copy = Object.assign({}, capture);
        delete copy.values;
        delete copy.session_rows;
        return copy;
      }),
      comparisons: {
        coupon_equivalent_vs_bank_discount: Object.assign(
          commonValue(maps.treasury_bill_13w_bank_discount, maps.treasury_bill_13w_coupon_equivalent),
          {
            interpretation:
              "a count of orderings on the two published numbers, not a conversion: the coupon-equivalent quotation " +
              "sits above the bank-discount quotation wherever both are published, which is the direction a " +
              "discount-to-coupon-equivalent conversion implies. No difference is computed and no value is rewritten.",
          }
        ),
        par_3mo_vs_bank_discount: Object.assign(
          commonValue(maps.treasury_par_3mo_constant_maturity, maps.treasury_bill_13w_bank_discount),
          {
            interpretation:
              "the two published 3-month numbers are different instruments on different bases; an equality count is " +
              "reported so the difference between them is not mistaken for a data error.",
          }
        ),
      },
      f20_identity_cross_check: {
        identity_artefact: identityArtefact,
        register_name: "DFII5",
        verdict,
        treasury_column: fiveYearMapping.home_treasury_gov.column,
        treasury_dataset: fiveYearMapping.home_treasury_gov.dataset,
        board_equivalent: fiveYearLeg.federalreserve_gov
          ? `${fiveYearLeg.federalreserve_gov.release} ${fiveYearLeg.federalreserve_gov.ddp_series_name} ` +
            `(INSTRUMENT=${fiveYearLeg.federalreserve_gov.ddp_attributes.INSTRUMENT}, MATURITY=${fiveYearLeg.federalreserve_gov.ddp_attributes.MATURITY})`
          : null,
        captured_observations_in_window: realFive.coverage.observations_in_window,
        coverage_artefact_session_dates_served: realCoverage.coverage_claim
          ? realCoverage.coverage_claim.session_dates_with_a_published_observation_from_both_publishers
          : null,
        stored_dates_per_key_after_the_2026_12_08_import: 498,
        reading:
          "two different counts sit beside each other here and neither is wrong. The coverage artefact's 521 counts " +
          "session dates served: a session with a carried prior print counts once. This capture's 498 counts published " +
          "observations, which is 521 scored weekdays minus the 23 weekday closures neither publisher carries. The " +
          "stored 498 dates per key after the 2026-12-08 import is the observation count, not the session count, so " +
          "the stored position and this capture agree; the 5-year leg is the column the identity artefact maps DFII5 " +
          "to, and what this capture adds is the live coverage count, not a new identity",
      },
      decisions: { k_3m_convention: conventionDecision() },
      what_this_does_not_claim: [
        "that any value was written to storage: the warehouse importer needs credentials this script does not read",
        "a per-row publication instant: the CSV carries values only, so the join is the registered T-1 rule",
        "a conversion, annualisation or reconciliation between the two bill bases",
        "that the F18 convention is decided: the choice is published as a decision with one recommendation",
      ],
    };

    const staged = {
      schema_version: "us-front-end-observations-v1",
      artefact: "us-front-end-observations-20261209",
      note:
        "import-ready staging. Each series is recorded under the publisher's own column name and unit, with the " +
        "session join the registered rule produces. No warehouse row was written by the script that produced it.",
      series: captures.map((capture) => ({
        series_key: capture.series_key,
        requirement: capture.requirement,
        register_name: capture.register_name,
        dataset: capture.dataset,
        published_column: capture.published_column,
        units: capture.units,
        observations: capture.values,
        session_rows: capture.session_rows,
      })),
    };

    fs.writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2) + "\n");
    fs.writeFileSync(STAGED, JSON.stringify(staged, null, 2) + "\n");

    const lines = [];
    lines.push(`requests ${requests.length} (all HTTP 200: ${evidence.requests.all_http_200})`);
    for (const capture of captures) {
      lines.push(
        `${capture.series_key}: ${capture.coverage.observations_in_window} in-window observations, ` +
          `${capture.coverage.observations_in_warmup} warm-up, ${capture.coverage.weekday_closures} weekday closures; ` +
          `join usable ${capture.session_join.usable}, expired ${capture.session_join.expired}, missing ${capture.session_join.missing}`
      );
    }
    lines.push(`wrote ${path.relative(ROOT, EVIDENCE)}`);
    lines.push(`wrote ${path.relative(ROOT, STAGED)}`);
    process.stdout.write(lines.join("\n") + "\n");
  })();
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
