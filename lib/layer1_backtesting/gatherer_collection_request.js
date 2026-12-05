/**
 * The full-window DGS2 collection request: what is still missing, who is asked for it, and what this repository
 * will check when it arrives.
 *
 * Six of the 521 requested sessions carry the DGS2 component. The reviewed assignment configuration is explicit
 * that the six-session slice is not a bulk collection (`bulk_collection_authorised: false`,
 * `network_collection_authorised: false`, `supabase_write_authorised: false`, `deployment_authorised: false`), so
 * the remaining 515 sessions cannot be collected by a builder, by a test or by this module. What this module does
 * is derive the request from the artefacts that already exist - the requested window, the assignment
 * configuration, the slice's own ALFRED rule and the sealed identities - so that the request names exact dates,
 * an exact target version and exact acceptance checks instead of "collect the window".
 *
 * It reads files and renders text. It never contacts FRED, ALFRED or Supabase, and it writes no storage row.
 *
 * Research only.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const slice = require("../data_gatherer_first_slice/dgs2_slice");
const sliceBuild = require("../data_gatherer_first_slice/slice_build");

const ROOT = path.resolve(__dirname, "../..");
const REQUEST_PATH = "data/usd-layer1-inputs/gatherer-collection-request-v1.json";
const DOC_PATH = "docs/research/usd-session/v2/DGS2_FULL_WINDOW_COLLECTION_REQUEST_20261205.md";
const WINDOW_FILE = "data/usd-layer1-inputs/window-v1.json";
const DATASET_FILE = "data/usd-layer1-backtester/gatherer/front.v3.json";
const SEAL_PATH = "data/usd-layer1-backtester/gatherer/front.v3.seal.json";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-status-v2.json";
const ASSIGNMENT_DIR = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const CONFIG_FILE = `${ASSIGNMENT_DIR}/assignment.config.json`;
const FIXTURE_FILE = `${ASSIGNMENT_DIR}/first-slice/dgs2-session-package.fixture.json`;

// Version 3 is stored, and storage never overwrites a stored version. The next collection writes the next version,
// which is what makes the two package sets distinguishable afterwards instead of one silently replacing the other.
const STORED_DATASET_VERSION = 3;
const NEXT_DATASET_VERSION = STORED_DATASET_VERSION + 1;

// The flags a bulk collection would need. They are read, never set: changing one of them is the owner's decision,
// recorded in the reviewed assignment configuration, not an edit a builder makes on its way past.
const COLLECTION_FLAGS = [
  "deployment_authorised",
  "network_collection_authorised",
  "bulk_collection_authorised",
  "supabase_write_authorised",
];

const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

// Notes are written mid-sentence ("stage it, because…") so they can be embedded anywhere; at the start of a rendered
// line the first letter is raised here rather than by rewriting the note twice.
const firstUpper = (text) => (typeof text === "string" && text.length ? text[0].toUpperCase() + text.slice(1) : text);


function countByYear(dates) {
  const counts = {};
  for (const date of dates) {
    const year = date.slice(0, 4);
    counts[year] = (counts[year] || 0) + 1;
  }
  return counts;
}

function sessionsOf(windowDoc) {
  const sessions = (windowDoc.sessions || []).map((entry) => entry.date).sort();
  const declared = windowDoc.window && windowDoc.window.session_count;
  if (declared !== sessions.length) {
    throw new Error(`the window artefact declares ${declared} sessions and lists ${sessions.length}`);
  }
  return sessions;
}

/** The sessions and identities storage holds today, read from the seal rather than from the run record. */
function heldSessionsOf({ front, seal }) {
  const packages = (front.dataset && front.dataset.packages) || [];
  const dates = packages.map((entry) => entry.session_date).sort();
  const sealed = seal.storage.identities.map((entry) => entry.package_id).sort();
  const recorded = packages.map((entry) => entry.package_id).sort();
  if (JSON.stringify(sealed) !== JSON.stringify(recorded)) {
    throw new Error("the seal and the engine-facing file no longer name the same six packages");
  }
  return {
    dataset_version: front.dataset.dataset_version,
    sessions: dates.length,
    start: dates[0] || null,
    end: dates[dates.length - 1] || null,
    session_dates: dates,
    package_ids: recorded,
    package_ids_source: "storage_read",
    set_sha256: seal.storage.set_sha256,
    read_at_utc: seal.storage.read_at_utc,
    superseded_package_ids: seal.run_record.identities.map((entry) => entry.package_id).sort(),
  };
}

