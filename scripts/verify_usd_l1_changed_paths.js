#!/usr/bin/env node
"use strict";

/**
 * Does the *deployed* execution route support the trade simulation, the currency conversion and the period account
 * carry that the engine gained in this change? (research only)
 *
 *   node scripts/verify_usd_l1_changed_paths.js                 # the two local legs, no network
 *   node scripts/verify_usd_l1_changed_paths.js --live          # plus one bounded call to the deployed pair
 *   node scripts/verify_usd_l1_changed_paths.js --write-fixture # regenerate the synthetic morning it posts
 *
 * The answer is a boundary, established rather than asserted, and it has three parts:
 *
 *   1. LOCAL - the engine walks both frozen path rules over a declared tape, converts each trade's dollars into the
 *      account's pounds at the rate the dataset declares for that morning, and carries the balance from one morning
 *      to the next. Every number is re-derived here from the record's own prices, lots and rates and compared with
 *      what the engine reported: `gross = |exit - entry| x lots x contract`, `net = gross - cost`,
 *      `net_account = net / rate`, `equity_after = opening + net_account`, and each morning opening on the previous
 *      morning's close. A conversion or a carry that was wrong would fail these, because none of them is computed
 *      by asking the engine again.
 *
 *   2. BUNDLE - the generated Cloud runtime (`automation/n8n/usd-l1-cloud-runtime.js`, byte-identical to the
 *      deployed source and to the bundle the deployment manifest pins) is asked the same question over a synthetic
 *      morning that *does* carry a tape, levels and a set-up. It returns the call, the conviction and the module
 *      state - and no path, no execution, no account and no currency, because `trade_path_run` and
 *      `execution_accounting` are not part of the bundle. So the deployed pair reports that the door is open
 *      (`state: scored`) while being unable to walk through it. That is the boundary, stated by the deployed code.
 *
 *   3. LIVE (`--live`) - one POST to the deployed webhook, with the same synthetic morning as a dataset URL, so the
 *      statement above is corroborated by the deployed pair answering rather than by a claim about it. The parent
 *      is activated for the call and deactivated afterwards, the candidate claim is not touched and stays refused,
 *      and no workflow is created, edited or left active.
 *
 * Nothing here publishes a result or a score: the synthetic morning is derived from the committed replay morning
 * and labelled synthetic, the tapes and levels come from the committed synthetic fixture, and the record written
 * beside the evidence says which leg produced which number.
 */

const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "backtester", "scripts", "run_l1_engine.js");
const CONTROLLER = path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "backtest_controller.js");
const RUN_V1 = path.join(ROOT, "data", "usd-layer1-backtester", "run-v1.json");
const TAPE_FIXTURE = path.join(ROOT, "backtester", "fixtures", "engine-demo", "trade-path-dataset-v1.json");
const SYNTHETIC = path.join(ROOT, "backtester", "fixtures", "engine-demo", "tape-on-committed-morning-v1.json");
const BUNDLE = path.join(ROOT, "automation", "n8n", "usd-l1-cloud-runtime.js");
const MANIFEST = path.join(ROOT, "automation", "n8n", "usd-l1-cloud-workflows.manifest.json");
const OUT_DIR = path.join(ROOT, "data", "usd-layer1-backtester", "n8n");
const MORNING = "2024-01-10";
const MODEL = "challenger_v1";
const PATH_TESTS = ["l2l_full_5r", "l2l_half_3r"];
const RAW_URL =
  "https://raw.githubusercontent.com/kevincreedycars-debug/trading-agent-dashboard/main/" +
  "backtester/fixtures/engine-demo/tape-on-committed-morning-v1.json";
const HEADER_NAME = "X-USD-L1-Token";

const TODAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const OUT_ARG = process.argv.indexOf("--out");
const LIVE = process.argv.includes("--live");
const WRITE_FIXTURE = process.argv.includes("--write-fixture");
// A run without `--live` is a local check, and it must not overwrite the evidence of a run that spent an execution
// on the deployed pair: the two records say different things and only one of them is an answer from the deployment.
const OUT = OUT_ARG > 0 && process.argv[OUT_ARG + 1]
  ? path.resolve(ROOT, process.argv[OUT_ARG + 1])
  : path.join(OUT_DIR, `cloud-changed-paths-${TODAY}${LIVE ? "" : "-local"}.json`);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function runCli(args) {
  const stdout = execFileSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return JSON.parse(stdout);
}

/** Close enough for money rounded to two places, and tight enough that a wrong conversion cannot pass. */
function near(actual, expected, tolerance = 0.005) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
}

/**
 * The synthetic morning: a committed replay morning with a tape, a ladder and one set-up attached.
 *
 * It exists because the deployed pair can only be asked a question whose data it can fetch, and no committed Cloud
 * dataset carries a tape. Deriving it from the committed morning keeps the call, the inputs and the market matrix
 * exactly what the deployment already reproduces, and adds only the three fields the path rules read.
 */
function syntheticDataset() {
  const run = readJson(RUN_V1);
  const tape = readJson(TAPE_FIXTURE);
  const base = run.sessions.find((session) => session.date === MORNING);
  if (!base) throw new Error(`${rel(RUN_V1)} has no ${MORNING} morning to derive the synthetic morning from`);
  const declared = tape.sessions[0].trade_paths;
  const session = JSON.parse(JSON.stringify(base));
  session.trade_paths = JSON.parse(JSON.stringify(declared));
  session.note =
    "SYNTHETIC: the committed " + MORNING + " replay morning with a synthetic tape, ladder and set-up attached, so a " +
    "runtime that cannot walk a tape can be shown to return its state and no execution. Derived by " +
    "scripts/verify_usd_l1_changed_paths.js.";
  return {
    schema_version: "usd-l1-changed-paths-probe-v1",
    synthetic: true,
    research_only: true,
    generated_at: null,
    derived_from: {
      morning: rel(RUN_V1) + "#" + MORNING,
      tape_and_levels: rel(TAPE_FIXTURE) + "#sessions[0].trade_paths",
      note: "only trade_paths (candles, levels, setups) was taken from the tape fixture; every input above the call is the committed morning's own"
    },
    labels: {
      synthetic: true,
      published: false,
      statement:
        "This document exists to test what a runtime does when a morning carries a tape. It is not a dataset, not a " +
        "replay population, not a model input and not evidence about the USD model."
    },
    input_source_legend: run.input_source_legend || [],
    run: { run_version: "usd-l1-changed-paths-probe-r1", markets: run.run && run.run.markets ? run.run.markets : null },
    market_matrix: run.market_matrix || null,
    accounting: tape.accounting || null,
    sessions: [session]
  };
}

/** `--write-fixture` writes the derived morning; otherwise the committed one must be what this checkout derives. */
function fixtureLeg() {
  const document = syntheticDataset();
  const text = JSON.stringify(document, null, 2) + "\n";
  if (WRITE_FIXTURE) {
    fs.mkdirSync(path.dirname(SYNTHETIC), { recursive: true });
    fs.writeFileSync(SYNTHETIC, text, "utf8");
  }
  const committed = fs.existsSync(SYNTHETIC) ? fs.readFileSync(SYNTHETIC, "utf8") : null;
  return {
    path: rel(SYNTHETIC),
    sha256: sha256(text),
    committed: committed !== null,
    matches: committed === text,
    dataset_url: RAW_URL,
    document
  };
}

/**
 * LEG 1 - the engine itself, in this checkout, over the committed tape fixture.
 *
 * Every assertion below recomputes a figure from prices, lots and a declared rate. None of them calls the engine to
 * confirm the engine: that is the whole point of the leg.
 */
