/**
 * Phase 4 adjudication integration record: the 2026-11-04 final asset-level adjudication joined to the current
 * 25-factor USD collection request.
 *
 * This module records what the registered adjudication already decided for each of the 25 chains: the candidate
 * definition it supports, the exclusions it states, which collection item each factor shares, where each
 * requirement already stands and which blockers are genuine Data Gatherer work rather than an owner decision.
 * It approves no rule, signs no PA-1, promotes no draft, edits no byte of the request or the register and sends
 * nothing. `approved` is false on every row and every list of approved mappings is empty by construction.
 *
 * Research only. Pure definitions and a join; no network, no storage write and no model change.
 */
"use strict";

const crypto = require("node:crypto");

const INTEGRATION_SCHEMA = "usd-l1-25f-adjudication-integration-v1";
const AS_OF = "2026-12-21";
const ADJUDICATION_DATE = "2026-11-04";

const DOC = Object.freeze({
  request: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
  trace: "data/usd-layer1-inputs/usd-25f-adjudication-trace-v1.json",
  rulebookV1: "config/usd_l1_factor_rulebook_v1.json",
  adjudication: "backtester/lib/usd_layer1_backtester/adjudication_review.js",
  manifest: "data/research/usd-session/final-adjudication-manifest.json",
  register: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json",
  resolution: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/04_RESOLUTION_LOG.md",
});

/** The adjudication's own treatment vocabulary, with the reading it fixes for a book role. */
const BOOK_ROLE_NOTES = Object.freeze({
  direction:
    "a directional vote candidate: the adjudication leaves the chain as a vote but establishes neither its sign nor its weight",
  counted_elsewhere:
    "read inside another factor's mechanism; it must not carry a second vote on the same input",
  excluded:
    "excluded from the book by the adjudication; a later record may still keep the requirement open as a candidate",
  missing:
    "no admissible source exists at the cutoff: the chain is absent rather than approximated, and missing is not zero",
  no_call: "a non-voting gate that decides whether a morning produces a call at all",
});

/** Definition state by adjudication treatment. Nothing here is an approval. */
const DEFINITION_STATES = Object.freeze({
  direction: "DIRECTIONAL_CANDIDATE_SIGN_UNRESOLVED",
  counted_elsewhere: "NO_INDEPENDENT_VOTE_READ_INSIDE_ANOTHER_FACTOR",
  excluded: "EXCLUDED_FROM_THE_BOOK",
  missing: "NO_SOURCE_AT_THE_CUTOFF_CANDIDATE_ONLY",
  no_call: "GATE_CERTIFIED_AS_REQUIRED_NOT_APPROVED",
});

/** The request labels a role in the rulebook's words; the adjudication uses its own. Equivalent pairs only. */
const ROLE_EQUIVALENCE = Object.freeze({
  direction: "direction",
  counted_elsewhere: "counted_elsewhere",
  excluded: "excluded",
  event_missing: "missing",
  gate: "no_call",
});

const AUTHORITY = "integration_only_no_rule_approved_no_pa1_signed";

const WHAT_THIS_DOES_NOT_ESTABLISH = Object.freeze([
  "It approves no factor rule and no definition: every approved flag is false, approved_model_mappings is 0, no rulebook draft is promoted and PA-1 is unsigned (gap G10 is pending_not_signed).",
  "It does not turn a supported candidate into a mapping: F5 has DTWEXBGS accepted as a broad dollar index, explicitly not DXY, and F6 has the OANDA XAU/USD one-hour proxy approved as the H1 gold input under amendment H1-A03; both are recorded with approved_for_model false, and F6 stays NOT ACCEPTED while permission and vintage are open.",
  "It does not quote the stage-3 adjudication document: the manifest's output file is not in this checkout, so the record joins the manifest's document_id and sha256 per chain to the review rows that are here and says so instead of paraphrasing a file it cannot read.",
  "It sends nothing: handoff.issued is false, the four briefs stay UNSENT, the request's dispatch state is UNSENT with no channel available, and the request fingerprint is unchanged.",
  "It does not re-measure storage: the session-gap plan already reports 521 sessions requested, 521 stored, 0 missing and 0 provider calls needed; the missing-session figures here are the v8 evidence summary's per-observation counts as the request carries them.",
  "It does not decide an owner lane: source access (G6), research binding (G8), model approval (G10) and the consensus-rights question are owner decisions and appear as decision lanes, not as collection work.",
  "It does not resolve a recorded conflict: where the adjudication and a later record disagree, both passages are quoted and neither is chosen.",
  "It does not treat a role disagreement as settled: where the request labels a chain differently from the adjudication's treatment, the disagreement is listed and no label is chosen.",
]);