function authorityOf({ config }) {
  const firstSlice = config.first_slice || {};
  const flags = {};
  for (const flag of COLLECTION_FLAGS) flags[flag] = firstSlice[flag] === true;
  const blocked = COLLECTION_FLAGS.filter((flag) => !flags[flag]);
  return {
    source: CONFIG_FILE,
    slice: firstSlice.id || null,
    slice_status: firstSlice.status || null,
    flags,
    blocked_by: blocked,
    authorises_bulk_collection: blocked.length === 0,
    note:
      blocked.length === 0
        ? "the reviewed configuration authorises a window wider than the six-session slice; the collection itself has still not been run from here"
        : `the reviewed configuration does not authorise a window wider than the six-session slice: ${blocked.join(", ")}`,
  };
}

function gapsOf({ sessions, held }) {
  const heldSet = new Set(held.session_dates);
  const missing = sessions.filter((date) => !heldSet.has(date));
  for (const date of held.session_dates) {
    if (!sessions.includes(date)) throw new Error(`a held session (${date}) is not a session of the requested window`);
  }
  return {
    sessions: missing.length,
    first_missing: missing[0] || null,
    last_missing: missing[missing.length - 1] || null,
    by_year: countByYear(missing),
    held_sessions_are_sessions: true,
    held_plus_missing: held.sessions + missing.length,
    total_sessions: sessions.length,
  };
}

/**
 * The ALFRED request the slice's own rule produces for the full window. Nothing is fetched: `alfredRequestPlan` is
 * pure, so the observation range, the realtime start and the vintage bound are computed here and printed in the
 * request rather than left to whoever runs the collection.
 */
function slicePlanOf({ config, fixture, firstSession, lastSession }) {
  const definition = slice.sliceDefinition({ config, fixture });
  const sessions = slice.sliceSessions(definition, { start: firstSession, end: lastSession });
  const plan = sliceBuild.alfredRequestPlan({ window: { start: firstSession, end: lastSession }, sessions });
  return {
    sessions: sessions.length,
    first_session: sessions[0],
    last_session: sessions[sessions.length - 1],
    series_id: plan.initial_release.seriesId,
    observation_start: plan.window.observation_start,
    observation_end: plan.window.end,
    realtime_start: plan.window.start,
    vintage_limit: plan.vintage_dates.limit,
    vintage_sort: plan.vintage_dates.sortOrder,
    realtime_bound_rule:
      "the vintage window closes on the last requested session's 05:00 Europe/London input cutoff, never on the newest published vintage",
    within_configured_period:
      sessions[0] >= definition.period.start && sessions[sessions.length - 1] <= definition.period.end,
  };
}

