#!/usr/bin/env node
"use strict";

/**
 * Build the current USD Layer 1 25-factor collection request (v1) from committed artefacts.
 *
 * Usage:
 *   node scripts/build_usd_25f_request.js           write the request and ownership reconciliation
 *   node scripts/build_usd_25f_request.js --check    fail if the committed request differs from a fresh build
 *
 * Research only. Reads files and writes one JSON request; it collects nothing, starts no worker, and edits no
 * prior request, dataset, seal or model file.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const {
  REQUEST_PATH,
  WINDOW_PATH,
  CONTRACT_PATH,
  REGISTER_PATH,
  RULEBOOK_V1_PATH,
  RULEBOOK_V2_PATH,
  V8_SUMMARY_PATH,
  INPUT_PATH_DOC,
  PRIOR_REQUEST_PATH,
  buildRequest,
  assessRequest,
} = require("../lib/layer1_backtesting/usd_25f_request");

const ROOT = path.join(__dirname, "..");
const OWNERSHIP_PATH = "data/usd-layer1-inputs/usd-25f-ownership-reconciliation-20261220.json";
const BOARD_REGISTER = "data/backtest-engine-board/register.json";
const PROJECTS_PATH = "docs/orchestration/projects.json";
const AGENT_MESSAGES_PATH = "docs/orchestration/AGENT_MESSAGES.md";

const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
// A reference digest is the sha256 of the bytes the file had when the request was built, so a checkout that
// converts line endings reports a different digest for the same content: on 2026-12-20 the gatherer worktree
// (core.autocrlf=true) gave research_references[4], the rulebook v2 draft, its CRLF digest and the request
// fingerprint 9b59690c...6416 instead of 4e223978...3f9f. Three references carry no line-ending rule of their
// own (config/usd_l1_factor_rulebook_v1.json and requirements.register.json were hashed as CRLF, the v2 draft as
// LF), so the fix is a `.gitattributes` rule per reference rather than a normalising hash: normalising here
// would change the digests of the two CRLF references and re-fingerprint a request quoted in nine artefacts.
// tests/usd_25f_request.test.js fails if a reference has no rule or a rule stops reproducing its digest.
const sha256File = (relative) =>
  crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, relative))).digest("hex");

function gitBranchList(pattern) {
  try {
    const output = execFileSync("git", ["for-each-ref", "--format=%(refname:short)", pattern], {
      cwd: ROOT,
      encoding: "utf8",
    });
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .sort();
  } catch (error) {
    return [];
  }
}

function ownershipOf() {
  const board = readJson(BOARD_REGISTER);
  const projects = readJson(PROJECTS_PATH);
  const registered = (projects.workers || []).map((worker) => ({
    id: worker.id,
    branch: worker.branch,
    assignment_id: worker.assignment_id,
    status: worker.status,
    worktree: worker.path,
    worktree_exists: fs.existsSync(worker.path),
  }));
  const registeredBranches = new Set(registered.map((worker) => worker.branch));
  const workerBranches = gitBranchList("refs/heads/workers/usd-25f*");
  const unregistered = workerBranches.filter((branch) => !registeredBranches.has(branch));
  const assignmentFiles = fs.existsSync(path.join(ROOT, "docs/orchestration/assignments"))
    ? fs
        .readdirSync(path.join(ROOT, "docs/orchestration/assignments"))
        .filter((name) => name.endsWith(".md"))
        .sort()
    : [];
  return {
    schema_version: "usd-l1-ownership-reconciliation-v1",
    as_of: "2026-12-20",
    reconciled_from: [BOARD_REGISTER, PROJECTS_PATH, AGENT_MESSAGES_PATH],
    board_lanes: (board.lanes || []).map((lane) => ({ lane: lane.lane, owner: lane.owner, owns: lane.owns })),
    registered_workers: registered,
    unregistered_worker_branches: unregistered,
    assignment_files_on_disk: assignmentFiles,
    dispatch_channel: {
      transport: "scripts/coordination.js file mailbox",
      canonical_root: projects.canonical_root || null,
      registered_workers: registered.length,
      active_assignment_for_this_task: false,
      transport_only: true,
      can_dispatch_new_work: false,
      why:
        "all ten registered workers carry accepted/integrated status and their assignments are closed; no register " +
        "row or assignment file exists for the new tasks, and the mailbox is a submission and reply mechanism that " +
        "does not start a worker",
    },
    planned_briefs: [
      { work: "G5, G6, G7, G11, G14", owner: "Data Gatherer (data collection lane)", state: "UNSENT" },
      { work: "G2, G16, G19", owner: "V2 owner", state: "UNSENT" },
      { work: "G3, G4, G17, G18", owner: "Dashboard and Data Gatherer", state: "UNSENT" },
    ],
    note:
      "no worker was created, no assignment file was overwritten and no worker was granted permission to edit a " +
      "model, dashboard, workflow or store; copy-ready instructions live in docs/orchestration/UNSENT_BRIEFS_20261220.md",
  };
}

function references() {
  const roles = {
    [WINDOW_PATH]: "requested period, sessions, cutoff and outcome coverage",
    [CONTRACT_PATH]: "25 factor rows, 9 H1 inputs, series and unresolved items",
    [REGISTER_PATH]: "62 prior requirements and 25 factor chains",
    [RULEBOOK_V1_PATH]: "factor rulebook v1 (experimental)",
    [RULEBOOK_V2_PATH]: "factor rulebook v2 draft (unapproved, engine_consumable false)",
    [V8_SUMMARY_PATH]: "v8 private evidence summary (metadata only, no raw values)",
    [INPUT_PATH_DOC]: "last dataset version the engine actually read",
    [PRIOR_REQUEST_PATH]: "prior DGS2 request preserved by reference",
  };
  return Object.entries(roles).map(([relative, role]) => ({
    path: relative,
    sha256: sha256File(relative),
    role,
  }));
}

function inputs() {
  return {
    windowDoc: readJson(WINDOW_PATH),
    contract: readJson(CONTRACT_PATH),
    register: readJson(REGISTER_PATH),
    feed: readJson("data/usd-layer1-inputs/usd-25f-collection-feed-v1.json"),
    inputStatus: readJson("data/usd-layer1-backtester/input-status-v1.json"),
    v8Summary: readJson(V8_SUMMARY_PATH),
    rulebookV1: readJson(RULEBOOK_V1_PATH),
    rulebookV2: readJson(RULEBOOK_V2_PATH),
    priorRequest: readJson(PRIOR_REQUEST_PATH),
    inputPath: readJson(INPUT_PATH_DOC),
    references: references(),
    ownership: ownershipOf(),
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const source = inputs();
  const request = buildRequest(source);
  const assessment = assessRequest(request, { windowDoc: source.windowDoc, v8Summary: source.v8Summary });
  if (!assessment.ok) {
    process.stderr.write(`the request would not be readable: ${assessment.problems.join("; ")}\n`);
    return 1;
  }
  const text = `${JSON.stringify(request, null, 2)}\n`;
  const absolute = path.join(ROOT, REQUEST_PATH);
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${REQUEST_PATH}; rerun node scripts/build_usd_25f_request.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${REQUEST_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, "utf8");
  const ownershipText = `${JSON.stringify(source.ownership, null, 2)}\n`;
  fs.writeFileSync(path.join(ROOT, OWNERSHIP_PATH), ownershipText, "utf8");
  process.stdout.write(
    `wrote ${REQUEST_PATH} (${request.request_id} v${request.version}, 25 factors, ${request.observations.length} observations)\n`
  );
  process.stdout.write(`fingerprint ${request.request_sha256}\n`);
  process.stdout.write(
    `wrote ${OWNERSHIP_PATH} (${source.ownership.registered_workers.length} registered workers, ` +
      `${source.ownership.unregistered_worker_branches.length} unregistered branches)\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { inputs, ownershipOf, references, sha256File, main, OWNERSHIP_PATH };

