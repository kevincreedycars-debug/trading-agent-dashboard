#!/usr/bin/env node
"use strict";

/**
 * The controller-to-n8n integration proof (research only).
 *
 *   node backtester/scripts/run_engine_n8n_probe.js --fetch
 *   node backtester/scripts/run_engine_n8n_probe.js --capture <capture.json> --check
 *   node backtester/scripts/run_engine_n8n_probe.js --claim candidate
 *
 * `--fetch` makes one bounded controlled call to the deployed paired controller, activates the webhook for the
 * duration of that call and deactivates it again in a `finally`, reads the parent and child execution timings, and
 * writes the capture beside the other n8n transcripts. `--capture` replays a capture without opening a webhook. Both
 * then bind the workflow's decision to an engine run through `run_store.executeRun`, save the record into a
 * temporary run directory (never the published one) and reopen it.
 *
 * What the probe proves, in the order the record shows it:
 *
 *   - the engine's decisions are the deployed child's calls, not a local fixture's (`call.model`,
 *     `call.version`, `call.transport`);
 *   - the run's identity binds the transport contract, the deployed model and the request, while the execution ids
 *     stay per-morning provenance;
 *   - the input join holds: the engine session's `vix_level` equals the committed panel row's, the decision's
 *     cutoff equals the session's, and the workflow declares no missing input;
 *   - a candidate claim is refused before a webhook is opened, and the engine's own scoring gate refuses it too.
 *
 * Nothing here publishes a record, places an order, writes a feed or changes live trading. Secrets come from the
 * process environment or the encrypted local store and are never printed or written.
 */

const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const client = require("../lib/layer1_engine/n8n_layer1_client");
const fixtureAdapter = require("../lib/layer1_engine/n8n_fixture_adapter");
const store = require("../lib/usd_layer1_backtester/run_store");

const ROOT = path.resolve(__dirname, "..", "..");
const SCRIPT = "backtester/scripts/run_engine_n8n_probe.js";
const DATASET = "backtester/fixtures/engine-demo/n8n-fixture-dataset-v1.json";
const PANEL = "data/usd-layer1-backtester/run-v1.json";
const EVIDENCE_DIR = "data/usd-layer1-backtester/n8n";
const REPO = "https://raw.githubusercontent.com/kevincreedycars-debug/trading-agent-dashboard";

function fail(code, problems, detail = null) {
  console.log(JSON.stringify({ ok: false, refused: true, code, problems, detail }, null, 2));
  return 2;
}

