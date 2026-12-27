#!/usr/bin/env node
"use strict";

/**
 * Build ONE dated private inventory comparison for the current USD 25-factor request against existing holdings.
 *
 *   node scripts/build_usd_25f_inventory_comparison.js [--private-root <dir>] [--out <json>] [--check]
 *
 * Reads committed request/research files and the gitignored private evidence under the data-gatherer worktree.
 * Performs zero network calls, zero downloads, zero storage writes and copies no raw market value into the
 * output. Credential locations and deployment records are checked for presence only; no secret is printed.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  buildInventoryComparison,
  assessInventoryComparison,
  renderInventoryComparison,
} = require("../lib/layer1_backtesting/usd_25f_inventory_comparison");

const ROOT = path.join(__dirname, "..");
const DEFAULT_PRIVATE_ROOT = "D:/trading-agent-data-gatherer/.local/usd25f";
// Dated output. The 2026-12-20 pair stays on disk exactly as it was written; the corrected environment probe
// cannot reproduce its bytes, so the next build is a new dated record instead of an overwrite.
const DEFAULT_OUT = "out/usd-25f-inventory-comparison-20261221.json";

const readText = (file) => fs.readFileSync(file, "utf8");
const readJsonFile = (file) => JSON.parse(readText(file).replace(/^\uFEFF/, ""));
const readCommittedJson = (relative) => readJsonFile(path.join(ROOT, relative));
const readOptionalJson = (file) => (fs.existsSync(file) ? readJsonFile(file) : null);
const sha256File = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function argValue(argv, name, fallback) {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
}

function presenceOfEnv(names) {
  return names.map((name) => ({
    check: `process.env.${name}`,
    state: process.env[name] === undefined ? "absent" : process.env[name] ? "present" : "present_empty",
  }));
}

function presenceOfFile(root, relative) {
  const file = path.join(root, relative);
  return { check: `file:${relative}`, root, state: fs.existsSync(file) ? "present" : "absent" };
}


/** Credential and deployment checks: presence only, no value is read, printed or written. */
function checkEnvironment() {
  const envChecks = presenceOfEnv([
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_ACCESS_TOKEN",
    "N8N_API_KEY",
    "N8N_API_URL",
    "N8N_BASE_URL",
    "N8N_WEBHOOK_URL",
  ]);
  // The tracked manifest is config/credential-manifest.json in both worktrees. The earlier probe looked for
  // scripts/config/credential-manifest.json, which never existed, and reported the manifest as absent from
  // both trees because of it. scripts/local-credentials/credential-common.ps1 resolves the manifest the same
  // way this list now does: one level under the repository root, beside config/.
  const dashboardFiles = [".env", "credentials.env", "config/live-trading-lanes.local.json", "config/credential-manifest.json"].map(
    (relative) => presenceOfFile(ROOT, relative)
  );
  const gathererRoot = "D:/trading-agent-data-gatherer";
  const gathererFiles = ["scripts/local-credentials/get-secret.ps1", "config/credential-manifest.json", "credentials.env"].map(
    (relative) => presenceOfFile(gathererRoot, relative)
  );
  const manifestState = (files) => {
    const row = files.find((entry) => entry.check === "file:config/credential-manifest.json");
    return row ? row.state : "unknown";
  };
  const manifestPresence =
    `dashboard ${manifestState(dashboardFiles)}, gatherer ${manifestState(gathererFiles)}`;
  const supabaseConfigured = Boolean(process.env.SUPABASE_URL) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const n8nConfigured = Boolean(process.env.N8N_API_KEY);
  const assignment = readCommittedJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
  const manifest = ((assignment.runtime_evidence || {}).manifest) || {};
  const inputPath = readCommittedJson("data/usd-layer1-inputs/gatherer-input-path-v1.json");
  const parity = readOptionalJson(path.join(ROOT, "data/usd-layer1-backtester/n8n/cloud-parity-readback-20261210.json")) || {};
  const deploymentRecords = [
    {
      path: "data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.manifest",
      run_id: manifest.run_id || null,
      workflow: manifest.workflow || null,
      executions: manifest.executions || null,
      dataset_version: manifest.dataset_version === undefined ? null : manifest.dataset_version,
    },
    {
      path: "data/usd-layer1-inputs/gatherer-input-path-v1.json#dataset",
      dataset_version: inputPath.dataset ? inputPath.dataset.version : null,
      read_at_utc: inputPath.dataset ? inputPath.dataset.read_at_utc || null : null,
      read_via: inputPath.dataset ? inputPath.dataset.read_via || null : null,
      package_count: inputPath.dataset && Array.isArray(inputPath.dataset.packages) ? inputPath.dataset.packages.length : null,
    },
    {
      path: "data/usd-layer1-backtester/n8n/cloud-parity-readback-20261210.json",
      parent_workflow_id: parity.parent_workflow_id || null,
      parent_execution: parity.parent_execution || null,
      all_match: parity.all_match ?? null,
    },
  ];
  return {
    state: supabaseConfigured && n8nConfigured ? "CREDENTIALS_PRESENT_NOT_QUERIED" : "INACCESSIBLE_LOCAL_ENV",
    network_calls: 0,
    secrets_printed: false,
    credential_locations: [...envChecks, ...dashboardFiles, ...gathererFiles],
    supabase_store: {
      state: supabaseConfigured ? "CREDENTIALS_PRESENT_NOT_QUERIED" : "INACCESSIBLE_LOCAL_ENV",
      exact_check: "read public.data_gatherer_current_session_packages with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
      result: supabaseConfigured
        ? "not queried by this builder: the two variables are set in this process, and the comparison is built from the private v8 bundles and the recorded readback instead"
        : `not executed: neither variable is set in this process; the tracked credential manifest config/credential-manifest.json is ${manifestPresence} (presence only, no value read), and its entries are served from the encrypted local CLIXML store through the repository credential helper rather than from the process environment`,
      responsible_host: "the credential-bearing host / VS Code process environment; this checkout is not it",
      last_recorded_read: {
        read_at_utc: inputPath.dataset ? inputPath.dataset.read_at_utc || null : null,
        read_via: inputPath.dataset ? inputPath.dataset.read_via || null : null,
        dataset_version: inputPath.dataset ? inputPath.dataset.version : null,
        packages: inputPath.dataset && Array.isArray(inputPath.dataset.packages)
          ? inputPath.dataset.packages.map((row) => ({ session_date: row.session_date, package_id: row.package_id, source_status: row.source_status }))
          : [],
      },
    },
    n8n: {
      state: n8nConfigured ? "CREDENTIALS_PRESENT_NOT_QUERIED" : "INACCESSIBLE_LOCAL_ENV",
      exact_check: "GET https://silver17.app.n8n.cloud/api/v1/workflows/<id> with N8N_API_KEY, then confirm the deployment status",
      result: "not executed: N8N_API_KEY is not set in this process",
      responsible_host: "the credential-bearing host; deployment records below are committed local evidence only",
      deployment_records: deploymentRecords,
    },
    note: "an absent key in this checkout is an environment gap, not evidence that the store or workflow is absent",
  };
}