function acceptanceOf({ nextVersion }) {
  return [
    {
      id: "A1",
      check: "every requested session is packaged",
      detail:
        "one package per session date for all 521 sessions of 2024-12-02..2026-11-30; a session with no value keeps its package and states why, and no session is dropped to raise the count",
    },
    {
      id: "A2",
      check: "the stored level is present, not the derived transform",
      detail:
        "`stored_level.value` is a number and `value_present` is true per record; `records_with_a_value` counts the derived transform and is not a data-presence figure",
    },
    {
      id: "A3",
      check: "the five-interval transform is computed or null with a reason",
      detail:
        "null where the observations the transform needs are absent, never zero-filled and never carried forward; the declared unit is basis points",
    },
    {
      id: "A4",
      check: "availability is declared, not printed as verified",
      detail:
        "`clock_verified` stays false unless the H.15 publication instant itself is recorded; the ALFRED first-vintage date bounds availability, it does not prove the cutoff",
    },
    {
      id: "A5",
      check: "one component is not a dataset",
      detail: "`is_complete_dataset` stays false: DGS2 is one of the nine declared H1 inputs and the other eight are not in this component",
    },
    {
      id: "A6",
      check: `dataset version ${nextVersion} names the new set and version ${STORED_DATASET_VERSION} stays readable`,
      detail: `the write goes to version ${nextVersion}; the six version ${STORED_DATASET_VERSION} identities remain resolvable, so the earlier set keeps its meaning`,
    },
    {
      id: "A7",
      check: "the seal reproduces from a fresh storage read",
      detail:
        "`node scripts/build_gatherer_seal.js` then `--check`: the sealed set digest must be recomputable from what storage returns, and the identities must include every session the run claims",
    },
    {
      id: "A8",
      check: "the status is republished from the seal, and packaging is not readiness",
      detail:
        "`package_ids_source: storage_read` per packaged series; the state stays `building` until all 521 sessions and the other seven series exist, whatever the package count says",
    },
    {
      id: "A9",
      check: "the cutoff is honoured per session",
      detail:
        "the ALFRED bound is the last requested session's 05:00 Europe/London cutoff, so a publication after that instant cannot enter the payload",
    },
  ];
}

function refusalsOf({ nextVersion }) {
  return [
    `version ${STORED_DATASET_VERSION} is not overwritten, and neither are versions 1 and 2: a new set writes version ${nextVersion}`,
    "the identity source is the storage read, not the run record: the run record's six ids are named and marked superseded, never sealed as current",
    "a package is not a ready morning, and six packaged sessions are not six scorable ones",
    "a collection wider than the six-session slice is not run while the reviewed configuration withholds authorisation; the runner refuses the window rather than collecting quietly",
    "`data/usd-layer1-backtester/gatherer/front.v3.json` is not rewritten by hand: it is the evidence the seal certifies",
    "no value is invented for a session the source does not cover: an absent print stays absent, with its reason",
  ];
}

function openQuestionsOf() {
  return [
    {
      id: "Q1",
      question:
        "Does `data_gatherer_ingest_slice` accept one payload of 521 packages, or must the packages be sent in chunks while a single run receipt is kept?",
      owner: "the data gatherer (n8n workflow Bt1TfA0XXUNqiysi)",
      why_it_matters: "a chunked write that opens one run per chunk would make the run count, not the session count, the thing a reader has to reconcile",
    },
    {
      id: "Q2",
      question: "If the payload is chunked, does each chunk keep the whole window's vintage bound, or its own?",
      owner: "the data gatherer",
      why_it_matters: "a per-chunk bound changes the source fingerprint per chunk, so the same session could be packaged from a different vintage depending on the chunking",
    },
    {
      id: "Q3",
      question: "Can the H.15 publication instant be captured for each release, so `clock_verified` stops being false everywhere?",
      owner: "the data gatherer, with the source-access work",
      why_it_matters: "it is the difference between availability bounded by a first-vintage date and availability proved before the 05:00 cutoff",
    },
  ];
}

/**
 * The request itself, derived from the artefacts rather than typed. `status` is computed from the reviewed
 * configuration's own flags: a request that announced itself as authorised while the configuration withholds
 * authorisation would be the exact kind of quiet claim this repository keeps refusing to make.
 */
function buildRequest(context) {
  const body = { ...buildRequestBase(context), ...buildRequestPlan(context) };
  body.request_sha256 = sha256(JSON.stringify(body));
  return body;
}