function readSecret(name) {
  if (process.env[name] && String(process.env[name]).trim()) return String(process.env[name]).trim();
  const script = path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1");
  if (!fs.existsSync(script)) throw new Error(`${name} is not in the environment and the credential helper is missing`);
  const output = childProcess.execFileSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Name", name],
    { encoding: "utf8", windowsHide: true }
  );
  const value = String(output).trim();
  if (!value) throw new Error(`${name} is not present in the local credential store`);
  return value;
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function parseArgs(argv) {
  const args = {};
  for (let index = 2; index < argv.length; index += 1) {
    const token = String(argv[index]);
    if (!token.startsWith("--")) throw new Error(`unexpected argument: ${token}`);
    const key = token.slice(2);
    if (["capture", "out", "date", "save-dir", "panel", "claim"].includes(key)) {
      const next = argv[index + 1];
      if (!next || String(next).startsWith("--")) throw new Error(`--${key} needs a value`);
      args[key] = String(next);
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function panelCommit(panelPath) {
  try {
    return childProcess
      .execFileSync("git", ["log", "-1", "--format=%H", "--", path.relative(ROOT, panelPath)], {
        cwd: ROOT,
        encoding: "utf8",
        windowsHide: true
      })
      .trim();
  } catch (error) {
    return null;
  }
}

/** The panel row the workflow fetched, and the engine's own row, must be the same morning. */
function inputLink({ dataset, panel }) {
  const session = dataset.sessions[0];
  const row = (panel.sessions || []).find((entry) => entry.date === session.date);
  const problems = [];
  if (!row) {
    problems.push(`the committed panel carries no ${session.date}`);
  } else {
    for (const [key, value] of Object.entries(session.saved_inputs)) {
      if (row.saved_inputs[key] !== value) {
        problems.push(
          `the engine's ${key} is ${JSON.stringify(value)}, the panel row's is ${JSON.stringify(row.saved_inputs[key])}; ` +
            "the workflow and the run would be describing different mornings"
        );
      }
    }
    if (Date.parse(row.cutoff_at_utc) !== Date.parse(session.cutoff_at_utc)) {
      problems.push(`the panel cutoff is ${row.cutoff_at_utc}, the engine session's is ${session.cutoff_at_utc}`);
    }
  }
  return { session_date: session.date, row: row || null, problems };
}

/** The transport object an adapter's identity is built from: the capture's own contract and answer identities. */
function transportOf(capture, answers) {
  const first = Object.values(answers)[0] || {};
  return {
    schema_version: capture.schema_version,
    contract: capture.contract,
    instance: capture.instance,
    request: capture.request,
    activation: capture.activation,
    model_workflow_id: first.workflow_id || null,
    bundle_sha256: first.bundle_sha256 || null,
    captured_at_utc: capture.captured_at_utc,
    http_status: capture.http_status
  };
}

function bindRun({ capture, dataset, datasetPath, saveDir, claim = "proxy" }) {
  const modelKey = fixtureAdapter.MODEL_KEY;
  const parsed = capture.response;
  const { byDate, decisions } = client.decisionsFromResponse(parsed, {
    modelKey,
    request: capture.request,
    executions: capture.executions
  });
  const binding = fixtureAdapter.verifyAnswers({ answers: byDate, dataset });
  const adapter = fixtureAdapter.createAdapter({ answers: byDate, transport: transportOf(capture, byDate) });
  const record = store.executeRun({
    dataset,
    datasetPath,
    backtest: fixtureAdapter.BACKTEST,
    adapter,
    validationMode: capture.request.validation,
    testModules: capture.request.tests,
    claim
  });
  const saved = store.saveRunRecord(record, { root: ROOT, runDir: saveDir });
  const opened = store.openRunRecord({ runId: record.run_id, root: ROOT, runDir: saveDir, dataset });
  const decision = decisions[0];
  return {
    ok: record.state === "completed" && opened.reopen.complete === true && opened.reopen.identity_reproduces === true,
    binding,
    adapter: {
      id: adapter.id,
      version: adapter.version,
      model_identity: decision.model_identity,
      model_version: decision.model_version,
      model_workflow_id: decision.workflow_id
    },
    request: capture.request,
    parent_execution: {
      workflow_id: decision.parent_workflow_id,
      execution_id: decision.parent_execution_id,
      url: decision.parent_execution_url
    },
    child_execution: {
      workflow_id: decision.workflow_id,
      execution_id: decision.execution_id,
      url: decision.execution_url
    },
    decision: {
      date: decision.date,
      status: decision.status,
      direction: decision.call.direction,
      conviction: decision.call.conviction,
      raw_score: decision.call.raw_score,
      cutoff_at_utc: decision.validation.cutoff_at_utc,
      decision_at_utc: decision.decision_at_utc,
      decision_at_basis: decision.decision_at_basis,
      input_identity: decision.input_identity,
      input_identity_basis: decision.input_identity_basis,
      bundle_sha256: decision.bundle_sha256,
      call_model: decision.call.model,
      call_version: decision.call.version
    },
    run: {
      run_id: record.run_id,
      state: record.state,
      backtest: record.identity.backtest.id,
      model: record.identity.model.id,
      transport: record.identity.transport,
      dataset_digest: record.identity.dataset.digest,
      results: record.decisions[0].results,
      scoring: record.result ? record.result.scoring : null,
      saved
    },
    reopen: {
      file: opened.file,
      identity_reproduces: opened.reopen.identity_reproduces,
      dataset_digest_matches: opened.reopen.dataset_digest_matches,
      complete: opened.reopen.complete
    }
  };
}

function candidateRefusal({ dataset, datasetPath, saveDir, capture }) {
  const attempts = [];
  try {
    client.buildRequestBody({ dates: [dataset.sessions[0].date], claim: "candidate" });
    attempts.push({ stage: "transport", refused: false });
  } catch (error) {
    attempts.push({ stage: "transport", refused: true, code: error.code, problems: error.problems });
  }
  const parsed = capture.response;
  const { byDate } = client.decisionsFromResponse(parsed, { modelKey: fixtureAdapter.MODEL_KEY, request: capture.request });
  const adapter = fixtureAdapter.createAdapter({ answers: byDate, transport: transportOf(capture, byDate) });
  try {
    store.executeRun({
      dataset,
      datasetPath,
      backtest: fixtureAdapter.BACKTEST,
      adapter,
      validationMode: capture.request.validation,
      testModules: capture.request.tests,
      claim: "candidate"
    });
    attempts.push({ stage: "engine", refused: false });
  } catch (error) {
    attempts.push({
      stage: "engine",
      refused: true,
      code: error.code || error.name,
      problems: Array.isArray(error.problems) ? error.problems : [error.message]
    });
  }
  const probeDir = path.join(saveDir, dataset.sessions[0].date);
  return {
    ok: attempts.every((attempt) => attempt.refused === true),
    attempts,
    output_dir_created: fs.existsSync(probeDir)
  };
}

function latestCapture() {
  const dir = path.join(ROOT, EVIDENCE_DIR);
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((name) => /^engine-controller-integration-.*\.json$/.test(name))
    .sort();
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

function main(argv = process.argv) {
  const args = parseArgs(argv);
  // Root-relative, because the run's identity carries this string: an absolute checkout path would make the same
  // capture produce a different run id on another machine. `dataset` is already loaded above; the store only records
  // the path.
  const datasetPath = DATASET;
  const panelPath = path.join(ROOT, PANEL);
  const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
  const panel = JSON.parse(fs.readFileSync(panelPath, "utf8").replace(/^\uFEFF/, ""));
  const link = inputLink({ dataset, panel });
  if (link.problems.length > 0) return fail("input_link_refused", link.problems);
  const commit = panelCommit(panelPath);
  if (!commit) return fail("panel_commit_unknown", ["git could not name the commit that last changed the panel"]);
  const datasetUrl = `${REPO}/${commit}/${PANEL}`;
  const saveDir = args["save-dir"] ? path.resolve(ROOT, args["save-dir"]) : fs.mkdtempSync(path.join(os.tmpdir(), "engine-n8n-"));
  const date = args.date || dataset.sessions[0].date;

  (async () => {
    let capture = null;
    if (args.fetch) {
      const baseUrl = readSecret("N8N_BASE_URL");
      const token = readSecret("USD_L1_WEBHOOK_TOKEN");
      const apiKey = readSecret("N8N_API_KEY");
      capture = await client.controlledCall({
        baseUrl,
        token,
        apiKey,
        dates: [date],
        models: [fixtureAdapter.MODEL_KEY],
        tests: ["four_markets"],
        validation: "structural",
        claim: args.claim === "candidate" ? "candidate" : "proxy",
        datasetUrl
      });
      capture.input_link = {
        panel: PANEL,
        panel_commit: commit,
        panel_sha256: sha256File(panelPath),
        engine_dataset: DATASET,
        engine_dataset_sha256: sha256File(datasetPath),
        session_date: date,
        engine_values: dataset.sessions[0].saved_inputs,
        panel_values: link.row ? link.row.saved_inputs : null,
        engine_cutoff_at_utc: dataset.sessions[0].cutoff_at_utc,
        panel_cutoff_at_utc: link.row ? link.row.cutoff_at_utc : null
      };
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
      const out = args.out ? path.resolve(ROOT, args.out) : path.join(ROOT, EVIDENCE_DIR, `engine-controller-integration-${stamp}.json`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, `${JSON.stringify(capture, null, 2)}\n`, "utf8");
      capture.file = path.relative(ROOT, out).split(path.sep).join("/");
    } else {
      const file = args.capture ? path.resolve(ROOT, args.capture) : latestCapture();
      if (!file || !fs.existsSync(file)) {
        return fail("capture_missing", ["no capture was named and none is committed; run --fetch once, or pass --capture <file>"]);
      }
      capture = JSON.parse(fs.readFileSync(file, "utf8"));
      capture.file = path.relative(ROOT, file).split(path.sep).join("/");
    }

    if (args.claim === "candidate") {
      const report = candidateRefusal({ dataset, datasetPath, saveDir, capture });
      console.log(JSON.stringify({ ok: report.ok, capture: capture.file, claim: "candidate", refusal: report }, null, 2));
      return report.ok ? 0 : 1;
    }

    const bound = bindRun({ capture, dataset, datasetPath, saveDir });
    let repositoryBundle = null;
    try {
      const manifest = JSON.parse(
        fs.readFileSync(path.join(ROOT, "automation", "n8n", "usd-l1-cloud-workflows.manifest.json"), "utf8")
      );
      repositoryBundle = manifest.bundle_sha256 || null;
    } catch (error) {
      repositoryBundle = null;
    }
    const report = Object.assign(
      {
        ok: bound.ok,
        capture: capture.file,
        activation: capture.activation,
        http_status: capture.http_status,
        input_link: capture.input_link || null,
        bundle_identity: {
          deployed: bound.decision.bundle_sha256,
          repository: repositoryBundle,
          in_sync: bound.decision.bundle_sha256 !== null && bound.decision.bundle_sha256 === repositoryBundle,
          note:
            "the deployed value is the bundle the child workflow reports it ran; the repository value is the current " +
            "checked-in build. A difference means the instance has not been redeployed, and the record names what ran."
        },
        note:
          "the decisions above are the deployed n8n child's own (model, version, cutoff and execution ids); the run is a " +
          "synthetic integration proof, saved into a temporary run directory and never published"
      },
      bound
    );
    console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  })().catch((error) => {
    if (error instanceof client.N8nRefused) {
      console.log(
        JSON.stringify(
          { ok: false, refused: true, code: error.code, stage: error.stage, problems: error.problems, detail: error.detail },
          null,
          2
        )
      );
      return 2;
    }
    console.log(JSON.stringify({ ok: false, refused: false, code: "error", error: error.message }, null, 2));
    return 2;
  }).then((code) => {
    process.exitCode = code;
  });
}

if (require.main === module) main(process.argv);

module.exports = {
  ROOT,
  SCRIPT,
  DATASET,
  PANEL,
  EVIDENCE_DIR,
  REPO,
  parseArgs,
  panelCommit,
  sha256File,
  inputLink,
  transportOf,
  bindRun,
  candidateRefusal,
  latestCapture,
  main
};
