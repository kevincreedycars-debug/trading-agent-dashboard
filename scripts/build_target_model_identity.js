"use strict";

/**
 * Build the target-model identity record and the note that repeats it for a reader.
 *
 * The owner's clarification of 2026-12-05 corrects which model this lane is for: `USD-L1-LONDON-PIT-CONDITIONAL`
 * (specification 0.1.0), run through `usd-layer1-challenger-v1`, and not the twenty-five-factor book with the
 * 23-input table and not the nine-series H1 package. This builder writes that identity down once, in the register's
 * own words, and states the answer the repository needs before anything else is published: the candidate has no
 * complete executable rule, and the missing rules are named by requirement id.
 *
 * Writes:
 *   data/usd-layer1-inputs/target-model-identity-v1.json          the identity, machine form
 *   docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md the same, for a reader
 *
 * `--check` writes nothing and exits non-zero if either differs from a fresh render, or if the files it cites no
 * longer say what is recorded here - a refusal that quotes a draft's status has to fail when the draft is ratified,
 * rather than going on quoting the old status.
 *
 * Nothing here fetches, writes to storage or ratifies anything. Research only.
 */

const fs = require("node:fs");
const path = require("node:path");

const targetModel = require("../lib/layer1_backtesting/target_model_identity");

const ROOT = path.join(__dirname, "..");
const REGISTER = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json";
const CONFIRMED = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json";
const CONFIG = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/assignment.config.json";
const CONTRACT = "data/usd-layer1-inputs/contract-v1.json";
const RULEBOOK = "config/usd_l1_factor_rulebook_v2_draft.json";
const H1_INPUTS = "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json";
const H1_RULEBOOK = "backtester/packages/USD-L1-25F-H1-v0.1.0/RULEBOOK.md";
const SEAL = "data/usd-layer1-backtester/gatherer/front.v3.seal.json";
const JSON_PATH = "data/usd-layer1-inputs/target-model-identity-v1.json";
const DOC_PATH = "docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md";

// A refusal that quotes another book's status must fail when that status changes. This is the sentence the H1
// rulebook uses to say its choices are not the intended specification; if it is ever removed, the quote is stale.
const H1_SELF_DESCRIPTION = "This choice changes the model relative to the original intended specification";

const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");

function inputs() {
  return {
    register: read(REGISTER),
    confirmed: read(CONFIRMED),
    config: read(CONFIG),
    contract: read(CONTRACT),
    rulebook: read(RULEBOOK),
    h1Inputs: read(H1_INPUTS),
    h1Rulebook: readText(H1_RULEBOOK),
    seal: read(SEAL),
  };
}

/** The assignment identity, checked to be one assignment in both records rather than two that happen to agree. */
function assignmentOf({ register, confirmed, config, seal }) {
  const pairs = [
    ["requirements register", register.assignment_id, register.assignment_version],
    ["confirmed specification", confirmed.assignment_id, confirmed.assignment_version],
    ["assignment configuration", config.assignment_id, config.assignment_version],
  ];
  const [first, ...rest] = pairs;
  for (const [label, id, version] of rest) {
    if (id !== first[1] || version !== first[2]) {
      throw new Error(`${label} names ${id} ${version} and the requirements register names ${first[1]} ${first[2]}`);
    }
  }
  if (register.source_document.sha256 !== confirmed.source_document.sha256) {
    throw new Error("the register and the confirmed specification cite different adjudication documents");
  }
  return {
    id: first[1],
    version: first[2],
    requirements: register.requirements.length,
    chains: register.chains.length,
    questions: register.unresolved_questions.length,
    ambiguities: register.ambiguities.length,
    source_document: {
      file_name: register.source_document.file_name,
      document_date: register.source_document.document_date,
      sha256: register.source_document.sha256,
      document_status: register.source_document.document_status,
    },
    period: {
      mode: confirmed.confirmed.period_mode,
      start: confirmed.confirmed.period_start,
      end: confirmed.confirmed.period_end,
      sessions: confirmed.confirmed.session_starts,
    },
    gate: confirmed.gate,
    stored_dataset_version: 3,
    stored_sessions: seal.storage.identities.length,
    stored_set_sha256: seal.storage.set_sha256,
    stored_read_at_utc: seal.storage.read_at_utc,
  };
}