function buildRequestBase({ windowDoc, front, seal, status, config }) {
  const sessions = sessionsOf(windowDoc);
  const period = windowDoc.window || {};
  if (period.first_session !== sessions[0] || period.last_session !== sessions[sessions.length - 1]) {
    throw new Error("the window artefact's first and last session no longer match its session list");
  }
  const held = heldSessionsOf({ front, seal });
  const gap = gapsOf({ sessions, held });
  const authority = authorityOf({ config });
  return {
    schema_version: "usd-l1-gatherer-collection-request-v1",
    research_only: true,
    status: authority.authorises_bulk_collection ? "AUTHORISED_NOT_STARTED" : "STAGED_NOT_AUTHORISED",
    status_note: authority.authorises_bulk_collection
      ? "the reviewed configuration authorises a wider window, and no collection has been run from this repository"
      : "staged, not authorised: the reviewed assignment configuration withholds the flags a bulk collection needs, and nothing here can move them",
    question:
      `Dataset version ${held.dataset_version} holds ${held.sessions} of ${sessions.length} requested sessions of ${front.dataset.series_key}. What does collecting the remaining ${gap.sessions} sessions require, and what will be checked when the set lands?`,
    collected: false,
    collected_note:
      "this request performs no retrieval and no write: no FRED or ALFRED call is made, no storage row is written and no package is re-derived",
    addressed_to: {
      owner: "the data gatherer",
      assignment: { id: config.assignment_id, version: config.assignment_version },
      dataset: {
        id: status.identity && status.identity.dataset ? status.identity.dataset.id : null,
        version: String(held.dataset_version),
      },
      write_path: "supabase rpc data_gatherer_ingest_slice",
      deployment: status.deployment || null,
    },
    component: {
      component_id: front.dataset.component_id,
      series_key: front.dataset.series_key,
      source: "FRED DGS2 (H.15 release 18), with ALFRED vintage evidence for the as-of bound",
      transform: front.transform || null,
    },
    window: {
      requested_start: period.start,
      requested_end: period.end,
      first_session: sessions[0],
      last_session: sessions[sessions.length - 1],
      total_sessions: sessions.length,
      calendar_days: period.calendar_days === undefined ? null : period.calendar_days,
      cutoff_local: period.cutoff_local || "05:00",
      cutoff_zone: period.cutoff_zone || "Europe/London",
      cutoff_offsets: period.cutoff_offsets || null,
    },
    held,
    gap,
    target: {
      dataset_version: NEXT_DATASET_VERSION,
      package_version: NEXT_DATASET_VERSION,
      reason:
        `version ${STORED_DATASET_VERSION} is stored and its ${held.sessions} identities keep their meaning; a stored version is not overwritten, so the new set is written as version ${NEXT_DATASET_VERSION}`,
      versions_kept_readable: [1, 2, STORED_DATASET_VERSION],
    },
    authority,
    coverage_today: {
      state: status.state || null,
      state_note: status.state_note || null,
      sessions_packaged: held.sessions,
      sessions_requested: sessions.length,
      required_series: status.coverage ? status.coverage.required_series : null,
      ready_series: status.coverage ? status.coverage.ready_series : null,
    },
    sources: [WINDOW_FILE, DATASET_FILE, SEAL_PATH, STATUS_PATH, CONFIG_FILE, FIXTURE_FILE],
  };
}