/** Metadata only from the held v8 bundle headers: source, instrument, transform, amendment and record counts. */
function heldInputsOf(privateRoot) {
  const directory = path.join(privateRoot, "dataset", "h1-v8");
  const keys = ["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq"];
  const out = {};
  for (const key of keys) {
    const file = path.join(directory, `${key}.json`);
    if (!fs.existsSync(file)) continue;
    const bundle = readJsonFile(file);
    const amendment = bundle.amendment || null;
    out[key] = {
      source: bundle.source || null,
      instrument: bundle.instrument || null,
      transform: bundle.transform || null,
      amendment: amendment
        ? {
            id: amendment.id || null,
            version: amendment.version || null,
            decided_on: amendment.decided_on || null,
            status: amendment.status || null,
          }
        : null,
      records: bundle.report && bundle.report.records !== undefined ? bundle.report.records : null,
      sessions_requested: bundle.report && bundle.report.sessions !== undefined ? bundle.report.sessions : null,
      blocked: bundle.report && bundle.report.blocked !== undefined ? bundle.report.blocked : null,
    };
  }
  return Object.keys(out).length ? out : null;
}

function buildDocument({ privateRoot = DEFAULT_PRIVATE_ROOT } = {}) {
  const privateOut = path.join(privateRoot, "out");
  const validationCells = readJsonFile(path.join(privateOut, "validation-v8-cells.json"));
  const factorCoverage = readJsonFile(path.join(privateOut, "factor-coverage-v8.json"));
  const d1 = readJsonFile(path.join(privateOut, "d1-calendar-archive-inventory-20261220.json"));
  const d4 = readJsonFile(path.join(privateOut, "d4-acm-ten-observation-receipt-20261220.json"));
  const heldInputs = heldInputsOf(privateRoot);
  const request = readCommittedJson("data/usd-layer1-inputs/usd-25f-collection-request-v1.json");
  const windowDoc = readCommittedJson("data/usd-layer1-inputs/window-v1.json");
  const contract = readCommittedJson("data/usd-layer1-inputs/contract-v1.json");
  const v8Summary = readCommittedJson("data/usd-layer1-inputs/usd-25f-v8-evidence-summary-v1.json");
  const inputPath = readCommittedJson("data/usd-layer1-inputs/gatherer-input-path-v1.json");
  const decisionsTrace = readCommittedJson("data/usd-layer1-inputs/usd-25f-adjudication-trace-v1.json");
  const comparison = buildInventoryComparison({
    request,
    windowDoc,
    contract,
    v8Summary,
    factorCoverage,
    validationCells,
    heldInputs,
    decisionsTrace,
    d1,
    d4,
    inputPath,
    environment: checkEnvironment(),
    comparisonDate: "2026-12-21",
  });
  const assessment = assessInventoryComparison(comparison, { windowDoc });
  if (!assessment.ok) throw new Error(`inventory comparison is invalid: ${assessment.problems.join("; ")}`);
  return comparison;
}

