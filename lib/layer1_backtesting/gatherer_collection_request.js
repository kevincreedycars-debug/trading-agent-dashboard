/**
 * The full-window DGS2 collection request: what is still missing, who is asked for it, and what this repository
 * will check when it arrives.
 *
 * Six of the 521 requested sessions carry the DGS2 component. The reviewed assignment configuration of 2026-12-01
 * records what was authorised then, and it withholds the four flags a wider collection needs
 * (`deployment_authorised: false`, `network_collection_authorised: false`, `bulk_collection_authorised: false`,
 * `supabase_write_authorised: false`). The owner's later instruction of 2026-12-05 authorises exactly those four,
 * on the existing FRED/ALFRED access with raw values kept private, and is recorded in
 * `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` rather than by rewriting the reviewed
 * configuration. The status the request publishes is computed from both records, so neither one is assumed: with
 * the authorisation record absent the request falls back to `STAGED_NOT_AUTHORISED` naming every missing flag.
 *
 * What this module does is derive the request from the artefacts that already exist - the requested window, the
 * assignment configuration, the recorded authorisation, the slice's own ALFRED rule and the sealed identities - so
 * that the request names exact dates, an exact target version and exact acceptance checks instead of "collect the
 * window". Authorisation to collect is not a collection: the request still says `collected: false`.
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
const targetModel = require("./target_model_identity");

const ROOT = path.resolve(__dirname, "../..");
const REQUEST_PATH = "data/usd-layer1-inputs/gatherer-collection-request-v1.json";
const DOC_PATH = "docs/research/usd-session/v2/DGS2_FULL_WINDOW_COLLECTION_REQUEST_20261205.md";
const WINDOW_FILE = "data/usd-layer1-inputs/window-v1.json";
const DATASET_FILE = "data/usd-layer1-backtester/gatherer/front.v3.json";
const SEAL_PATH = "data/usd-layer1-backtester/gatherer/front.v3.seal.json";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-status-v2.json";
const ASSIGNMENT_DIR = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const CONFIG_FILE = `${ASSIGNMENT_DIR}/assignment.config.json`;
const REGISTER_FILE = `${ASSIGNMENT_DIR}/requirements.register.json`;
// The owner's instruction of 2026-12-05 is recorded beside the reviewed configuration, not by editing it: the
// configuration keeps saying what was authorised at review, and this file says what was authorised afterwards.
const AUTHORISATION_FILE = "data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json";
const FIXTURE_FILE = `${ASSIGNMENT_DIR}/first-slice/dgs2-session-package.fixture.json`;

// Version 3 is stored, and storage never overwrites a stored version. The next collection writes the next version,
// which is what makes the two package sets distinguishable afterwards instead of one silently replacing the other.
const STORED_DATASET_VERSION = 3;
const NEXT_DATASET_VERSION = STORED_DATASET_VERSION + 1;

// The flags a bulk collection would need. They are read, never set: changing one of them is the owner's decision,
// recorded either in the reviewed assignment configuration or in a dated authorisation record beside it, not an
// edit a builder makes on its way past.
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

/**
 * What authorises a collection wider than the six-session slice: the reviewed configuration's own flags, and any
 * later instruction the owner recorded beside it. Both are read and neither is set here. A flag is effective only
 * when one of the two records says so, so removing either record moves the request back to
 * `STAGED_NOT_AUTHORISED` and names the flags that are then missing.
 */
/**
 * The model an authorisation applies to, read from the record itself.
 *
 * A grant that names no model cannot be applied: "collect the window" authorised for one model is not authority for
 * another, and the identity correction of 2026-12-05 exists because that distinction was being lost. A record bound to
 * a refused book - the 23-input book or the H1 package - fails here rather than being reinterpreted.
 */
function scopeOf(authorisation) {
  if (!authorisation) return null;
  const scope = authorisation.scope_binding;
  if (!scope || !scope.applies_to_model) {
    throw new Error(
      "the authorisation record carries no scope binding: a grant that names no model cannot be applied to this request"
    );
  }
  const claim = targetModel.assessBinding({
    candidate_id: scope.applies_to_model.candidate_id,
    challenger_id: scope.applies_to_model.challenger_id,
  });
  if (!claim.ok) {
    throw new Error(`the recorded authorisation is bound to a different model: ${claim.problems.join("; ")}`);
  }
  return {
    requirement: scope.requirement || null,
    applies_to_model: claim.target,
    does_not_transfer_to: (scope.does_not_transfer_to || []).slice(),
    resume_rule: scope.resume_rule || null,
  };
}