/**
 * Every blocker code the request carries, assigned to the lane that can close it. A collection lane is genuine
 * Data Gatherer work; a decision lane is an owner or research question and must never be sent as collection.
 */
const CODE_LANES = Object.freeze({
  WINDOW_COVERAGE_MISSING: {
    lane: "data_gatherer_collection",
    gap: "G5",
    owner: "Data Gatherer",
    work: "collect the exact missing and stale session dates the observation names",
  },
  CUTOFF_OBSERVATION_MISSING: {
    lane: "data_gatherer_collection",
    gap: "G5",
    owner: "Data Gatherer",
    work: "no admissible observation exists at the 05:00 cutoff; collect it or record the absence",
  },
  PUBLICATION_CLOCK_UNVERIFIED: {
    lane: "data_gatherer_clock_and_vintage",
    gap: "G7",
    owner: "Data Gatherer",
    work: "record the publication-clock row for the input; no new download is implied",
  },
  VINTAGE_UNVERIFIED: {
    lane: "data_gatherer_clock_and_vintage",
    gap: "G7",
    owner: "Data Gatherer",
    work: "record the vintage row for the input; no new download is implied",
  },
  FIRST_PRINT_UNVERIFIED: {
    lane: "data_gatherer_clock_and_vintage",
    gap: "G7",
    owner: "Data Gatherer",
    work: "record whether a first-print archive exists for the stored releases",
  },
  SCHEDULE_VINTAGE_UNVERIFIED: {
    lane: "data_gatherer_calendar_packaging",
    gap: "G11",
    owner: "Data Gatherer",
    work: "package the versioned schedule from the D1 archive as calendar.json; no vacuous digest match",
  },
  PERMISSION_UNVERIFIED: {
    lane: "source_access_verdict",
    gap: "G6",
    owner: "Strategy owner",
    work: "record the source-access verdict and the storage or derived-reuse terms before any write",
  },
  SOURCE_ACCESS_UNVERIFIED: {
    lane: "source_access_verdict",
    gap: "G6",
    owner: "Strategy owner",
    work: "record the source-access verdict and the storage or derived-reuse terms before any write",
  },
  INSTRUMENT_MISMATCH: {
    lane: "research_binding",
    gap: "G8",
    owner: "Research owner / Astra",
    work: "name the admissible instrument and bind it to the factor; a proxy is not a mapping",
  },
  MODEL_BINDING_MISSING: {
    lane: "research_binding",
    gap: "G8",
    owner: "Research owner / Astra",
    work: "bind the factor to a declared input or record it as having no approved mapping",
  },
  CONSENSUS_AS_OF_MISSING: {
    lane: "owner_consensus_rights",
    gap: null,
    owner: "Owner (consensus rights) / Research owner",
    work: "authorise or refuse a licensed pre-release consensus archive with an as-of timestamp",
  },
  RULE_NOT_APPROVED: {
    lane: "owner_model_approval",
    gap: "G10",
    owner: "Owner / Coordinator",
    work: "ratify the factor rule and sign PA-1; the experimental rulebook and the draft are not an approved rule",
  },
});

function findLine(text, needle, label) {
  const lines = String(text || "").split(/\r?\n/);
  const index = lines.findIndex((line) => line.includes(needle));
  if (index < 0) throw new Error(`passage not found for ${label}: ${needle}`);
  return { line: index + 1, text: lines[index].trim() };
}