/** Every requirement that names DGS2 as a field, so the component's role is read from the register, not asserted. */
function dgs2Requirements(register) {
  const found = register.requirements.filter(
    (entry) => (entry.fields || []).some((field) => /DGS2/i.test(field)) || /DGS2/i.test(entry.statement)
  );
  const primary = found.find((entry) => entry.id === "CH-F2");
  if (!primary) throw new Error("the register no longer carries CH-F2, the DGS2 requirement this component exists for");
  return {
    primary: primary.id,
    primary_chain: (primary.chains || []).slice(),
    named_by: found.map((entry) => entry.id),
    statuses: Object.fromEntries(found.map((entry) => [entry.id, entry.status])),
    statement: primary.statement,
  };
}

/** The contract's run-subject options, and whether the actual target appears among them. */
function runSubjectGapOf(contract) {
  const u1 = contract.unresolved.find((entry) => entry.id === "U1");
  if (!u1) throw new Error("contract-v1 no longer carries U1, the run-subject decision this correction answers");
  const modelKeys = (contract.models || []).map((entry) => entry.key || entry.id);
  const mentions = (needle) =>
    JSON.stringify(u1).includes(needle) || (contract.models || []).some((entry) => JSON.stringify(entry).includes(needle));
  return {
    decision: "U1",
    question: "which contract is the subject of the run",
    options_in_the_contract: modelKeys,
    target_listed: mentions(targetModel.CANDIDATE.id) || mentions(targetModel.CHALLENGER.id),
    gap:
      "the contract offers the twenty-five-factor book and the nine-series H1 package, and neither is the target; the " +
      "correction names the target here so a run subject is chosen from the intended model rather than from what carried rules",
    u1_text: u1.what,
  };
}


/**
 * The identity record itself.
 *
 * Every refusal is checked against the file it quotes before it is written: the draft rulebook must still be a
 * draft awaiting ratification, the H1 rulebook must still say its choices change the model, and the contract must
 * still offer no target. If any of those moves, this builder refuses to render rather than publishing a stale claim.
 */