function localLeg() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "changed-paths-"));
  try {
    runCli(["--asset", "usd-tape-demo", "--run-dir", tmp, "--save"]);
    const saved = fs.readdirSync(tmp).filter((name) => name.endsWith(".json"));
    if (saved.length !== 1) throw new Error(`expected one saved record, found ${saved.length}`);
    const record = readJson(path.join(tmp, saved[0]));
    const checks = [];
    const modules = [];
    const previousClose = new Map();
    const expected = new Map();

    for (const decision of record.decisions || []) {
      const paths = decision.tests && decision.tests.trade_paths ? decision.tests.trade_paths : null;
      checks.push({
        id: `trade_paths_present:${decision.date}`,
        ok: Boolean(paths && Array.isArray(paths.modules) && paths.modules.length > 0),
        detail: paths
          ? `${paths.modules.length} module(s), ${paths.modules.reduce((total, module) => total + (module.paths || []).length, 0)} path(s)`
          : "no trade_paths block"
      });
      for (const module of (paths && paths.modules) || []) {
        const account = module.account || {};
        const rows = account.rows || [];
        const starting = account.starting_balance;
        const opening = account.opening && typeof account.opening === 'object' ? account.opening.equity : account.opening;
        // The account a morning opens with is the one the previous morning closed with: the carry, checked.
        if (previousClose.has(module.id)) {
          checks.push({
            id: `carry:${decision.date}:${module.id}`,
            ok: near(opening, previousClose.get(module.id), 0.011),
            detail: `opened ${opening}, previous morning closed ${previousClose.get(module.id)}`
          });
        }
        for (const row of rows) {
          // The contract size comes from the row itself, so no constant the engine chose is trusted here.
          const contract = row.risk_amount_pnl / (row.stop_distance * row.lots);
          const move = row.direction === "short" ? row.entry - row.exit : row.exit - row.entry;
          const gross = move * row.lots * contract;
          const rate = row.fx ? row.fx.rate : null;
          const factor = row.fx ? row.fx.factor : null;
          checks.push(
            { id: `gross:${decision.date}:${row.id}`, ok: near(row.gross, gross, 0.02), detail: `${row.gross} vs ${gross.toFixed(2)} from ${move} x ${row.lots} x ${contract}` },
            { id: `cost:${decision.date}:${row.id}`, ok: near(row.cost, row.spread_cost + row.commission, 0.02), detail: `${row.cost} vs ${(row.spread_cost + row.commission).toFixed(2)}` },
            { id: `net:${decision.date}:${row.id}`, ok: near(row.net, row.gross - row.cost, 0.02), detail: `${row.net} vs ${(row.gross - row.cost).toFixed(2)}` },
            { id: `r_net:${decision.date}:${row.id}`, ok: near(row.r_net, row.net / row.risk_amount_pnl, 1e-9), detail: `${row.r_net} vs ${(row.net / row.risk_amount_pnl).toFixed(6)}` },
            {
              id: `conversion:${decision.date}:${row.id}`,
              ok:
                row.pnl_currency !== row.account_currency &&
                rate !== null &&
                near(factor, 1 / rate, 1e-9) &&
                near(row.net_account, row.net * factor, 0.02),
              detail: `${row.pnl_currency}->${row.account_currency} at ${rate}, ${row.net} x ${factor} = ${row.net_account}`
            },
            {
              id: `equity_after:${decision.date}:${row.id}`,
              ok: near(row.equity_after, opening + row.net_account, 0.02),
              detail: `${row.equity_after} vs ${opening} + ${row.net_account}`
            }
          );
        }
        const summed = rows.reduce((total, row) => total + row.net_account, 0);
        // The balance the morning ends with is the one it opened with plus every trade it took: across the period,
        // not just this morning, which is what makes this the period account and not a per-morning total.
        const carriedEquity = expected.has(module.id) ? expected.get(module.id) : starting;
        checks.push({
          id: `period_total:${decision.date}:${module.id}`,
          ok: near(account.final_equity, carriedEquity + summed, 0.02),
          detail: `${account.final_equity} vs ${carriedEquity} + ${summed.toFixed(2)} over ${rows.length} trade(s)`
        });
        expected.set(module.id, account.final_equity);
        previousClose.set(module.id, account.final_equity);
        modules.push({
          date: decision.date,
          module: module.id,
          paths: (module.paths || []).length,
          setups_declared: module.setups_declared,
          opening,
          final_equity: account.final_equity,
          rows: rows.map((row) => ({
            id: row.id,
            rate: row.fx ? row.fx.rate : null,
            net: row.net,
            net_account: row.net_account,
            r_net: row.r_net
          }))
        });
      }
    }
    const rates = modules.flatMap((module) => module.rows.map((row) => row.rate)).filter((rate) => rate !== null);
    checks.push({
      id: "each_morning_priced_at_its_own_rate",
      ok: new Set(rates).size > 1,
      detail: `rates used: ${Array.from(new Set(rates)).join(", ")}`
    });
    checks.push({
      id: "currency_is_declared_on_both_sides",
      ok: record.accounting.currency === "GBP" && (record.accounting.modules || []).length === 2,
      detail: `account ${record.accounting.currency}, ${(record.accounting.modules || []).length} module(s)`
    });
    return {
      service: "backtester/scripts/run_l1_engine.js (the command line the control room and the dispatch both call)",
      command: ["--asset", "usd-tape-demo", "--save"],
      run_id: record.run_id,
      dataset: record.identity.dataset.path,
      currency: record.accounting.currency,
      modules,
      closing: (record.accounting.modules || []).map((module) => ({ module: module.module, closing_equity: module.closing_equity })),
      checks
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * LEG 2 - the deployed runtime's own source, byte-identical to what the deployment manifest pins, asked the same
 * question over a morning that carries a tape.
 *
 * Two answers are compared: the checkout's controller (which can reach `trade_path_run`) and the bundle (which
 * cannot). The call, the conviction and the module state must agree - the deployed pair is not stale, it is
 * answering the same question. What the bundle must *not* have is any execution, account or currency, and that
 * absence is the boundary this leg establishes.
 */
function bundleLeg(fixture) {
  const controller = require(CONTROLLER);
  const bundle = require(BUNDLE);
  const manifest = readJson(MANIFEST);
  const document = fixture.document;
  const session = document.sessions[0];
  const dataset = {
    schema_version: document.schema_version,
    run: document.run,
    generated_at: document.generated_at,
    input_source_legend: document.input_source_legend,
    market_matrix: document.market_matrix,
    sessions: document.sessions
  };
  const meta = {
    path: fixture.dataset_url,
    schema_version: document.schema_version,
    run_version: document.run.run_version,
    generated_at: document.generated_at,
    input_source_legend: document.input_source_legend,
    markets: document.run.markets,
    market_matrix: document.market_matrix
  };
  const local = controller.runBacktest({
    dataset,
    datasetPath: fixture.dataset_url,
    model: MODEL,
    dates: [MORNING],
    validationMode: "structural",
    testModules: PATH_TESTS,
    includeDecisions: true
  });
  const localDecision = local.decisions[0];
  const bundleAnswer = bundle.evaluateOne({
    date: MORNING,
    model: MODEL,
    session,
    dataset_meta: meta,
    validation: "structural",
    tests: PATH_TESTS
  });
  const bundleDecision = bundleAnswer.decision;
  const text = JSON.stringify(bundleAnswer);
  const states = (decision) => ((decision.tests && decision.tests.states) || []).map((state) => [state.id, state.state]);
  const localStates = states(localDecision);
  const bundleStates = states(bundleDecision);
  const checks = [
    {
      id: "bundle_is_the_deployed_source",
      ok: bundle.BUNDLE_SHA256 === manifest.bundle_sha256,
      detail: `bundle ${bundle.BUNDLE_SHA256}, manifest ${manifest.bundle_sha256}`
    },
    {
      id: "the_deployed_runtime_answers_the_same_call",
      ok:
        localDecision.status === bundleDecision.status &&
        (localDecision.call || {}).direction === (bundleDecision.call || {}).direction &&
        (localDecision.call || {}).conviction === (bundleDecision.call || {}).conviction,
      detail: `local ${localDecision.status} ${(localDecision.call || {}).direction}/${(localDecision.call || {}).conviction}, bundle ${bundleDecision.status} ${(bundleDecision.call || {}).direction}/${(bundleDecision.call || {}).conviction}`
    },
    {
      id: "the_deployed_runtime_reports_the_path_state",
      ok: bundleStates.length === PATH_TESTS.length && bundleStates.every(([id]) => PATH_TESTS.includes(id)),
      detail: bundleStates.map(([id, state]) => `${id}=${state}`).join(", ")
    },
    {
      id: "the_deployed_runtime_walks_no_path",
      ok: !(bundleDecision.tests && bundleDecision.tests.trade_paths) && !text.includes("trade_paths"),
      detail: bundleDecision.tests && bundleDecision.tests.trade_paths ? "the bundle returned a trade_paths block" : "no trade_paths block, no execution"
    },
    {
      id: "the_deployed_runtime_carries_no_account_and_no_currency",
      ok: !text.includes("closing_equity") && !text.includes("net_account") && !text.includes("account_currency"),
      detail: "no closing_equity, net_account or account_currency anywhere in the answer"
    },
    {
      id: "the_checkout_walks_the_same_morning",
      ok: Boolean(localDecision.tests && localDecision.tests.trade_paths),
      detail: localDecision.tests && localDecision.tests.trade_paths
        ? `${localDecision.tests.trade_paths.modules.length} module(s) walked`
        : "the controller returned no trade_paths block"
    },
    {
      id: "the_two_agree_on_the_state_and_differ_only_on_the_execution",
      ok: JSON.stringify(localStates) === JSON.stringify(bundleStates),
      detail: `local ${localStates.map(([id, state]) => `${id}=${state}`).join(", ")} vs bundle ${bundleStates.map(([id, state]) => `${id}=${state}`).join(", ")}`
    }
  ];
  return {
    service: "automation/n8n/usd-l1-cloud-runtime.js (the generated Cloud runtime; the deployed pair runs this source)",
    bundle_version: bundle.BUNDLE_VERSION,
    bundle_sha256: bundle.BUNDLE_SHA256,
    manifest_bundle_sha256: manifest.bundle_sha256,
    date: MORNING,
    model: MODEL,
    tests: PATH_TESTS,
    local_call: { status: localDecision.status, direction: (localDecision.call || {}).direction, conviction: (localDecision.call || {}).conviction, states: localStates, trade_paths: Boolean(localDecision.tests && localDecision.tests.trade_paths) },
    deployed_execution: { status: bundleDecision.status, direction: (bundleDecision.call || {}).direction, conviction: (bundleDecision.call || {}).conviction, states: bundleStates, trade_paths: Boolean(bundleDecision.tests && bundleDecision.tests.trade_paths) },
    boundary:
      "The Cloud pair computes the call, the conviction and each module's state from the morning's inputs. It cannot walk a " +
      "tape, convert a currency or carry a balance, because trade_path_run.js and execution_accounting.js are not part of " +
      "the bundle; that work executes in Node, under run_store.executeRun, reached by run_l1_engine.js.",
    checks
  };
}

function secret(name) {
  const output = execFileSync("powershell", [
    "-NoProfile", "-ExecutionPolicy", "Bypass",
    "-File", path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1"),
    "-Name", name
  ], { encoding: "utf8" });
  const value = String(output).trim();
  if (!value) throw new Error(`${name} is not available in the local credential store`);
  return value;
}

async function api(baseUrl, apiKey, method, route) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1${route}`, {
    method,
    headers: { "X-N8N-API-KEY": apiKey, "Content-Type": "application/json", Accept: "application/json" }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${route} failed: HTTP ${response.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** The manifest pins the children's ids and the parent's name, so the parent is found by name when no id is pinned. */
async function findWorkflow(baseUrl, apiKey, name) {
  let cursor = null;
  let found = null;
  do {
    const query = `/workflows?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const page = await api(baseUrl, apiKey, "GET", query);
    for (const workflow of (page && page.data) || []) if (workflow.name === name) found = workflow;
    cursor = page && page.nextCursor ? page.nextCursor : null;
  } while (cursor && !found);
  if (!found) throw new Error(`the deployed parent ${JSON.stringify(name)} was not found by name`);
  return found;
}