/** The half of the request that comes from the slice's own rules: the vintage bound, the leads and the checks. */
function buildRequestPlan({ windowDoc, config, fixture }) {
  const sessions = sessionsOf(windowDoc);
  const plan = slicePlanOf({ config, fixture, firstSession: sessions[0], lastSession: sessions[sessions.length - 1] });
  if (!plan.within_configured_period) {
    throw new Error("the requested window leaves the period the assignment configuration fixes");
  }
  const nominal = ((config.period && config.period.warmup) || {}).us_nominal_rates || {};
  const lead = windowDoc.collection || {};
  const command =
    "node scripts/run_data_gatherer_dgs2_first_slice.js" +
    ` --window-start ${sessions[0]} --window-end ${sessions[sessions.length - 1]}` +
    ` --package-version ${NEXT_DATASET_VERSION} --persist`;
  return {
    alfred: {
      series_id: plan.series_id,
      observation_start: plan.observation_start,
      observation_end: plan.observation_end,
      realtime_start: plan.realtime_start,
      vintage_limit: plan.vintage_limit,
      vintage_sort: plan.vintage_sort,
      realtime_bound_rule: plan.realtime_bound_rule,
      requests: 1,
      requests_note: "one request for the whole window, so every session is packaged against the same vintage bound",
    },
    declared_leads: {
      slice_observation_lead_days: Math.round((Date.parse(sessions[0]) - Date.parse(plan.observation_start)) / 86400000),
      slice_observation_start: plan.observation_start,
      window_collection_lead_days: lead.lead_days === undefined ? null : lead.lead_days,
      window_collection_lead_start: lead.start || null,
      assignment_warmup_start: nominal.retrieval_start || null,
      assignment_warmup_business_days:
        nominal.lookback_business_days === undefined ? null : nominal.lookback_business_days,
      note:
        "three leads already exist in the repository and none is widened here: the slice's observation lead, the window's collection lead and the assignment's warm-up. The request names all three so a collection can satisfy the widest one instead of the request quietly redefining one of them",
    },
    command,
    command_note:
      "printed, not run: the command needs live FRED and Supabase credentials plus a recorded authorisation, and it is refused while the configuration leaves any collection flag false",
    acceptance: acceptanceOf({ nextVersion: NEXT_DATASET_VERSION }),
    refusals: refusalsOf({ nextVersion: NEXT_DATASET_VERSION }),
    open_questions: openQuestionsOf(),
    what_this_does_not_establish: [
      "that the collection is authorised, scheduled or cheap: it records what would be asked and what would be checked",
      "that 521 packaged sessions are 521 ready mornings: one component of nine declared inputs, with `is_complete_dataset: false`",
      "that the sealed six are final: the seal binds them until a fresh storage read is sealed, and version 4 is where the next set lands",
    ],
  };
}

function sha256(value) {
  return require("node:crypto").createHash("sha256").update(value).digest("hex");
}

function sumOf(counts) {
  return Object.values(counts || {}).reduce((total, value) => total + value, 0);
}

/** Refuses a request that has drifted from the files it is drawn from, or that claims more than it can know. */
function assessRequest(request, { windowDoc, front, seal, status, config }) {
  const problems = [];
  const sessions = sessionsOf(windowDoc);
  const held = heldSessionsOf({ front, seal });
  const authority = authorityOf({ config });
  const expect = (condition, message) => {
    if (!condition) problems.push(message);
  };
  const copy = { ...request };
  delete copy.request_sha256;

  expect(request.schema_version === "usd-l1-gatherer-collection-request-v1", "schema_version is not the request schema");
  expect(request.window.total_sessions === sessions.length, `the request names ${request.window.total_sessions} sessions and the window holds ${sessions.length}`);
  expect(
    request.window.first_session === sessions[0] && request.window.last_session === sessions[sessions.length - 1],
    `the request's first/last session ${request.window.first_session}..${request.window.last_session} is not the window's ${sessions[0]}..${sessions[sessions.length - 1]}`
  );
  expect(request.collected === false, "the request claims a collection this builder cannot have performed");
  expect(request.held.sessions === held.sessions, `the request names ${request.held.sessions} held sessions and storage holds ${held.sessions}`);
  expect(JSON.stringify(request.held.package_ids) === JSON.stringify(held.package_ids), "the held package ids are not the sealed ids");
  expect(request.held.set_sha256 === held.set_sha256, "the held set digest is not the seal's digest");
  expect(request.gap.sessions === sessions.length - held.sessions, `the gap (${request.gap.sessions}) is not the window minus the held sessions (${sessions.length - held.sessions})`);
  expect(sumOf(request.gap.by_year) === request.gap.sessions, "the gap's per-year counts do not add up to the gap");
  expect(request.gap.held_plus_missing === sessions.length, "held plus missing is not the requested total");
  expect(request.target.dataset_version === held.dataset_version + 1, `the target version ${request.target.dataset_version} does not follow ${held.dataset_version}`);
  expect(
    request.status === (authority.authorises_bulk_collection ? "AUTHORISED_NOT_STARTED" : "STAGED_NOT_AUTHORISED"),
    `the request says ${request.status} while the configuration's flags say ${authority.authorises_bulk_collection ? "authorised" : "not authorised"}`
  );
  expect(JSON.stringify(request.authority.blocked_by) === JSON.stringify(authority.blocked_by), "the blocking flags are not the configuration's");
  expect(request.alfred.observation_start < sessions[0], "the ALFRED observation range does not start before the first session");
  expect(
    request.command.includes(`--window-start ${sessions[0]}`) && request.command.includes(`--window-end ${sessions[sessions.length - 1]}`),
    "the command does not name the requested window"
  );
  expect(request.command.includes(`--package-version ${request.target.dataset_version}`), "the command does not name the target version");
  expect(request.request_sha256 === sha256(JSON.stringify(copy)), "the request digest does not reproduce");
  expect(status.coverage && status.coverage.series, "the published status carries no coverage block");

  return { ok: problems.length === 0, problems };
}