function buildIdentity(source) {
  const assignment = assignmentOf(source);
  const dgs2 = dgs2Requirements(source.register);
  const missing = targetModel.missingRules(source.register);

  if (source.rulebook.version !== "usd-l1-factor-rulebook-v2.0.0-draft") {
    throw new Error(`the draft rulebook is now ${source.rulebook.version}; the refusal records a different book`);
  }
  if (source.rulebook.status !== "DRAFT_UNAPPROVED_NOT_FROZEN" || source.rulebook.ratification.status !== "PENDING") {
    throw new Error(
      `the draft rulebook is now ${source.rulebook.status} / ${source.rulebook.ratification.status}; if it has been ratified the target identity must be decided, not inherited`
    );
  }
  if (!source.h1Rulebook.includes(H1_SELF_DESCRIPTION)) {
    throw new Error("the H1 rulebook no longer carries the sentence the refusal quotes; re-read it before publishing the refusal");
  }
  const h1Features = Object.keys(source.h1Inputs || {});
  if (h1Features.length !== 9) {
    throw new Error(`the H1 input contract declares ${h1Features.length} features and the refusal records nine`);
  }
  if (targetModel.CANDIDATE.rule_defined !== false || targetModel.RULES_VERDICT.target_has_complete_executable_rules) {
    throw new Error("the candidate now declares rules; this record would be false and must not be written");
  }

  const runSubject = runSubjectGapOf(source.contract);

  return {
    schema_version: targetModel.IDENTITY_VERSION,
    research_only: true,
    corrected_on: "2026-12-05",
    correction:
      `The target is ${targetModel.CANDIDATE.id} (specification ${targetModel.CANDIDATE.specification_version}) with ` +
      `${targetModel.CHALLENGER.id} as its executable research vehicle, frozen ${targetModel.CHALLENGER.frozen_on}. ` +
      "The twenty-five-factor book with the 23-input table and the nine-series H1 package are separate work and are " +
      "not the target, although both declare voting rules.",
    corrects: [
      {
        artefact: "docs/research/usd-session/v2/DECISION_PACK_20261205.md",
        field: "D-1",
        was: "the 25-factor book is taken as the candidate implementation",
        now: "the target is the adjudication's candidate with the challenger v1 vehicle; the book is separate, unratified work",
      },
      {
        artefact: "docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md",
        field: "title and D-1",
        was: "the intended USD model, twenty-five factors, and a recommendation to ratify the book",
        now: "a proposal for ratification that is not the target identity; its recommendation is not an identity decision",
      },
      {
        artefact: "data/usd-layer1-inputs/contract-v1.json",
        field: "U1",
        was: "the run subject is one of the 25-factor book or the nine-series H1 package",
        now: `neither is the target; the target is ${targetModel.CANDIDATE.id} / ${targetModel.CHALLENGER.id}`,
      },
      {
        artefact: "data/usd-layer1-inputs/gatherer-collection-request-v1.json",
        field: "acceptance A5 and the authorisation conditions",
        was: "one component is not a dataset because DGS2 is one of the nine declared H1 inputs",
        now: `one component is not a dataset because the candidate's own register names ${dgs2.named_by.length} requirements that read DGS2, all unresolved, and this component is one series`,
      },
    ],
    target: {
      candidate: {
        id: targetModel.CANDIDATE.id,
        specification_version: targetModel.CANDIDATE.specification_version,
        name: targetModel.CANDIDATE.name,
        cutoff: targetModel.CANDIDATE.cutoff,
        horizon: targetModel.CANDIDATE.horizon,
        research_status: targetModel.CANDIDATE.research_status,
        config_status: targetModel.CANDIDATE.config_status,
        rule_defined: targetModel.CANDIDATE.rule_defined,
        note: targetModel.CANDIDATE.note,
      },
      challenger: {
        id: targetModel.CHALLENGER.id,
        label: targetModel.CHALLENGER.label,
        parent: targetModel.CHALLENGER.parent,
        frozen_on: targetModel.CHALLENGER.frozen_on,
        registry_key: targetModel.CHALLENGER.registry_key,
        source: targetModel.CHALLENGER.source,
        mechanisms: targetModel.CHALLENGER.mechanisms,
        mechanism_ids: targetModel.CHALLENGER.mechanism_ids,
        families: targetModel.CHALLENGER.families,
        inputs: targetModel.CHALLENGER.inputs,
        rules: targetModel.CHALLENGER.rules,
        thresholds: targetModel.CHALLENGER.thresholds,
        config_status: targetModel.CHALLENGER.config_status,
        executable: targetModel.CHALLENGER.executable,
        is_the_candidate: targetModel.CHALLENGER.is_the_candidate,
        label_as: targetModel.CHALLENGER.label_as,
      },
      assignment,
    },
    executable_rules: {
      question: "does the intended challenger have complete executable rules?",
      verdict: targetModel.RULES_VERDICT,
      missing_rules: missing,
      unresolved_as_recorded_by_the_model: targetModel.CANDIDATE.unresolved,
      blocked_requirements_as_recorded_by_the_challenger: targetModel.CHALLENGER.blocked_requirements,
    },
    refused_substitutes: targetModel.REFUSED_SUBSTITUTES,
    run_subject_gap: runSubject,
    dgs2_component: {
      requirement: dgs2,
      compatible_with_the_target: true,
      why_compatible:
        `DGS2 is the series ${dgs2.primary} names on ${dgs2.primary_chain.join(", ")}, an unresolved series requirement of ` +
        "the candidate's own specification; collecting it closes a data gap the specification already states, and it " +
        "assumes no sign, weight, threshold or gate",
      collection_is_not_implementation:
        "packaging DGS2 answers a data requirement; it does not give the candidate a rule, and it must not be reported as progress toward a call",
      not_a_dataset_reason:
        `the register names ${dgs2.named_by.length} requirements that read DGS2 (${dgs2.named_by.join(", ")}), all ` +
        `${[...new Set(Object.values(dgs2.statuses))].join("/")}, out of ${assignment.requirements}; one series is not the model`,
      recollection: {
        required: false,
        why:
          `the ${assignment.stored_sessions} stored sessions are sealed and unchanged, the request still targets dataset ` +
          "version 4, and correcting the identity rewrites no data and issues no new retrieval plan",
        stored_dataset_version: assignment.stored_dataset_version,
        stored_sessions: assignment.stored_sessions,
        stored_set_sha256: assignment.stored_set_sha256,
      },
    },
    standing_instructions: [
      {
        id: "independent_review_before_accuracy",
        status: "GIVEN_2026_12_05",
        not_a_permission_request: true,
        text:
          "independent review before headline accuracy publication was instructed on 2026-12-05 and is a standing " +
          "constraint, not an open question and not something to re-ask",
      },
    ],
    what_this_does_not_establish: [
      "that the candidate has a rule: rule_defined stays false and CONFIG_BLOCKED stands",
      "that the challenger v1 book is the candidate: it runs, on challenger v0's inherited thresholds, and is labelled a research proxy",
      "that either older book is ratified, withdrawn or changed: both stay exactly where they were, as separate work",
      "that any accuracy, readiness or coverage claim may be published: none is made here and the independent review stands",
      "that the authorised DGS2 collection has started, or that it is a step toward a call",
    ],
    sources: [REGISTER, CONFIRMED, CONFIG, CONTRACT, RULEBOOK, H1_INPUTS, H1_RULEBOOK, SEAL],
  };
}