/**
 * LEG 3 - one bounded call to the deployed pair, so the boundary above is the deployment answering rather than a
 * claim about it. The parent is activated for the call and deactivated afterwards; no workflow is created or edited,
 * and the candidate claim is left refused.
 */
async function liveLeg(fixture) {
  const baseUrl = secret("N8N_BASE_URL");
  const apiKey = secret("N8N_API_KEY");
  const token = secret("USD_L1_WEBHOOK_TOKEN");
  const manifest = readJson(MANIFEST);
  const parentId = manifest.parent.workflow_id || (await findWorkflow(baseUrl, apiKey, manifest.parent.name)).id;
  const webhookPath = manifest.parent.webhook_path || "usd-l1-paired-controller";
  const webhook = `${baseUrl.replace(/\/$/, "")}/webhook/${webhookPath}`;
  const body = { dates: [MORNING], models: [MODEL], tests: PATH_TESTS, dataset_url: fixture.dataset_url };
  const record = { parent_workflow_id: parentId, webhook: webhookPath, request: body, activated: false, deactivated: false };
  try {
    await api(baseUrl, apiKey, "POST", `/workflows/${parentId}/activate`);
    record.activated = true;
    let response = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json", [HEADER_NAME]: token },
        body: JSON.stringify(body)
      });
      if (response.status !== 404) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    const text = await response.text();
    if (!response.ok) throw new Error(`webhook HTTP ${response.status}: ${text.slice(0, 400)}`);
    const parsed = JSON.parse(text);
    const answer = Array.isArray(parsed) ? parsed[0] : parsed;
    const modelAnswer = answer && answer.models ? answer.models[MODEL] : null;
    const decision = modelAnswer ? modelAnswer.decision : null;
    const states = ((decision && decision.tests && decision.tests.states) || []).map((state) => [state.id, state.state]);
    const answerText = JSON.stringify(answer);
    // The build identity travels with the answer: the child returns it at the top of its own payload, and the parent's
    // combine keeps it beside the model entry.
    const code =
      (answer && answer.identity && answer.identity.code) ||
      (modelAnswer && modelAnswer.identity && modelAnswer.identity.code) ||
      (modelAnswer && modelAnswer.bundle_sha256 ? { bundle_sha256: modelAnswer.bundle_sha256 } : null) ||
      (decision && decision.identity && decision.identity.code ? decision.identity.code : null);
    const observed = {
      parent_execution: answer && answer.n8n ? answer.n8n.execution_id : null,
      parent_execution_url: answer && answer.n8n ? answer.n8n.execution_url : null,
      child_execution: modelAnswer ? modelAnswer.execution_id : null,
      bundle_sha256: code ? code.bundle_sha256 : null,
      date: answer && answer.date ? answer.date : null,
      status: decision ? decision.status : null,
      direction: decision && decision.call ? decision.call.direction : null,
      conviction: decision && decision.call ? decision.call.conviction : null,
      states,
      trade_paths: Boolean(decision && decision.tests && decision.tests.trade_paths),
      carries_account: ["closing_equity", "net_account", "account_currency"].some((key) => answerText.includes(key))
    };
    return Object.assign(record, observed, {
      checks: [
        {
          id: "the_deployed_pair_answered_the_synthetic_morning",
          ok: Boolean(decision) && observed.date === MORNING,
          detail: `${observed.date || "no date"} ${observed.status || "no decision"}`
        },
        {
          id: "the_deployed_bundle_is_the_committed_bundle",
          ok: observed.bundle_sha256 === manifest.bundle_sha256,
          detail: `${observed.bundle_sha256} vs ${manifest.bundle_sha256}`
        },
        {
          id: "the_deployed_pair_reports_the_path_state_and_walks_nothing",
          ok: states.length === PATH_TESTS.length && observed.trade_paths === false,
          detail:
            states.map(([id, state]) => `${id}=${state}`).join(", ") +
            (observed.trade_paths ? " (returned a trade_paths block)" : " (no trade_paths block)")
        },
        {
          id: "the_deployed_pair_carries_no_account",
          ok: observed.carries_account === false,
          detail: observed.carries_account
            ? "the answer carried a monetary field"
            : "no closing_equity, net_account or account_currency in the answer"
        }
      ]
    });
  } finally {
    if (record.activated) {
      await api(baseUrl, apiKey, "POST", `/workflows/${parentId}/deactivate`);
      record.deactivated = true;
    }
  }
}