function main(argv) {
  const check = argv.includes("--check");
  const privateRoot = argValue(argv, "--private-root", DEFAULT_PRIVATE_ROOT);
  const outJson = argValue(argv, "--out", path.join(privateRoot, DEFAULT_OUT));
  const comparison = buildDocument({ privateRoot });
  const text = JSON.stringify(comparison, null, 2) + "\n";
  const markdown = renderInventoryComparison(comparison);
  const outMarkdown = outJson.replace(/\.json$/i, ".md");
  if (check) {
    const current = fs.existsSync(outJson) ? fs.readFileSync(outJson, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${outJson}; rerun node scripts/build_usd_25f_inventory_comparison.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${outJson}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, text, "utf8");
  fs.writeFileSync(outMarkdown, markdown, "utf8");
  process.stdout.write(
    `wrote ${outJson} sha256 ${sha256File(outJson)}\n` +
      `wrote ${outMarkdown} sha256 ${sha256File(outMarkdown)}\n` +
      `request ${comparison.request.request_id} v${comparison.request.version} fingerprint ${comparison.request.request_sha256}\n` +
      `dated ${comparison.dated.length} starts, factors ${comparison.factors.length}, usable cells ${comparison.summary.usable_cells}, missing cells ${comparison.summary.missing_cells}, ` +
      `work items ${comparison.work_items.counts.work_items}, downloads ${comparison.work_items.downloads}, reader ${comparison.approved_reader}, environment ${comparison.environment.state}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, checkEnvironment, heldInputsOf, DEFAULT_PRIVATE_ROOT };