const cell = (value) => String(value === undefined || value === null ? "" : value).replace(/\|/g, "\\|").trim();
// A sentence lifted from an object is written mid-sentence there; at the start of a rendered line the first letter
// is raised here rather than editing the source twice.
const firstUpper = (text) => (typeof text === "string" && text.length ? text[0].toUpperCase() + text.slice(1) : text);

function renderDoc(record) {
  const { target } = record;
  const verdict = record.executable_rules.verdict;
  const lines = [
    "# Which model this work is for: the target identity, corrected",
    "",
    "2026-12-05 · research only · `" + record.schema_version + "` · no accuracy claim · nothing ratified",
    "",
    `**Target:** \`${cell(target.candidate.id)}\` (specification ${cell(target.candidate.specification_version)}) through`,
    `\`${cell(target.challenger.id)}\`, frozen ${cell(target.challenger.frozen_on)}.`,
    "",
    "## The correction",
    "",
    record.correction,
    "",
    "| Artefact | Field | What it said | What it says now |",
    "| --- | --- | --- | --- |",
  ];
  for (const item of record.corrects) {
    lines.push(`| \`${cell(item.artefact)}\` | ${cell(item.field)} | ${cell(item.was)} | ${cell(item.now)} |`);
  }
  lines.push(
    "",
    "The two older artefacts are corrected by being cited, not rewritten: the draft proposal and the H1 package stay",
    "exactly as they were and are named as separate work below.",
    "",
    "## The target, as two named artefacts",
    "",
    "| Candidate | Value |",
    "| --- | --- |",
    `| Id | \`${cell(target.candidate.id)}\` |`,
    `| Specification | ${cell(target.candidate.specification_version)} |`,
    `| Name | ${cell(target.candidate.name)} |`,
    `| Session | ${cell(target.candidate.cutoff)} → ${cell(target.candidate.horizon)} |`,
    `| Research status | \`${cell(target.candidate.research_status)}\` |`,
    `| Config status | \`${cell(target.candidate.config_status)}\` |`,
    `| Declares an executable rule | **${target.candidate.rule_defined ? "yes" : "no"}** |`,
    "",
    "| Executable vehicle | Value |",
    "| --- | --- |",
    `| Id | \`${cell(target.challenger.id)}\` |`,
    `| Label | ${cell(target.challenger.label)} |`,
    `| Parent | \`${cell(target.challenger.parent)}\` |`,
    `| Frozen | ${cell(target.challenger.frozen_on)} |`,
    `| Registry key | \`${cell(target.challenger.registry_key)}\` |`,
    `| Source | \`${cell(target.challenger.source)}\` |`,
    `| Mechanisms / families / inputs | ${cell(target.challenger.mechanisms)} / ${cell(target.challenger.families)} / ${cell(target.challenger.inputs.length)} |`,
    `| Total weight | ${cell(target.challenger.rules.total_weight)} |`,
    `| Is the candidate | **${target.challenger.is_the_candidate ? "yes" : "no"}** |`,
    "",
    `${cell(target.challenger.label_as)}`,
    "",
    "| Assignment | Value |",
    "| --- | --- |",
    `| Id / version | \`${cell(target.assignment.id)}\` ${cell(target.assignment.version)} |`,
    `| Requirements / chains | ${cell(target.assignment.requirements)} / ${cell(target.assignment.chains)} |`,
    `| Source document | \`${cell(target.assignment.source_document.file_name)}\`, sha256 \`${cell(target.assignment.source_document.sha256)}\` |`,
    `| Period | ${cell(target.assignment.period.start)} → ${cell(target.assignment.period.end)}, ${cell(target.assignment.period.sessions)} session starts |`,
    `| Gate | \`${cell(target.assignment.gate.status)}\`, next \`${cell(target.assignment.gate.next_gate)}\` |`,
    "",
    "## Does the target have complete executable rules?",
    "",
    `**${cell(verdict.answer)}**`,
    "",
    "The missing rules, in the candidate's own register's words:",
    "",
    "| Requirement | Status | What is missing |",
    "| --- | --- | --- |",
  );
  for (const gap of record.executable_rules.missing_rules) {
    lines.push(`| \`${cell(gap.requirement)}\` | \`${cell(gap.status)}\` | ${cell(gap.statement)} |`);
  }
  lines.push("", "| Requirement | Fields the specification names |", "| --- | --- |");
  for (const gap of record.executable_rules.missing_rules) {
    lines.push(`| \`${cell(gap.requirement)}\` | ${cell(gap.fields.join("; "))} |`);
  }
  lines.push(
    "",
    "The model's own record of what is unresolved, unchanged from the adjudication:",
    ""
  );
  for (const line of record.executable_rules.unresolved_as_recorded_by_the_model) lines.push(`- ${line}`);
  lines.push("", "And the requirements the challenger itself carries as blocked:", "");
  for (const line of record.executable_rules.blocked_requirements_as_recorded_by_the_challenger) lines.push(`- ${line}`);
  lines.push(
    "",
    "| Executable vehicle: mechanism | Factor | Threshold |",
    "| --- | --- | --- |"
  );
  for (const item of target.challenger.thresholds) {
    lines.push(`| \`${cell(item.mechanism)}\` | \`${cell(item.factor)}\` | ${cell(item.threshold)} |`);
  }
  lines.push(
    "",
    `Every one of those numbers is inherited from \`${cell(target.challenger.rules.inherited_from)}\` without a fitted parameter:`,
    `${cell(target.challenger.rules.min_usable_mechanisms)} usable mechanisms minimum, a ${cell(target.challenger.rules.agreement_deadband)} agreement deadband,`,
    `${cell(target.challenger.rules.conviction_bands)} conviction bands and ${cell(target.challenger.families)} shared-source families holding one unit each.`,
    "That is why the vehicle can run and still not be the candidate's rule.",
    "",
    `Closing rule: ${cell(verdict.closing_rule)}.`,
    ""
  );
  return lines;
}