function renderDocPartOne(request) {
  const cell = (value) => String(value === null || value === undefined ? "" : value).replace(/\|/g, "\\|").trim();
  const yes = (value) => (value ? "yes" : "**no**");
  const lines = [
    "# The full-window DGS2 collection request",
    "",
    `Staged${request.status === "AUTHORISED_NOT_STARTED" ? "" : ", and not authorised"} · research only · \`${request.status}\` · nothing collected, no storage write`,
    "",
    `Dataset version ${request.held.dataset_version} holds **${request.held.sessions} of ${request.window.total_sessions}** requested sessions`,
    `(${request.held.start} → ${request.held.end}). This request names the remaining **${request.gap.sessions}** sessions`,
    `(${request.gap.first_missing} → ${request.gap.last_missing}), the version they should be written as, and the checks that`,
    "will decide whether the collection is accepted. It does not collect anything.",
    "",
    "## The window",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Requested period | ${cell(request.window.requested_start)} → ${cell(request.window.requested_end)} (${cell(request.window.calendar_days)} calendar days) |`,
    `| Sessions | ${cell(request.window.first_session)} → ${cell(request.window.last_session)}, ${cell(request.window.total_sessions)} sessions |`,
    `| Input cutoff | ${cell(request.window.cutoff_local)} ${cell(request.window.cutoff_zone)} on the next local date |`,
    `| Cutoff mix | ${cell(Object.entries(request.window.cutoff_offsets || {}).map(([zone, count]) => `${zone} ${count}`).join(", "))} |`,
    `| Component | \`${cell(request.component.component_id)}\` (\`${cell(request.component.series_key)}\`), ${cell(request.component.source)} |`,
    "",
    "## Held, and missing",
    "",
    "| Set | Sessions | Where |",
    "| --- | --- | --- |",
    `| Sealed in version ${request.held.dataset_version} | ${cell(request.held.sessions)} | ${cell(request.held.start)} → ${cell(request.held.end)} |`,
    `| Missing from the window | ${cell(request.gap.sessions)} | ${cell(request.gap.first_missing)} → ${cell(request.gap.last_missing)} |`,
    `| Requested in total | ${cell(request.window.total_sessions)} | ${cell(request.window.first_session)} → ${cell(request.window.last_session)} |`,
    "",
    `The held set is the one storage returned (\`${cell(request.held.set_sha256).slice(0, 16)}…\`, read at ${cell(request.held.read_at_utc)}).`,
    `The run record's ${request.held.superseded_package_ids.length} identities are named and marked superseded, not deleted:`,
    "",
  ];
  for (const id of request.held.superseded_package_ids) lines.push(`- \`${cell(id)}\``);
  lines.push(
    "",
    `Missing sessions by year: ${Object.entries(request.gap.by_year).map(([year, count]) => `${year}: ${count}`).join(", ")}.`,
    "",
    "## The version this writes",
    "",
    `Target **version ${request.target.dataset_version}**, not version ${request.held.dataset_version}.`,
    `${firstUpper(request.target.reason)}.`,
    `Versions ${request.target.versions_kept_readable.join(", ")} stay readable.`,
    "",
    "## The ALFRED request the slice's own rule produces",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Series | \`${cell(request.alfred.series_id)}\` |`,
    `| Observations | ${cell(request.alfred.observation_start)} → ${cell(request.alfred.observation_end)} |`,
    `| Realtime start | ${cell(request.alfred.realtime_start)} |`,
    `| Vintage bound | last ${cell(request.alfred.vintage_limit)} vintages, ${cell(request.alfred.vintage_sort)} |`,
    `| Requests | ${cell(request.alfred.requests)} |`,
    "",
    `${firstUpper(request.alfred.realtime_bound_rule)}.`,
    `${firstUpper(request.alfred.requests_note)}.`,
    "",
    "| Lead | Value |",
    "| --- | --- |",
    `| Slice observation lead | ${cell(request.declared_leads.slice_observation_lead_days)} days, from ${cell(request.declared_leads.slice_observation_start)} |`,
    `| Window collection lead | ${cell(request.declared_leads.window_collection_lead_days)} days, from ${cell(request.declared_leads.window_collection_lead_start)} |`,
    `| Assignment warm-up | ${cell(request.declared_leads.assignment_warmup_business_days)} business days, from ${cell(request.declared_leads.assignment_warmup_start)} |`,
    "",
    `${firstUpper(request.declared_leads.note)}.`,
    "",
    "## Authorisation, as the configuration states it",
    "",
    "| Flag | Value |",
    "| --- | --- |"
  );
  for (const [flag, value] of Object.entries(request.authority.flags)) lines.push(`| \`${cell(flag)}\` | ${yes(value)} |`);
  lines.push(
    "",
    `${firstUpper(request.authority.note)}.`,
    "",
    "The command is printed here and not run; it needs live credentials and an authorisation that does not exist yet:",
    "",
    "```",
    request.command,
    "```",
    "",
    `${firstUpper(request.command_note)}.`,
    ""
  );
  return lines;
}