function authorityOf({ config, authorisation } = {}) {
  const firstSlice = config.first_slice || {};
  const grants = (authorisation && authorisation.grants) || {};
  const scope = scopeOf(authorisation);
  const fromConfig = {};
  const fromInstruction = {};
  const flags = {};
  for (const flag of COLLECTION_FLAGS) {
    fromConfig[flag] = firstSlice[flag] === true;
    fromInstruction[flag] = Boolean(grants[flag] && grants[flag].authorised === true);
    flags[flag] = fromConfig[flag] || fromInstruction[flag];
  }
  const blocked = COLLECTION_FLAGS.filter((flag) => !flags[flag]);
  const withheldByConfig = COLLECTION_FLAGS.filter((flag) => !fromConfig[flag]);
  const instruction = (authorisation && authorisation.instruction) || {};
  const grantedLater = COLLECTION_FLAGS.filter((flag) => !fromConfig[flag] && fromInstruction[flag]);
  return {
    source: CONFIG_FILE,
    authorisation_record: authorisation ? AUTHORISATION_FILE : null,
    authorisation_recorded_at: instruction.recorded_at || null,
    authorisation_attribution: instruction.attribution || null,
    authorisation_text: instruction.text || null,
    scope,
    slice: firstSlice.id || null,
    slice_status: firstSlice.status || null,
    flags,
    flags_from_config: fromConfig,
    flags_from_instruction: fromInstruction,
    blocked_by: blocked,
    authorises_bulk_collection: blocked.length === 0,
    conditions: (authorisation && authorisation.conditions) || [],
    does_not_authorise: (authorisation && authorisation.does_not_authorise) || [],
    note:
      blocked.length === 0
        ? `the reviewed configuration of this assignment withholds ${withheldByConfig.join(", ")} and the owner's recorded instruction of ${instruction.recorded_at} grants ${grantedLater.join(", ")} for this window on existing access with raw values kept private; the instruction authorises a collection, and no collection has been run from here`
        : authorisation
          ? `a window wider than the six-session slice is still not authorised: ${blocked.join(", ")} is withheld by the reviewed configuration and not granted by the recorded instruction of ${instruction.recorded_at || "unknown date"}`
          : `a window wider than the six-session slice is not authorised: ${blocked.join(", ")} is withheld by the reviewed configuration and no authorisation record is present beside it`,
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

/**
 * Which model this window is collected for.
 *
 * The identity is not typed here: it comes from `target_model_identity`, which imports the candidate and the frozen
 * challenger from the research modules themselves. The requirement is not typed either - the register is searched for
 * the requirement that names DGS2, so the component's role is the specification's own statement and not a caption.
 */
function targetModelOf({ register, config, seal }) {
  if (!register) throw new Error("the request needs the assignment's requirement register to name the model it collects for");
  if (register.assignment_id !== config.assignment_id || register.assignment_version !== config.assignment_version) {
    throw new Error(
      `the requirement register is ${register.assignment_id} ${register.assignment_version} and the configuration is ` +
        `${config.assignment_id} ${config.assignment_version}`
    );
  }
  const claim = targetModel.assessBinding({
    candidate_id: targetModel.CANDIDATE.id,
    challenger_id: targetModel.CHALLENGER.id,
  });
  if (!claim.ok) throw new Error(`the request's model binding does not hold: ${claim.problems.join("; ")}`);
  const requirements = register.requirements || [];
  const names = requirements.filter(
    (entry) => (entry.fields || []).some((field) => /DGS2/i.test(field)) || /DGS2/i.test(entry.statement)
  );
  const primary = names.find((entry) => entry.id === "CH-F2");
  if (!primary) {
    throw new Error("the register no longer carries CH-F2, the requirement this component is collected for");
  }
  const statuses = [...new Set(names.map((entry) => entry.status))];
  return {
    ...claim.target,
    assignment: {
      id: register.assignment_id,
      version: register.assignment_version,
      requirements: requirements.length,
      chains: (register.chains || []).length,
    },
    requirement: {
      primary: primary.id,
      chain: (primary.chains || []).slice(),
      status: primary.status,
      statement: primary.statement,
      named_by: names.map((entry) => entry.id),
    },
    compatible: true,
    why_compatible:
      `DGS2 is the series ${primary.id} names on ${(primary.chains || []).join(", ")}, an unresolved series requirement of the ` +
      "candidate's own specification; collecting it closes a data gap the specification already states, and it assumes no " +
      "sign, weight, threshold or gate",
    collection_is_not_implementation:
      "packaging DGS2 answers a data requirement; it does not give the candidate a rule, and it must not be reported as progress toward a call",
    not_a_dataset_reason:
      `the register names ${names.length} requirements that read DGS2 (${names.map((entry) => entry.id).join(", ")}), all ` +
      `${statuses.join("/")}, out of ${requirements.length}; one series is not the model`,
    recollection: {
      required: false,
      why:
        `the ${seal.storage.identities.length} stored sessions are sealed and unchanged, the request still targets dataset ` +
        "version 4, and correcting the identity rewrites no data and issues no new retrieval plan",
      sealed_dataset_version: 3,
      sealed_sessions: seal.storage.identities.length,
      sealed_set_sha256: seal.storage.set_sha256,
    },
  };
}

function acceptanceOf({ nextVersion, target }) {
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
      detail: `\`is_complete_dataset\` stays false: ${target.not_a_dataset_reason}`,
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
    `the ${STORED_DATASET_VERSION} sessions already stored are not copied into version ${nextVersion} beside newly collected ones: two ALFRED bounds inside one dataset is not one dataset, so all 521 are derived in one run and version ${STORED_DATASET_VERSION} stays readable and unmodified beside it`,
    "authorisation is not execution: the command is printed, never run by a builder, and running it needs live FRED and Supabase credentials this repository does not hold",
    "`data/usd-layer1-backtester/gatherer/front.v3.json` is not rewritten by hand: it is the evidence the seal certifies",
    "no value is invented for a session the source does not cover: an absent print stays absent, with its reason",
    `the collection is not a step toward another book: it is bound to ${targetModel.CANDIDATE.id} through ${targetModel.CHALLENGER.id}, and neither the 23-input draft nor the H1 package becomes the target by being the only books with voting rules`,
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

function buildRequestBase({ windowDoc, front, seal, status, config, authorisation, register }) {
  const sessions = sessionsOf(windowDoc);
  const period = windowDoc.window || {};
  if (period.first_session !== sessions[0] || period.last_session !== sessions[sessions.length - 1]) {
    throw new Error("the window artefact's first and last session no longer match its session list");
  }
  const held = heldSessionsOf({ front, seal });
  const gap = gapsOf({ sessions, held });
  const authority = authorityOf({ config, authorisation });
  const target = targetModelOf({ register, config, seal });
  if (authority.scope && authority.scope.requirement !== target.requirement.primary) {
    throw new Error(
      `the authorisation's scope names requirement ${authority.scope.requirement} and this component serves ${target.requirement.primary}`
    );
  }
  return {
    schema_version: "usd-l1-gatherer-collection-request-v1",
    research_only: true,
    status: authority.authorises_bulk_collection ? "AUTHORISED_NOT_STARTED" : "STAGED_NOT_AUTHORISED",
    status_note: authority.authorises_bulk_collection
      ? `the owner's recorded instruction of ${authority.authorisation_recorded_at} authorises the four flags a full-window collection needs; the collection itself has still not been run from this repository`
      : "staged, not authorised: neither the reviewed assignment configuration nor a recorded instruction grants the flags a bulk collection needs, and nothing here can move them",
    question:
      `Dataset version ${held.dataset_version} holds ${held.sessions} of ${sessions.length} requested sessions of ${front.dataset.series_key}. What does collecting the remaining ${gap.sessions} sessions require, and what will be checked when the set lands?`,
    target_model: target,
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
    sources: [WINDOW_FILE, DATASET_FILE, SEAL_PATH, STATUS_PATH, CONFIG_FILE, REGISTER_FILE, AUTHORISATION_FILE, FIXTURE_FILE],
  };
}


/** The half of the request that comes from the slice's own rules: the vintage bound, the union, the leads and the checks. */
function buildRequestPlan({ windowDoc, front, seal, config, fixture, register }) {
  const sessions = sessionsOf(windowDoc);
  const held = heldSessionsOf({ front, seal });
  const target = targetModelOf({ register, config, seal });
  const plan = slicePlanOf({ config, fixture, firstSession: sessions[0], lastSession: sessions[sessions.length - 1] });
  if (!plan.within_configured_period) {
    throw new Error("the requested window leaves the period the assignment configuration fixes");
  }
  const nominal = ((config.period && config.period.warmup) || {}).us_nominal_rates || {};
  const missing = sessions.length - held.sessions;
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
    // How the six stored sessions and the 515 missing ones become one dataset rather than two exports.
    union: {
      dataset_version: NEXT_DATASET_VERSION,
      expected_sessions: sessions.length,
      held_sessions: held.sessions,
      sessions_to_collect: missing,
      held_plus_to_collect: held.sessions + missing,
      held_session_dates: held.session_dates,
      rule:
        `version ${NEXT_DATASET_VERSION} is one dataset of ${sessions.length} sessions: the ${held.sessions} stored sessions ` +
        `and the ${missing} missing ones are derived together in one run under one vintage bound, so a ${missing}-session ` +
        "export is the increment and is refused as a complete dataset",
      re_derived_not_copied: true,
      why_re_derived:
        `copying the ${held.sessions} stored packages into version ${NEXT_DATASET_VERSION} beside ${missing} newly collected ones would put two ALFRED bounds inside one dataset, so the stored sessions are derived again with the rest while version ${STORED_DATASET_VERSION} stays readable and unmodified`,
      warmup: {
        alfred_observation_start: plan.observation_start,
        first_session: sessions[0],
        prior_observations_before_first_session: 5,
        observations_the_five_interval_transform_needs: 6,
        assignment_warmup_start: nominal.retrieval_start || null,
        assignment_warmup_business_days:
          nominal.lookback_business_days === undefined ? null : nominal.lookback_business_days,
        note:
          "the observation lead exists so the first session has the five prior observations its five-interval transform needs; the assignment's own warm-up is retained beside it and is not scored",
      },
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
      "printed, not run: the command needs live FRED and Supabase credentials, and the authorisation it cites is the owner's recorded instruction of 2026-12-05; this module never executes it",
    acceptance: acceptanceOf({ nextVersion: NEXT_DATASET_VERSION, target }),
    refusals: refusalsOf({ nextVersion: NEXT_DATASET_VERSION }),
    open_questions: openQuestionsOf(),
    what_this_does_not_establish: [
      "that the collection has happened, is scheduled or is cheap: it records what is authorised, what would be asked and what would be checked, and `collected` stays false",
      "that a 515-session export is the dataset: the increment and the whole window are different objects, and version 4 is refused unless all 521 sessions are in it",
      "that 521 packaged sessions are 521 ready mornings: one requirement of the target's own register, with `is_complete_dataset: false`",
      "that the sealed six are final: the seal binds them until a fresh storage read is sealed, and version 4 is where the next set lands",
      "that this is progress under another model: the window is bound to one candidate and one executable book, and neither older book inherits it",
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
function assessRequest(request, { windowDoc, front, seal, status, config, authorisation }) {
  const problems = [];
  const sessions = sessionsOf(windowDoc);
  const held = heldSessionsOf({ front, seal });
  const authority = authorityOf({ config, authorisation });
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
    `the request says ${request.status} while the recorded authority says ${authority.authorises_bulk_collection ? "authorised" : "not authorised"}`
  );
  expect(
    request.authority.authorises_bulk_collection === authority.authorises_bulk_collection,
    "the request's authorisation verdict is not the one the two records produce"
  );
  expect(
    JSON.stringify(request.authority.blocked_by) === JSON.stringify(authority.blocked_by),
    "the blocking flags are not the ones the configuration and the recorded authorisation leave open"
  );
  // The request is for one named model, and the authorisation is bound to the same one. Neither is inferred.
  const model = request.target_model || {};
  const modelCandidate = model.candidate || {};
  const modelChallenger = model.challenger || {};
  const modelRequirement = model.requirement || {};
  expect(Boolean(request.target_model), "the request names no target model");
  const binding = targetModel.assessBinding({
    candidate_id: modelCandidate.id === undefined ? null : modelCandidate.id,
    challenger_id: modelChallenger.id === undefined ? null : modelChallenger.id,
  });
  expect(binding.ok, `the request's model binding does not hold: ${binding.problems.join("; ")}`);
  expect(
    modelCandidate.rule_defined === false,
    "the request claims the candidate declares an executable rule, and it does not"
  );
  expect(
    modelChallenger.is_the_candidate === false,
    "the request claims the executable book is the candidate, which would be a run of a rule the research never wrote"
  );
  expect(
    modelRequirement.primary === "CH-F2",
    "the request no longer names CH-F2, the requirement the DGS2 component answers"
  );
  expect(
    Boolean(request.authority.scope) && request.authority.scope.requirement === modelRequirement.primary,
    "the authorisation's scope names a different requirement than the component serves"
  );
  // The union is the whole window, never the increment on its own.
  expect(request.union.expected_sessions === sessions.length, `the union names ${request.union.expected_sessions} sessions and the window holds ${sessions.length}`);
  expect(
    request.union.sessions_to_collect === sessions.length - held.sessions,
    `the union says ${request.union.sessions_to_collect} sessions are to be collected and the gap is ${sessions.length - held.sessions}`
  );
  expect(request.union.held_plus_to_collect === sessions.length, "the union's held plus to-collect is not the requested total");
  expect(JSON.stringify(request.union.held_session_dates) === JSON.stringify(held.session_dates), "the union's stored sessions are not the sealed sessions");
  expect(request.union.expected_sessions > request.union.sessions_to_collect, "the to-collect count is the whole window, which is the export this request refuses");
  expect(
    request.union.warmup.alfred_observation_start === request.alfred.observation_start,
    "the union's warm-up start is not the ALFRED observation start"
  );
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
    `**${request.status === "AUTHORISED_NOT_STARTED" ? "Authorised, and not started" : "Staged, and not authorised"}** · research only · \`${request.status}\` · nothing collected, no storage write`,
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
    "## Which model this data is for",
    "",
    `The window is collected for \`${cell(request.target_model.candidate.id)}\` (specification ` +
      `${cell(request.target_model.candidate.specification_version)}) through \`${cell(request.target_model.challenger.id)}\`, ` +
      `frozen ${cell(request.target_model.challenger.frozen_on)}. The candidate declares an executable rule: ` +
      `**${request.target_model.candidate.rule_defined ? "yes" : "no"}**.`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Candidate | \`${cell(request.target_model.candidate.id)}\` (${cell(request.target_model.candidate.specification_version)}), \`${cell(
      request.target_model.candidate.config_status
    )}\` |`,
    `| Executable vehicle | \`${cell(request.target_model.challenger.id)}\`, parent \`${cell(
      request.target_model.challenger.parent
    )}\`, ${cell(request.target_model.challenger.mechanisms)} mechanisms, is the candidate: **${
      request.target_model.challenger.is_the_candidate ? "yes" : "no"
    }** |`,
    `| Requirement answered | \`${cell(request.target_model.requirement.primary)}\` on ${request.target_model.requirement.chain
      .map((chain) => `\`${cell(chain)}\``)
      .join(", ")}, \`${cell(request.target_model.requirement.status)}\` |`,
    `| Also names DGS2 | ${request.target_model.requirement.named_by.map((id) => `\`${cell(id)}\``).join(", ")} |`,
    `| Compatible with the target | **${request.target_model.compatible ? "yes" : "no"}** |`,
    `| Collection required again | **${request.target_model.recollection.required ? "yes" : "no"}** |`,
    "",
    `${firstUpper(request.target_model.why_compatible)}.`,
    "",
    `${firstUpper(request.target_model.collection_is_not_implementation)}.`,
    "",
    `${firstUpper(request.target_model.not_a_dataset_reason)}.`,
    "",
    `${firstUpper(request.target_model.recollection.why)}.`,
    "",
    request.authority.scope
      ? `The authorisation's own scope names requirement \`${cell(request.authority.scope.requirement)}\` and ` +
        `\`${cell(request.authority.scope.applies_to_model.candidate.id)}\` / \`${cell(
          request.authority.scope.applies_to_model.challenger.id
        )}\`; it does not transfer to ${request.authority.scope.does_not_transfer_to
          .map((entry) => `\`${cell(entry)}\``)
          .join(", ")}. ${firstUpper(cell(request.authority.scope.resume_rule))}.`
      : "No authorisation record is present, so no scope is claimed.",
    "",
    "The rule gap itself - what the candidate's own specification still requires before a call can be issued - is",
    "published separately in `docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md`. This request does not",
    "close any part of it.",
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
    "## How the six stored sessions join the 515 missing ones",
    "",
    `Version ${request.union.dataset_version} is **one dataset of ${request.union.expected_sessions} sessions**, not a six-session export beside a ${request.union.sessions_to_collect}-session one:`,
    "",
    "| Set | Sessions | Where |",
    "| --- | --- | --- |",
    `| Already stored, derived again | ${cell(request.union.held_sessions)} | ${cell(request.union.held_session_dates[0])} → ${cell(request.union.held_session_dates[request.union.held_session_dates.length - 1])} |`,
    `| Missing, collected in the same run | ${cell(request.union.sessions_to_collect)} | ${cell(request.gap.first_missing)} → ${cell(request.gap.last_missing)} |`,
    `| Version ${request.union.dataset_version} | ${cell(request.union.expected_sessions)} | ${cell(request.window.first_session)} → ${cell(request.window.last_session)} |`,
    "",
    `${firstUpper(request.union.rule)}.`,
    `${firstUpper(request.union.why_re_derived)}.`,
    "",
    `Warm-up: the ALFRED observation range starts ${cell(request.union.warmup.alfred_observation_start)}, which gives the first session (${cell(request.union.warmup.first_session)}) ${cell(request.union.warmup.prior_observations_before_first_session)} prior observations before its own, so the five-interval transform has the ${cell(request.union.warmup.observations_the_five_interval_transform_needs)} observations it needs. The assignment's own ${cell(request.union.warmup.assignment_warmup_business_days)}-business-day warm-up from ${cell(request.union.warmup.assignment_warmup_start)} is retained beside it and is not scored.`,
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
    "## Authorisation, as the two records state it",
    "",
    "| Flag | Reviewed configuration, 2026-12-01 | Owner instruction, recorded 2026-12-05 | Effective |",
    "| --- | --- | --- | --- |"
  );
  for (const flag of Object.keys(request.authority.flags)) {
    lines.push(
      `| \`${cell(flag)}\` | ${yes(request.authority.flags_from_config[flag])} | ${yes(request.authority.flags_from_instruction[flag])} | **${yes(request.authority.flags[flag])}** |`
    );
  }
  lines.push("", `${firstUpper(request.authority.note)}.`, "");
  if (request.authority.authorisation_text) lines.push(`Recorded instruction: “${cell(request.authority.authorisation_text)}”`, "");
  if (request.authority.conditions.length) {
    lines.push("Conditions carried with the instruction:", "");
    for (const line of request.authority.conditions) lines.push(`- ${line}`);
    lines.push("");
  }
  if (request.authority.does_not_authorise.length) {
    lines.push("What the instruction does not authorise:", "");
    for (const line of request.authority.does_not_authorise) lines.push(`- ${line}`);
    lines.push("");
  }
  lines.push(
    "Authorisation to collect is not a collection. The command is printed here and never run by this builder; it still needs live credentials:",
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
  AUTHORISATION_FILE,
  REGISTER_FILE,
  FIXTURE_FILE,
  COLLECTION_FLAGS,
  STORED_DATASET_VERSION,
  NEXT_DATASET_VERSION,
  sessionsOf,
  heldSessionsOf,
  scopeOf,
  authorityOf,
  gapsOf,
  slicePlanOf,
  targetModelOf,
  buildRequest,
  assessRequest,
  renderDoc,
};