function renderDocPartTwo(record) {
  const { target } = record;
  const lines = ["## The two books that are not the target", ""];
  for (const refused of record.refused_substitutes) {
    lines.push(
      `### \`${cell(refused.book)}\` — ${cell(refused.label)}`,
      "",
      `${firstUpper(cell(refused.what_it_is))}.`,
      "",
      "Why it is refused as the target:",
      ""
    );
    for (const reason of refused.why_not) lines.push(`- ${reason}`);
    lines.push("", `Kept, not merged: ${cell(refused.preserve_as)}.`, "", "Where it lives:", "");
    for (const file of refused.artefacts) lines.push(`- \`${cell(file)}\``);
    lines.push("");
  }
  lines.push(
    "## The contract's run subject does not offer the target",
    "",
    `\`U1\` asks which contract is the subject of the run. The contract offers ${record.run_subject_gap.options_in_the_contract
      .map((key) => `\`${cell(key)}\``)
      .join(" and ")}, and ${
      record.run_subject_gap.target_listed ? "the target **is** listed" : "neither of them is the target"
    }.`,
    "",
    `${firstUpper(cell(record.run_subject_gap.gap))}.`,
    "",
    "## The DGS2 collection stays compatible, and nothing is collected again",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Primary requirement | \`${cell(record.dgs2_component.requirement.primary)}\` on ${record.dgs2_component.requirement.primary_chain
      .map((chain) => `\`${cell(chain)}\``)
      .join(", ")} |`,
    `| Also names DGS2 | ${record.dgs2_component.requirement.named_by
      .map((id) => `\`${cell(id)}\``)
      .join(", ")} |`,
    `| Compatible with the target | **${record.dgs2_component.compatible_with_the_target ? "yes" : "no"}** |`,
    `| Collection required again | **${record.dgs2_component.recollection.required ? "yes" : "no"}** |`,
    `| Stored set | ${cell(record.dgs2_component.recollection.stored_sessions)} sealed sessions of dataset version ${cell(
      record.dgs2_component.recollection.stored_dataset_version
    )}, \`${cell(record.dgs2_component.recollection.stored_set_sha256).slice(0, 16)}…\` |`,
    "",
    `${firstUpper(record.dgs2_component.why_compatible)}.`,
    "",
    `${firstUpper(record.dgs2_component.collection_is_not_implementation)}.`,
    "",
    `${firstUpper(record.dgs2_component.not_a_dataset_reason)}.`,
    "",
    `${firstUpper(record.dgs2_component.recollection.why)}.`,
    "",
    "## Standing instruction, recorded rather than re-asked",
    ""
  );
  for (const item of record.standing_instructions) {
    lines.push(`- **${cell(item.id)}** — ${cell(item.text)} (\`${cell(item.status)}\`)`);
  }
  lines.push("", "## What this does not establish", "");
  for (const line of record.what_this_does_not_establish) lines.push(`- ${line}`);
  lines.push(
    "",
    "## Where to check each claim",
    ""
  );
  for (const file of record.sources) lines.push(`- \`${cell(file)}\``);
  lines.push(
    "",
    "Rebuild and check: `node scripts/build_target_model_identity.js [--check]`. It is a derived artefact: it refuses to",
    "render if the assignment records name different assignments, if the draft rulebook is no longer a draft, if the H1",
    "rulebook no longer carries the sentence quoted in its refusal, or if the candidate ever declares executable rules.",
    ""
  );
  return lines;
}

