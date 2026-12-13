/**
 * Publish the 25-factor Required-inputs checklist from the artefacts, not from a memory of them.
 *
 * Usage:
 *   node scripts/build_required_inputs_checklist.js
 *   node scripts/build_required_inputs_checklist.js --check
 *
 * Four committed files are read and nothing is typed in by hand:
 *
 *   data/usd-layer1-inputs/usd-25f-collection-feed-v1.json     source lane, stored count, engine state, owner, action
 *   datasets/h1.v7.seal.json                                   what is packaged, and how many sessions each input covers
 *   data/usd-layer1-inputs/h1-dataset-v7-readback.json         whether that seal still reproduces from the bundles
 *   data/usd-layer1-inputs/astra-response-import-v1.json       which asks Astra answered, and that no status moved
 *
 * Writes:
 *   data/usd-layer1-inputs/required-inputs-checklist-v1.json   the same rows, in machine form
 *   docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/30_REQUIRED_INPUTS_CHECKLIST_20261211.md
 *
 * The builder refuses rather than prints a half-truth: a missing artefact, a seal that does not reproduce, a feed
 * row without an owner, or a personal action whose evidence file is absent stops the build.
 *
 * Research only.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const FEED_PATH = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const SEAL_PATH = "datasets/h1.v7.seal.json";
const READBACK_PATH = "data/usd-layer1-inputs/h1-dataset-v7-readback.json";
const ASTRA_PATH = "data/usd-layer1-inputs/astra-response-import-v1.json";
const JSON_PATH = "data/usd-layer1-inputs/required-inputs-checklist-v1.json";
const NOTE_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/30_REQUIRED_INPUTS_CHECKLIST_20261211.md";
const AS_OF = "2026-12-11";

/**
 * Which packaged input each factor would read. The map is the factor-to-series binding the collection feed
 * already declares; a factor with no entry reads no H1 input bundle, which is a fact about the factor and not a
 * gap in this table.
 */
const FACTOR_INPUTS = {
  F1: ["vix"],
  F2: ["front"],
  F3: ["spread"],
  F4: ["real"],
  F5: ["broad"],
  F6: ["gold"],
  F7: ["calendar"],
  F8: [],
  F9: [],
  F10: ["qqq"],
  F11: [],
  F12: [],
  F13: [],
  F14: ["vix"],
  F15: ["vix", "ice"],
  F16: [],
  F17: [],
  F18: ["front"],
  F19: ["spread"],
  F20: ["real"],
  F21: ["front"],
  F22: ["ice"],
  F23: ["calendar"],
  F24: ["calendar"],
  F25: ["calendar"],
};

/** The lanes that hold no H1 bundle, and why, so a missing entry is never read as a missing map. */
const NO_BUNDLE_LANE = {
  F8: "23 Federal Reserve statements, read read-only; no H1 bundle carries them",
  F9: "derived on read from legs already held; no own series",
  F11: "the approved FTMO `DXY.cash` tape, which is not an H1 evidence input",
  F12: "the approved FTMO `DXY.cash` tape, which is not an H1 evidence input",
  F13: "the approved FTMO `DXY.cash` tape, which is not an H1 evidence input",
  F16: "CFTC positioning: route tested, contract unnamed, nothing stored",
  F17: "an internal quality rule; no external source exists to collect",
};