/** One verdict over every check the run made, with the legs that were not run named rather than omitted. */
function judge(legs) {
  const checks = legs.flatMap((leg) => (leg && leg.checks) || []);
  const failed = checks.filter((check) => !check.ok);
  return { checks: checks.length, failed: failed.map((check) => check.id), verdict: failed.length === 0 ? "pass" : "fail" };
}

async function main() {
  const fixture = fixtureLeg();
  const evidence = {
    schema_version: "usd-l1-changed-paths-verification-v1",
    captured_at_utc: new Date().toISOString(),
    question:
      "The engine gained trade simulation, currency conversion and a period account carry. Does the deployed execution " +
      "route support them, or do they execute somewhere else?",
    answer:
      "They execute somewhere else, and both halves are shown: the checkout walks both frozen path rules, converts each " +
      "trade at its morning's declared rate and carries the balance (leg 1, every figure re-derived from prices and " +
      "rates); the deployed Cloud runtime reports the path state and returns no execution, no account and no currency " +
      "(leg 2, and leg 3 when --live), because the simulation and the accounting are not part of the bundle.",
    fixture: {
      path: fixture.path,
      sha256: fixture.sha256,
      committed: fixture.committed,
      matches_derivation: fixture.matches,
      dataset_url: fixture.dataset_url
    },
    legs: []
  };
  if (!fixture.matches && !WRITE_FIXTURE) {
    evidence.legs.push({
      leg: "fixture",
      checks: [
        {
          id: "the_committed_synthetic_morning_is_what_this_checkout_derives",
          ok: false,
          detail: `${fixture.path} is stale; regenerate with --write-fixture`
        }
      ]
    });
  }
  evidence.legs.push(Object.assign({ leg: "local" }, localLeg()));
  evidence.legs.push(Object.assign({ leg: "bundle" }, bundleLeg(fixture)));
  if (LIVE) {
    try {
      evidence.legs.push(Object.assign({ leg: "live" }, await liveLeg(fixture)));
    } catch (error) {
      evidence.legs.push({
        leg: "live",
        error: error.message,
        checks: [{ id: "the_deployed_pair_answered", ok: false, detail: error.message }]
      });
    }
  } else {
    evidence.legs.push({ leg: "live", skipped: true, note: "run with --live to spend one bounded execution on the deployed pair" });
  }
  Object.assign(evidence, judge(evidence.legs));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2) + "\n", "utf8");
  const local = evidence.legs.find((leg) => leg.leg === "local") || {};
  const bundle = evidence.legs.find((leg) => leg.leg === "bundle") || {};
  const live = evidence.legs.find((leg) => leg.leg === "live") || {};
  console.log(JSON.stringify({
    verdict: evidence.verdict,
    checks: evidence.checks,
    failed: evidence.failed,
    out: rel(OUT),
    local_closing: local.closing,
    deployed_trade_paths: bundle.deployed_execution ? bundle.deployed_execution.trade_paths : null,
    live: live.skipped ? "skipped" : { parent_execution: live.parent_execution, deactivated: live.deactivated }
  }, null, 2));
  return evidence.verdict === "pass" ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
    process.exitCode = 2;
  });
}

module.exports = { syntheticDataset, fixtureLeg, localLeg, bundleLeg, liveLeg, judge, near, RAW_URL, MORNING, MODEL, PATH_TESTS };