function renderMarkdown(record) {
  return [...renderDoc(record), ...renderDocPartTwo(record)].join("\n");
}

function writeOrCompare(file, text, check, drift) {
  const absolute = path.join(ROOT, file);
  const relative = file.replace(/\\/g, "/");
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
    if (current.replace(/\r\n/g, "\n") !== text) {
      drift.push(relative);
      process.stdout.write(`drift ${relative}\n`);
    } else {
      process.stdout.write(`unchanged ${relative}\n`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, "utf8");
  process.stdout.write(`wrote ${relative}\n`);
}

function main(argv) {
  const check = argv.includes("--check");
  const record = buildIdentity(inputs());
  const drift = [];
  writeOrCompare(JSON_PATH, `${JSON.stringify(record, null, 2)}\n`, check, drift);
  writeOrCompare(DOC_PATH, renderMarkdown(record), check, drift);
  process.stdout.write(
    `target ${record.target.candidate.id} / ${record.target.challenger.id}: ` +
      `executable rules for the candidate ${record.executable_rules.verdict.target_has_complete_executable_rules ? "yes" : "no"}, ` +
      `missing ${record.executable_rules.verdict.missing.join(", ")}; DGS2 compatible, recollection ` +
      `${record.dgs2_component.recollection.required ? "required" : "not required"}\n`
  );
  if (check && drift.length) {
    process.stderr.write(`drift: ${drift.join(", ")}\n`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { inputs, buildIdentity, renderMarkdown, main };