function tableCells(line) {
  return String(line)
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

/** The resolution log holds one four-cell row per chained requirement; the two-cell chain table is skipped. */
function parseResolutionRows(text) {
  const rows = new Map();
  const lines = String(text || "").split(/\r?\n/);
  lines.forEach((raw, index) => {
    const cells = tableCells(raw);
    if (cells.length < 4) return;
    if (!/^CH-F\d+$/.test(cells[0])) return;
    if (rows.has(cells[0])) throw new Error(`duplicate resolution row for ${cells[0]}`);
    rows.set(cells[0], {
      line: index + 1,
      passage: raw.trim(),
      disposition: cells[1] || null,
      attribution: cells[2] || null,
      resolution: cells[3] || null,
    });
  });
  return rows;
}

function definitionState(treatment) {
  return DEFINITION_STATES[treatment] || "UNCLASSIFIED";
}

function tally(values) {
  const out = {};
  for (const value of values) out[value] = (out[value] || 0) + 1;
  return out;
}

const factorOrder = (a, b) => Number(String(a).replace(/\D/g, "")) - Number(String(b).replace(/\D/g, ""));
const uniqueSorted = (values) => [...new Set(values)].sort(factorOrder);

function buildAdjudicationIntegration({
  request,
  trace,
  reviewRows,
  manifest,
  register,
  evidenceSummary,
  sourceTexts,
  outputDocumentPresent,
}) {
  if (!request || !trace || !manifest || !register) {
    throw new Error("buildAdjudicationIntegration needs the request, the trace, the manifest and the register");
  }
  const factors = request.factors || [];
  if (factors.length !== 25) throw new Error(`the request must carry 25 factors; found ${factors.length}`);
  const adjudicationText = sourceTexts[DOC.adjudication];
  if (!adjudicationText) throw new Error("buildAdjudicationIntegration needs the adjudication review text");

  const resolutionRows = parseResolutionRows(sourceTexts[DOC.resolution]);
  const reviewByChain = new Map((reviewRows || []).map((row) => [row.factor_id, row]));
  const traceByFactor = new Map((trace.unmapped_factors || []).map((row) => [row.factor_id, row]));
  const supportedDecisionByFactor = new Map(
    (trace.approved_mappings_supported || []).map((entry) => [entry.factor_id, entry])
  );
  const registeredByChain = new Map(
    (manifest.registered_inputs || [])
      .filter((entry) => entry.role === "factor_adjudication")
      .map((entry) => [entry.factor_id, entry])
  );
  const observationById = new Map((request.observations || []).map((row) => [row.id, row]));
  const requirementById = new Map((register.requirements || []).map((row) => [row.id, row]));
  const factorByChain = new Map(factors.map((factor) => [factor.chain_id, factor]));

  const inputFactors = new Map();
  for (const row of reviewRows || []) {
    for (const input of row.inputs || []) {
      if (!inputFactors.has(input)) inputFactors.set(input, new Set());
      inputFactors.get(input).add(row.factor_id);
    }
  }

  const factorRows = factors.map((factor) => {
    const review = reviewByChain.get(factor.chain_id);
    if (!review) throw new Error(`final adjudication row is missing for ${factor.chain_id}`);
    const registered = registeredByChain.get(factor.chain_id);
    if (!registered) throw new Error(`the manifest registers no factor adjudication for ${factor.chain_id}`);
    const requirementId = (factor.requirement_ids || [])[0] || null;
    const requirement = requirementId ? requirementById.get(requirementId) : null;
    const resolution = requirementId ? resolutionRows.get(requirementId) : null;
    if (!resolution) throw new Error(`the resolution log has no row for ${requirementId}`);
    const traceRow = traceByFactor.get(factor.factor_id) || null;
    const adjudicationLine = findLine(adjudicationText, `factor_id: "${factor.chain_id}"`, factor.chain_id);

    const observations = (factor.observation_ids || []).map((id) => observationById.get(id)).filter(Boolean);
    const sharedWith = new Set();
    for (const observation of observations) {
      for (const other of observation.required_by_factors || []) {
        if (other !== factor.factor_id) sharedWith.add(other);
      }
    }
    for (const input of review.inputs || []) {
      for (const chain of inputFactors.get(input) || []) {
        const other = factorByChain.get(chain);
        if (other && other.factor_id !== factor.factor_id) sharedWith.add(other.factor_id);
      }
    }

    const lanes = new Map();
    for (const code of (factor.unresolved && factor.unresolved.codes) || []) {
      const lane = CODE_LANES[code];
      if (!lane) throw new Error(`no lane is defined for blocker code ${code} on ${factor.factor_id}`);
      if (!lanes.has(lane.lane)) {
        lanes.set(lane.lane, { lane: lane.lane, gap: lane.gap, owner: lane.owner, codes: [], work: [] });
      }
      const group = lanes.get(lane.lane);
      if (!group.codes.includes(code)) group.codes.push(code);
      if (!group.work.includes(lane.work)) group.work.push(lane.work);
    }

    const notes =
      requirement && requirement.notes && requirement.notes !== "-" ? String(requirement.notes).trim() : null;

    return {
      factor_id: factor.factor_id,
      name: factor.name,
      chain_id: factor.chain_id,
      category: factor.category || null,
      requirement_ids: factor.requirement_ids || [],
      requirement_status: factor.requirement_status || null,
      status: factor.status || null,
      request_role: factor.role || null,
      book_role: review.treatment,
      role_agrees: ROLE_EQUIVALENCE[factor.role] === review.treatment,
      definition: {
        state: definitionState(review.treatment),
        supported_candidate: review.candidate,
        approved: false,
      },
      adjudication: {
        path: DOC.adjudication,
        line: adjudicationLine.line,
        passage: adjudicationLine.text,
        document: DOC.manifest,
        document_id: registered.document_id,
        registered_version: registered.version,
        registered_sha256: registered.sha256,
        adjudication_date: ADJUDICATION_DATE,
        disposition: review.disposition,
        gap: review.gap,
        data_class: review.data_class,
        verdict: review.verdict,
        reason: review.reason,
        approved: false,
      },
      recorded_exclusions: notes ? [{ source: `${DOC.register}#${requirementId}.notes`, text: notes }] : [],
      recorded_conflicts: traceRow ? traceRow.conflicts || [] : [],
      supported_decision: supportedDecisionByFactor.get(factor.factor_id) || null,
      requirement: {
        id: requirementId,
        register_status: requirement ? requirement.status : null,
        question: requirement ? requirement.question || null : null,
        resolution_path: DOC.resolution,
        resolution_line: resolution.line,
        resolution_passage: resolution.passage,
        disposition: resolution.disposition,
        attribution: resolution.attribution,
        resolution: resolution.resolution,
      },
      mapping: {
        declared_model_input: factor.mapped_model_input || null,
        observation_ids: factor.observation_ids || [],
        state: factor.unmapped ? "UNMAPPED_NO_APPROVED_MAPPING" : "MAPPED_IN_REQUEST_NO_APPROVED_RULE",
        approved: false,
      },
      inputs_read: review.inputs || [],
      mechanisms: review.mechanisms || [],
      shared: {
        with_factors: uniqueSorted([...sharedWith]),
        observation_ids: (factor.observation_ids || []).filter(
          (id) => ((observationById.get(id) || {}).required_by_factors || []).length > 1
        ),
        model_inputs: (review.inputs || []).filter((key) => (inputFactors.get(key) || new Set()).size > 1),
      },
      collection: {
        observation_ids: factor.observation_ids || [],
        observations: observations.map((row) => ({
          observation_id: row.id,
          kind: row.kind,
          label: row.label || null,
          source: row.source || null,
          instrument: row.instrument || null,
          v8_missing_sessions: typeof row.v8_missing_sessions === "number" ? row.v8_missing_sessions : null,
        })),
        missing_data_rule: factor.missing_data_rule || null,
        evidence_v8: factor.evidence || null,
      },
      unresolved_codes: (factor.unresolved && factor.unresolved.codes) || [],
      work: [...lanes.values()],
      open_decision: traceRow
        ? {
            classification: traceRow.classification,
            remaining_ambiguity: traceRow.remaining_ambiguity,
            smallest_decision: traceRow.smallest_decision,
            owner: traceRow.owner,
            approved_mapping: traceRow.approved_mapping,
          }
        : null,
    };
  });

  const laneIndex = new Map();
  for (const row of factorRows) {
    for (const group of row.work) {
      if (!laneIndex.has(group.lane)) {
        laneIndex.set(group.lane, {
          lane: group.lane,
          gap: group.gap,
          owner: group.owner,
          codes: [],
          work: [],
          factors: [],
          requirements: [],
        });
      }
      const lane = laneIndex.get(group.lane);
      for (const code of group.codes) if (!lane.codes.includes(code)) lane.codes.push(code);
      for (const item of group.work) if (!lane.work.includes(item)) lane.work.push(item);
      lane.factors.push(row.factor_id);
      for (const id of row.requirement_ids) if (!lane.requirements.includes(id)) lane.requirements.push(id);
    }
  }
  const laneRows = [...laneIndex.values()].map((lane) => ({
    lane: lane.lane,
    kind: lane.owner === "Data Gatherer" ? "data_gatherer_work" : "decision",
    gap: lane.gap,
    owner: lane.owner,
    factors: uniqueSorted(lane.factors),
    requirements: lane.requirements,
    codes: lane.codes,
    work: lane.work,
  }));

  const observationRows = (request.observations || [])
    .filter((row) => (row.required_by_factors || []).length > 1 || row.kind === "data_feed")
    .map((row) => ({
      observation_id: row.id,
      kind: row.kind,
      label: row.label || null,
      source: row.source || null,
      instrument: row.instrument || null,
      factors: row.required_by_factors || [],
      factor_count: (row.required_by_factors || []).length,
      shared: (row.required_by_factors || []).length > 1,
      v8_missing_sessions: typeof row.v8_missing_sessions === "number" ? row.v8_missing_sessions : null,
    }));
  const modelInputRows = [...inputFactors.entries()]
    .map(([modelInput, chains]) => {
      const ids = uniqueSorted([...chains].map((chain) => (factorByChain.get(chain) || {}).factor_id).filter(Boolean));
      return { model_input: modelInput, factors: ids, factor_count: ids.length, shared: ids.length > 1, approved: false };
    })
    .sort((a, b) => b.factor_count - a.factor_count || a.model_input.localeCompare(b.model_input));

  const feedRows = (request.observations || [])
    .filter((row) => row.kind === "data_feed")
    .map((row) => ({
      observation_id: row.id,
      label: row.label || null,
      source: row.source || null,
      instrument: row.instrument || null,
      factor_ids: row.required_by_factors || [],
      v8_missing_sessions: typeof row.v8_missing_sessions === "number" ? row.v8_missing_sessions : null,
      lane: (row.v8_missing_sessions || 0) > 0 ? "data_gatherer_collection" : null,
    }));
  const missingFeed = feedRows.filter((row) => (row.v8_missing_sessions || 0) > 0);

  const registeredInputs = manifest.registered_inputs || [];
  const counts = {
    factors: factorRows.length,
    registered_adjudication_documents: registeredByChain.size,
    resolution_rows_joined: new Set(factorRows.map((row) => row.requirement.id)).size,
    book_roles: tally(factorRows.map((row) => row.book_role)),
    definition_states: tally(factorRows.map((row) => row.definition.state)),
    dispositions: tally(factorRows.map((row) => row.adjudication.disposition)),
    approved_model_mappings: 0,
    approved_definitions: 0,
    supported_candidates: factorRows.filter((row) => Boolean(row.definition.supported_candidate)).length,
    unmapped_factors: factorRows.filter((row) => row.mapping.state === "UNMAPPED_NO_APPROVED_MAPPING").length,
    requirements_recorded: factorRows.length,
    recorded_exclusion_rows: factorRows.filter((row) => row.recorded_exclusions.length > 0).length,
    recorded_conflicts: factorRows.reduce((sum, row) => sum + row.recorded_conflicts.length, 0),
    observations_in_request: (request.observations || []).length,
    shared_observations: observationRows.filter((row) => row.shared).length,
    model_inputs: modelInputRows.length,
    shared_model_inputs: modelInputRows.filter((row) => row.shared).length,
    missing_sessions_total_by_observation: missingFeed.reduce((sum, row) => sum + row.v8_missing_sessions, 0),
    open_lane_assignments: tally(factorRows.flatMap((row) => row.work.map((group) => group.lane))),
    factors_with_open_decision_trace: factorRows.filter((row) => row.open_decision).length,
  };

  const roleDisagreements = factorRows
    .filter((row) => !row.role_agrees)
    .map((row) => ({ factor_id: row.factor_id, request_role: row.request_role, adjudication_role: row.book_role }));
  const sourceHashes = {};
  for (const key of Object.keys(DOC)) {
    const text = sourceTexts[DOC[key]];
    if (typeof text === "string") sourceHashes[DOC[key]] = crypto.createHash("sha256").update(text).digest("hex");
  }
  const outputDoc = manifest.output || {};

  return {
    schema_version: INTEGRATION_SCHEMA,
    as_of: AS_OF,
    research_only: true,
    authority: AUTHORITY,
    approved_model_mappings: 0,
    request_unchanged: true,
    request: {
      path: DOC.request,
      request_id: request.request_id || null,
      version: request.version || null,
      status: request.status || null,
      request_sha256: request.request_sha256 || null,
      collected: request.collected === true,
      collection_authorised: request.collection_authorised === true,
      fingerprint_algorithm: request.fingerprint_algorithm || null,
    },
    model_approval: trace.model_approval || null,
    source_hashes: sourceHashes,
    governing_adjudication: {
      adjudication_date: ADJUDICATION_DATE,
      stage: "stage-3 final asset-level adjudication of the 25 USD factor chains",
      manifest: {
        path: DOC.manifest,
        counts: manifest.counts || null,
        registered_inputs: registeredInputs.length,
        factor_adjudications: registeredByChain.size,
        final_stages: registeredInputs.filter((entry) => entry.role !== "factor_adjudication").length,
        note: manifest.note || null,
      },
      output_document: {
        repo_path: outputDoc.repo_path || null,
        branch: outputDoc.branch || null,
        commit: outputDoc.commit || null,
        sha256: outputDoc.sha256 || null,
        bytes: outputDoc.bytes || null,
        lines: outputDoc.lines || null,
        registered_as_input: outputDoc.registered_as_input === true,
        present_in_this_checkout: outputDocumentPresent === true,
        note: outputDoc.note || null,
      },
      in_repo_rows: { path: DOC.adjudication, rows: (reviewRows || []).length },
      chain_of_record:
        "each chain is joined by the manifest's factor_adjudication document_id and sha256 to the adjudication review row in the repository (verdict, treatment, gap, data_class, candidate, reason) and to the requirement's row in the resolution log; the stage-3 output document itself is not in this checkout, so no passage of it is quoted here",
      authority: "records what the registered adjudication decided; approves no rule and signs no PA-1",
    },
    decisions_supported_not_model_approved: trace.approved_mappings_supported || [],
    decisions_supported_note:
      "both entries are requirement-level decisions recorded outside this record: F5's is the resolution-log row, and its adjudication review row still reads the DTWEXBGS vote as a labelled proxy that can never be evidence about F5's own candidate; F6's is amendment H1-A03 (contract v0.1.3, 2026-12-10) recorded in doc 28, while the v0.1.2 register row for CH-F6 still says the gold instrument remains unnamed. Both entries carry approved_for_model false: neither is a mapping, an approval or a licence to retain anything.",
    role_disagreements_between_request_and_adjudication: roleDisagreements,
    counts,
    shared_sources: {
      note:
        "an observation or model input required by more than one factor is collected once and read by each; a second factor reading the same series carries no extra information, which is why the adjudication counts some of them inside another factor instead of as a vote",
      observations: observationRows,
      model_inputs: modelInputRows,
    },
    missing_session_inventory: {
      source: "request.observations[kind=data_feed].v8_missing_sessions, carried over from the v8 evidence summary",
      observation_rows_with_missing_sessions: missingFeed,
      observations_with_nothing_missing: feedRows.filter((row) => !row.v8_missing_sessions).map((row) => row.observation_id),
      total_missing_sessions_by_observation: counts.missing_sessions_total_by_observation,
      lane: "data_gatherer_collection",
      lane_gap: "G5",
      v8_coverage: evidenceSummary ? evidenceSummary.coverage || null : null,
      note: "the counts are per observation and overlap in sessions: one session can miss several inputs, so the total is not a count of sessions",
    },
    factors: factorRows,
    handoff: {
      recipient: request.recipient ? request.recipient.owner || null : null,
      board_lanes: request.recipient ? request.recipient.board_lanes || [] : [],
      via: request.recipient ? request.recipient.via || null : null,
      dispatch: request.recipient ? request.recipient.dispatch || null : null,
      issued: false,
      request_status: request.status || null,
      lanes: laneRows,
      data_gatherer_lanes: laneRows.filter((lane) => lane.kind === "data_gatherer_work").map((lane) => lane.lane),
      decision_lanes: laneRows.filter((lane) => lane.kind === "decision").map((lane) => lane.lane),
      briefs_unsent: true,
      note:
        "the lanes separate what the Data Gatherer can collect from what only an owner can decide; this record dispatches neither and leaves every brief UNSENT",
    },
    open_gaps: (request.gaps || []).map((gap) => ({
      id: gap.id,
      owner: gap.owner || null,
      state: gap.state || null,
      title: gap.title || null,
    })),
    what_this_does_not_establish: WHAT_THIS_DOES_NOT_ESTABLISH,
  };
}

module.exports = {
  INTEGRATION_SCHEMA,
  AS_OF,
  DOC,
  AUTHORITY,
  CODE_LANES,
  BOOK_ROLE_NOTES,
  DEFINITION_STATES,
  ROLE_EQUIVALENCE,
  WHAT_THIS_DOES_NOT_ESTABLISH,
  findLine,
  parseResolutionRows,
  buildAdjudicationIntegration,
};