function renderDocPartTwo(request) {
  const cell = (value) => String(value === null || value === undefined ? "" : value).replace(/\|/g, "\\|").trim();
  const lines = ["## What will be checked when the set lands", "", "| # | Check | Detail |", "| --- | --- | --- |"];
  for (const item of request.acceptance) lines.push(`| ${cell(item.id)} | ${cell(item.check)} | ${cell(item.detail)} |`);
  lines.push("", "## What the collection must not do", "");
  for (const line of request.refusals) lines.push(`- ${line}`);
  lines.push("", "## Open questions for the owning gatherer", "");
  for (const item of request.open_questions) {
    lines.push(
      `- **${cell(item.id)} · ${cell(item.owner)}** — ${cell(item.question)}`,
      `  Why it matters: ${cell(item.why_it_matters)}`
    );
  }
  lines.push("", "## What this request does not establish", "");
  for (const line of request.what_this_does_not_establish) lines.push(`- ${line}`);
  lines.push("", "## Sources", "");
  for (const file of request.sources) lines.push(`- \`${cell(file)}\``);
  lines.push(
    "",
    `State today: \`${cell(request.coverage_today.state)}\` — ${String(request.coverage_today.state_note || "").replace(/\.$/, "")};`,
    `${request.coverage_today.sessions_packaged} of ${request.coverage_today.sessions_requested} sessions packaged and`,
    `${request.coverage_today.ready_series} of ${request.coverage_today.required_series} series ready.`,
    "",
    "Render and check: `node scripts/build_gatherer_collection_request.js [--check]`. Nothing is fetched: the request is",
    "derived from the window, the assignment configuration, the slice's ALFRED rule and the sealed identities, and it",
    "refuses to render if any of them disagrees with the others.",
    ""
  );
  return lines;
}

function renderDoc({ request }) {
  return [...renderDocPartOne(request), ...renderDocPartTwo(request)].join("\n");
}

module.exports = {
  REQUEST_PATH,
  DOC_PATH,
  WINDOW_FILE,
  DATASET_FILE,
  SEAL_PATH,
  STATUS_PATH,
  CONFIG_FILE,
  FIXTURE_FILE,
  COLLECTION_FLAGS,
  STORED_DATASET_VERSION,
  NEXT_DATASET_VERSION,
  sessionsOf,
  heldSessionsOf,
  authorityOf,
  gapsOf,
  slicePlanOf,
  buildRequest,
  assessRequest,
  renderDoc,
};