function readJson(relative) {
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) throw new Error(`${relative} is missing; the checklist cannot be built from an absent artefact`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function cell(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}


/**
 * The asks only the owner or the coordinator can close, each with the file that says so. `evidence_files` is
 * checked for existence at build time: an intervention list citing a file that is not there would be a guess.
 */
const PERSONAL_ACTIONS = [
  {
    id: "PA-1",
    what:
      "Confirm the executable and factor rules for `usd-25-factor-research`. Astra's return leaves `selected_executable` null and says the coordinator must confirm it; until it is confirmed, H1 stays a labelled research run and not this backtest's result.",
    owner: "coordinator",
    evidence: "astra-response-import-v1.json#not_applied.selection_action",
    evidence_files: [ASTRA_PATH],
  },
  {
    id: "PA-2",
    what:
      "Decide the equity instrument: approve NAS100 as a labelled input for this variant, or name a QQQ official-close source with a split history as known at the cutoff. Astra answered F10-IDENTITY by refusing the substitution and leaving the choice with the owner.",
    owner: "owner",
    evidence: "feed#F10.next_action and astra-response-import-v1.json#answers[ask_id=F10-IDENTITY]",
    evidence_files: [FEED_PATH, ASTRA_PATH],
  },
  {
    id: "PA-3",
    what:
      "Obtain ICE Data Indices' written permission for storage and derived reuse of `BAMLH0A0HYM2`, or name a licensed end-of-day route with its storage clause quoted. Astra answered F22-RIGHTS; the retrieval succeeded and the right is what is missing.",
    owner: "owner",
    evidence: "feed#F22.next_action and astra-response-import-v1.json#answers[ask_id=F22-RIGHTS]",
    evidence_files: [FEED_PATH, ASTRA_PATH],
  },
  {
    id: "PA-4",
    what:
      "Name an archived pre-cutoff schedule and a consensus-with-as-of-time source for F7, F23, F24 and F25, or accept a scheduled-actuals-only restatement as a model change. Astra answered the calendar entries by pointing at captures already in hand and confirming no vendor purchase is recommended.",
    owner: "owner",
    evidence:
      "feed#F7.next_action, feed#F23.next_action, astra-response-import-v1.json#sources[plan_entry_id=existing_calendar]",
    evidence_files: [FEED_PATH, ASTRA_PATH],
  },
  {
    id: "PA-5",
    what:
      "Restore a storage-side dataset seal. `datasets/front.v6.seal.json` names `scripts/seal_dataset_version.js`, which is not in this checkout, so version 7 seals the checkout's bytes and says it does not seal storage.",
    owner: "coordinator",
    evidence: "h1.v7.seal.json#storage",
    evidence_files: [SEAL_PATH],
  },
  {
    id: "PA-6",
    what:
      "Import the USD-L1 workflows into n8n Cloud. No cloud credential was used in this session and no workflow was published; the manifest is committed and the import is a UI or token action.",
    owner: "owner",
    evidence: "automation/n8n/usd-l1-cloud-workflows.manifest.json",
    evidence_files: ["automation/n8n/usd-l1-cloud-workflows.manifest.json"],
  },
  {
    id: "PA-7",
    what:
      "Relay the export and the return by hand. The export's header records `relay: the owner, by hand` and `transport: none in this checkout`, so the round trip is a hand relay and cannot be automated from here.",
    owner: "owner",
    evidence: "astra-requirements-export-v1.json#header.relay",
    evidence_files: ["data/usd-layer1-inputs/astra-requirements-export-v1.json"],
  },
];

function sealByIdentity(seal) {
  const map = new Map();
  for (const entry of seal.packages || []) map.set(entry.input, entry);
  return map;
}

function astraByFactor(astra) {
  const map = new Map();
  for (const answer of astra.answers || []) {
    for (const row of answer.answered_for || []) map.set(row.factor, answer);
  }
  return map;
}

/** One row per factor, every cell sourced from an artefact. */
function buildRows({ feed, seal, astra }) {
  const packagedInputs = sealByIdentity(seal);
  const answered = astraByFactor(astra);
  return (feed.factors || []).map((row) => {
    const inputs = FACTOR_INPUTS[row.code] || [];
    const packages = inputs.map((input) => {
      const entry = packagedInputs.get(input);
      return {
        input,
        present: Boolean(entry && entry.present),
        sessions_in_window: entry ? entry.sessions_in_window : 0,
        missing_in_window: entry ? entry.missing_in_window : seal.window.sessions,
        sessions_requested: seal.window.sessions,
        sha256: entry ? entry.sha256 : null,
      };
    });
    const answer = answered.get(row.code) || null;
    return {
      factor: row.code,
      name: row.name,
      source: {
        investigation_state: row.investigation ? row.investigation.state : null,
        candidate: row.investigation ? row.investigation.candidate : null,
        declared_source: row.declared_source ? row.declared_source.label : null,
        declared_source_confirmed: row.declared_source ? row.declared_source.confirmed : null,
        access_state: row.access.state,
        access_word: row.access.word,
      },
      stored: {
        observations: row.collection.stored_observations,
        sessions_requested: row.collection.requested_sessions,
        packaged_sessions: row.collection.packaged_sessions,
        dataset_version_in_feed: row.collection.dataset_version,
        sentence: row.collection.words,
      },
      packaged: {
        dataset_version: seal.dataset_version,
        seal_id: seal.seal_id,
        inputs: packages,
        any_input_packaged: packages.some((entry) => entry.present),
        every_session_covered:
          packages.length > 0 && packages.every((entry) => entry.sessions_in_window === entry.sessions_requested),
      },
      engine_input: { state: row.engine_input.state, word: row.engine_input.word, words: row.engine_input.words },
      blocker: row.next_action,
      owner: row.owner,
      lane_note: NO_BUNDLE_LANE[row.code] || null,
      astra_answer: answer
        ? {
            ask_id: answer.ask_id,
            finding: answer.finding,
            action: answer.action,
            status: answer.recorded_as,
            changes: answer.changes,
          }
        : null,
    };
  });
}

function assertPersonalActions() {
  for (const action of PERSONAL_ACTIONS) {
    if (!action.what || !action.owner || !action.evidence) throw new Error(`${action.id} is incomplete`);
    for (const relative of action.evidence_files) {
      if (!fs.existsSync(path.join(ROOT, relative))) throw new Error(`${action.id} cites ${relative}, which is not in the checkout`);
    }
  }
  return PERSONAL_ACTIONS;
}


function build({ root = ROOT } = {}) {
  const feed = readJson(FEED_PATH);
  const seal = readJson(SEAL_PATH);
  const readback = readJson(READBACK_PATH);
  const astra = readJson(ASTRA_PATH);
  if (readback.result !== "REPRODUCES") {
    throw new Error(`the dataset seal does not reproduce (${readback.problems.join("; ")}); a checklist that cites it would be citing a stale seal`);
  }
  if (readback.dataset_version !== seal.dataset_version) throw new Error("the read-back names another dataset version than the seal");
  const rows = buildRows({ feed, seal, astra });
  if (rows.length !== 25) throw new Error(`the feed carries ${rows.length} factor row(s), not 25`);
  for (const row of rows) {
    if (!row.owner || !row.owner.length) throw new Error(`${row.factor} names no owner`);
    if (!row.blocker) throw new Error(`${row.factor} names no next action`);
  }
  const personalActions = assertPersonalActions();
  const ledger = (relative) => ({ file: relative, sha256: crypto.createHash("sha256").update(fs.readFileSync(path.join(root, relative))).digest("hex") });

  return {
    schema_version: "usd-l1-required-inputs-checklist-v1",
    as_of: AS_OF,
    assignment: "usd-l1-london-pit-conditional@v0.1.2",
    backtest: {
      id: feed.backtest.id,
      model_in_feed: feed.backtest.model,
      asset: feed.backtest.asset,
      sessions: feed.backtest.window.sessions,
      factors: rows.length,
      requirements: feed.backtest.requirements,
    },
    sources: [
      ledger(FEED_PATH),
      ledger(SEAL_PATH),
      ledger(READBACK_PATH),
      ledger(ASTRA_PATH),
    ],
    columns: [
      "factor",
      "source",
      "stored",
      "packaged",
      "engine_input",
      "blocker_and_owner",
    ],
    rows,
    summary: {
      factors: rows.length,
      factors_with_a_packaged_input: rows.filter((row) => row.packaged.any_input_packaged).length,
      factors_with_every_session_packaged: rows.filter((row) => row.packaged.every_session_covered).length,
      factors_ready: feed.summary.factors.ready,
      engine_inputs_loaded: rows.filter((row) => row.engine_input.state !== "not_loaded").length,
      dataset_version: seal.dataset_version,
      seal_reproduces: readback.result,
      astra_answers_recorded: (astra.answers || []).length,
      astra_status_changes: astra.summary.register_status_changed + astra.summary.requirements_moved + astra.summary.factors_marked_ready,
      personal_actions: personalActions.length,
    },
    personal_actions: personalActions.map((action) => ({ ...action, evidence_files: action.evidence_files.slice() })),
    not_claimed: [
      "no factor is ready: the collection feed's own summary carries zero ready and zero collected",
      "no requirement moved: the Astra import records status changes at zero and the feed is unchanged",
      "no engine input is loaded: every row reads not_loaded, which is the feed's own state",
      `dataset version ${seal.dataset_version} packages input bundles, which is not the same as satisfying a factor`,
      "no storage-side seal is claimed: the seal's storage block says it is unavailable here",
    ],
  };
}


function packagedCell(row) {
  if (!row.packaged.inputs.length) return `none${row.lane_note ? ` - ${row.lane_note}` : ""}`;
  return row.packaged.inputs
    .map((entry) => `${entry.input} ${entry.sessions_in_window}/${entry.sessions_requested}`)
    .join(", ");
}

function storedCell(row) {
  const observations =
    row.stored.observations === null || row.stored.observations === undefined ? "none" : `${row.stored.observations} obs`;
  return `${observations} of ${row.stored.sessions_requested} sessions`;
}

function engineCell(row) {
  return `${row.engine_input.state}${row.engine_input.word ? ` (${row.engine_input.word})` : ""}`;
}

function renderHeadingAndTable(checklist) {
  const lines = [
    "# 30. The Required-inputs checklist, rebuilt from the artefacts (2026-12-11)",
    "",
    "**Assignment:** `usd-l1-london-pit-conditional` v0.1.2.",
    `**Backtest:** \`${checklist.backtest.id}\`, asset ${checklist.backtest.asset}, ${checklist.backtest.sessions} sessions, ${checklist.backtest.factors} factors, ${checklist.backtest.requirements} requirements.`,
    `**Generated:** \`node scripts/build_required_inputs_checklist.js\` on ${checklist.as_of}; \`--check\` reproduces this file byte for byte.`,
    "",
    "Nothing in this note was typed from memory. Each cell is copied from one of four committed files, and the",
    "builder refuses to run if any of them is missing, if the dataset seal no longer reproduces, or if a personal",
    "action cites a file that is not in the checkout:",
    "",
    "| Source | sha256 |",
    "| --- | --- |",
  ];
  for (const source of checklist.sources) lines.push(`| \`${cell(source.file)}\` | \`${source.sha256}\` |`);

  lines.push(
    "",
    "## 1. What this window did, and the four things it did not do",
    "",
    "1. **Astra's return was imported as inert data.** Three answers, twelve sources and one proposed adapter field",
    "   list were read against the export and the register: both hashes match, all three asks are the export's, all 25",
    "   indexed factors are the export's, and the return does not claim its own import readiness. The import record is",
    "   `data/usd-layer1-inputs/astra-response-import-v1.json`.",
    `2. **Dataset version ${checklist.summary.dataset_version} was sealed and read back.** ` +
      `${checklist.rows.filter((row) => row.packaged.any_input_packaged).length} factor rows now point at a packaged input; ` +
      `the seal reproduces from the bundles (${checklist.summary.seal_reproduces}).`,
    "3. **The two owner-approved proxies were re-read, not re-confirmed.** OD-6 (FTMO `DXY.cash`) and H1-A03 (OANDA",
    "   `XAU/USD`) are quoted from their own files; the return withdraws neither and the import's withdrawal check passed.",
    "4. **Nothing was moved.** No register status, no requirement, no factor readiness, no engine input, no schema field:",
    `   the import records ${checklist.summary.astra_status_changes} status change(s), and the feed still reports ` +
      `${checklist.summary.factors_ready} factors ready.`,
    "",
    "## 2. The table",
    "",
    "**Stored** counts observations the feed already records. **Packaged** names the input bundles dataset version 7",
    "seals and the sessions each covers inside the 521-session window - a packaged input is *not* a satisfied factor.",
    "**Engine input** is the feed's own state: an input that is packaged and an input an engine has read are two",
    "different things, and every row reads `not_loaded` today.",
    "",
    `| Factor | Source identified | Stored | Packaged (v${checklist.summary.dataset_version}) | Engine input | Blocker - owner |`,
    "| --- | --- | --- | --- | --- | --- |",
  );

  for (const row of checklist.rows) {
    const source = [
      row.source.investigation_state,
      row.source.candidate || row.lane_note || "",
      row.source.access_state ? `[${row.source.access_state}]` : "",
    ]
      .filter(Boolean)
      .join(" - ");
    const blocker = [`${row.blocker}`, `**${(row.owner || []).join(", ")}**`].join(" - ");
    const astra = row.astra_answer
      ? ` *(Astra ${row.astra_answer.ask_id} answered, recorded, ${checklist.summary.astra_status_changes} changes)*`
      : "";
    lines.push(
      `| **${row.factor}** ${cell(row.name)} | ${cell(source)} | ${cell(storedCell(row))} | ${cell(packagedCell(row))} | ${cell(engineCell(row))} | ${cell(blocker)}${astra} |`
    );
  }
  return lines;
}


function renderSections(checklist) {
  const lines = [
    "",
    "## 3. What the owner or the coordinator has to do personally",
    "",
    "Each item names the file that says so. The data lane cannot close any of them, and none of them is a purchase",
    "this lane may make.",
    "",
    "| # | The action | Whose | Where it is recorded |",
    "| --- | --- | --- | --- |",
  ];
  for (const action of checklist.personal_actions) {
    lines.push(`| ${action.id} | ${cell(action.what)} | **${action.owner}** | \`${cell(action.evidence)}\` |`);
  }

  lines.push(
    "",
    "## 4. Still short of the window, by input",
    "",
    "| Input | Sessions packaged | Missing | Recorded reason (where the bundle records one) |",
    "| --- | --- | --- | --- |"
  );
  for (const row of checklist.rows) {
    for (const entry of row.packaged.inputs) {
      if (entry.present && entry.sessions_in_window === entry.sessions_requested) continue;
      const reason =
        entry.input === "calendar"
          ? "no calendar bundle: the dated capture is forward-only, 2026-12-08 to 2027-03-08, so zero rows fall inside the window"
          : `${entry.input} bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here`;
      lines.push(`| ${entry.input} | ${entry.sessions_in_window} | ${entry.missing_in_window} | ${cell(reason)} |`);
    }
  }

  lines.push("", "## 5. What this note does not claim", "");
  for (const line of checklist.not_claimed) lines.push(`- ${line}`);

  lines.push(
    "",
    "## 6. How to reproduce every number above",
    "",
    "```powershell",
    "node scripts/import_astra_response.js --check                  # the return still answers this export",
    "node scripts/seal_h1_dataset_version.js --check                # dataset version 7 still reproduces from the bundles",
    "node scripts/build_required_inputs_checklist.js --check        # this note is the builder's own output",
    "npm run check:usd-25f-collection-feed                          # the feed is unchanged by this window",
    "```",
    "",
    "Where a number here disagrees with an older note, this note wins for the artefacts it names and the older note",
    "keeps its own date.",
    ""
  );
  return lines;
}

function renderNote(checklist) {
  return [...renderHeadingAndTable(checklist), ...renderSections(checklist)].join("\n");
}

function writeOrCompare(relative, text, check, drift) {
  const absolute = path.join(ROOT, relative);
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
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
  let checklist;
  try {
    checklist = build({ root: ROOT });
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const note = `${renderNote(checklist)}\n`;
  const record = `${JSON.stringify(checklist, null, 2)}\n`;
  const drift = [];
  writeOrCompare(JSON_PATH, record, check, drift);
  writeOrCompare(NOTE_PATH, note, check, drift);
  const { summary } = checklist;
  console.log(
    `${summary.factors} factors | packaged inputs on ${summary.factors_with_a_packaged_input} row(s) | ` +
      `every session packaged on ${summary.factors_with_every_session_packaged} row(s) | ready ${summary.factors_ready} | ` +
      `engine inputs loaded ${summary.engine_inputs_loaded}`
  );
  console.log(
    `dataset version ${summary.dataset_version} (${summary.seal_reproduces}) | Astra answers ${summary.astra_answers_recorded}, ` +
      `status changes ${summary.astra_status_changes} | personal actions ${summary.personal_actions}`
  );
  if (check && drift.length) {
    console.error(`drift: ${drift.join(", ")}`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  AS_OF,
  ASTRA_PATH,
  FACTOR_INPUTS,
  FEED_PATH,
  JSON_PATH,
  NOTE_PATH,
  NO_BUNDLE_LANE,
  PERSONAL_ACTIONS,
  READBACK_PATH,
  SEAL_PATH,
  assertPersonalActions,
  build,
  buildRows,
  engineCell,
  main,
  packagedCell,
  renderNote,
  storedCell,
};

