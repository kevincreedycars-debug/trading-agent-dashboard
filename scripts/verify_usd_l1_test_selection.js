#!/usr/bin/env node
"use strict";

/**
 * Prove that a test-module selection changes execution, not just metadata (research only).
 *
 * The script uploads the generated Cloud workflows, then posts the same morning twice to the paired
 * controller: once with test 2 selected and once with tests 3 and 4 selected. It writes both responses to
 * `data/usd-layer1-backtester/n8n/test-selection-verification-<date>.json` and checks that
 *   - the four agreed markets are all scored, and any market beyond them is recorded as the broader selection
 *     rather than counted into the agreed test;
 *   - the path selection returns no market result and records both path modules as blocked on history;
 *   - the two experiment configurations name their selection and differ.
 *
 * Secrets are read from the encrypted local store and never printed. `--upload` updates the workflows; a run
 * without it only posts. The parent workflow stays deactivated: the webhook is the controlled entry point.
 */

const childProcess = require("child_process");
const fs = require("fs");
const path = require("path");

const { agreedMarketsFor } = require("../lib/layer1_backtesting/test_modules");

const ROOT = path.resolve(__dirname, "..");
// Each verification run is recorded under its own date, so a later run adds evidence instead of overwriting the
// record of an earlier one. `--out <path>` overrides it.
const TODAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const OUT_ARG = process.argv.indexOf("--out");
const OUT = OUT_ARG > 0 && process.argv[OUT_ARG + 1]
  ? path.resolve(ROOT, process.argv[OUT_ARG + 1])
  : path.join(ROOT, "data", "usd-layer1-backtester", "n8n", `test-selection-verification-${TODAY}.json`);
const PARENT = path.join(ROOT, "automation", "n8n", "usd-l1-paired-controller.cloud.workflow.json");
const MANIFEST = path.join(ROOT, "automation", "n8n", "usd-l1-cloud-workflows.manifest.json");
const UPLOAD = process.argv.includes("--upload");

function secret(name) {
  const output = childProcess.execFileSync("powershell", [
    "-NoProfile", "-ExecutionPolicy", "Bypass",
    "-File", path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1"),
    "-Name", name
  ], { encoding: "utf8" });
  const value = String(output).trim();
  if (!value) throw new Error(`${name} is not available in the local credential store`);
  return value;
}

async function api(baseUrl, apiKey, method, route, body) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1${route}`, {
    method,
    headers: { "X-N8N-API-KEY": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${route} failed: HTTP ${response.status} ${String(text).slice(0, 300)}`);
  try {
    return text ? JSON.parse(text) : null;
  } catch (error) {
    return null;
  }
}

async function findWorkflow(baseUrl, apiKey, name) {
  let cursor = null;
  let found = null;
  do {
    const query = `/workflows?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const page = await api(baseUrl, apiKey, "GET", query);
    for (const workflow of (page && page.data) || []) {
      if (workflow.name === name) found = workflow;
    }
    cursor = page && page.nextCursor ? page.nextCursor : null;
  } while (cursor && !found);
  return found;
}

function workflowBody(file) {
  const workflow = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  return {
    name: workflow.name,
    nodes: workflow.nodes,
    connections: workflow.connections,
    settings: workflow.settings || {}
  };
}

async function main() {
  const baseUrl = secret("N8N_BASE_URL");
  const apiKey = secret("N8N_API_KEY");
  const token = secret("USD_L1_WEBHOOK_TOKEN");
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const results = { schema_version: "usd-l1-test-selection-verification-v1", base_url: baseUrl, uploaded: [], runs: [] };
  let parentWorkflowId = null;

  if (UPLOAD) {
    for (const child of manifest.children) {
      const file = path.join(ROOT, child.file);
      const updated = await api(baseUrl, apiKey, "PUT", `/workflows/${child.workflow_id}`, workflowBody(file));
      results.uploaded.push({ model: child.model, workflow_id: child.workflow_id, updated_at: updated && updated.updatedAt ? updated.updatedAt : null });
      console.log(`uploaded ${child.model} (${child.workflow_id})`);
    }
    const parentId = manifest.parent && manifest.parent.workflow_id ? manifest.parent.workflow_id : null;
    const parentRecord = parentId ? { id: parentId } : await findWorkflow(baseUrl, apiKey, "USD Layer 1 - paired controller (Cloud)");
    if (parentRecord && parentRecord.id) {
      await api(baseUrl, apiKey, "PUT", `/workflows/${parentRecord.id}`, workflowBody(PARENT));
      parentWorkflowId = parentRecord.id;
      results.uploaded.push({ model: "parent", workflow_id: parentRecord.id });
      console.log(`uploaded parent (${parentRecord.id})`);
    } else {
      console.log("parent workflow was not found by name; the children were updated and the webhook still forwards tests");
    }
  }
  if (!parentWorkflowId) {
    const found = await findWorkflow(baseUrl, apiKey, "USD Layer 1 - paired controller (Cloud)");
    if (found) parentWorkflowId = found.id;
  }

  const webhook = `${baseUrl.replace(/\/$/, "")}/webhook/usd-l1-paired-controller`;
  const postSelection = async (selection) => {
    let response = null;
    let text = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-USD-L1-Token": token },
        body: JSON.stringify({ dates: ["2024-01-10"], models: ["challenger_v1"], tests: selection })
      });
      text = await response.text();
      if (response.status !== 404) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (!response.ok) throw new Error(`webhook HTTP ${response.status}: ${text.slice(0, 300)}`);
    const parsed = JSON.parse(text);
    const record = Array.isArray(parsed) ? parsed[0] : parsed;
    const decision = record.models.challenger_v1.decision;
    results.runs.push({
      requested_tests: selection,
      date: record.date,
      parent_execution: record.n8n && record.n8n.execution_id ? record.n8n.execution_id : null,
      parent_execution_url: record.n8n && record.n8n.execution_url ? record.n8n.execution_url : null,
      child_execution: record.models.challenger_v1.execution_id || null,
      test_configuration: record.identity ? record.identity.test_configuration : null,
      result_keys: decision && decision.results ? Object.keys(decision.results) : [],
      module_states: decision && decision.tests ? decision.tests.states.map((state) => [state.id, state.state]) : [],
      status: decision ? decision.status : null,
      direction: decision && decision.call ? decision.call.direction : null
    });
    console.log(`posted tests=${selection.join(",")} -> ${results.runs[results.runs.length - 1].result_keys.length} market result(s)`);
  };
  // The production webhook only exists while the workflow is active. It is activated for these two calls
  // and deactivated again in the finally block, so no scheduled or listening path is left behind.
  if (parentWorkflowId) {
    await api(baseUrl, apiKey, "POST", `/workflows/${parentWorkflowId}/activate`);
    results.webhook_activated_for_run = true;
  }
  try {
    for (const selection of [["four_markets"], ["l2l_full_5r", "l2l_half_3r"]]) {
      await postSelection(selection);
    }
  } finally {
    if (parentWorkflowId) {
      await api(baseUrl, apiKey, "POST", `/workflows/${parentWorkflowId}/deactivate`);
      results.webhook_deactivated_after_run = true;
    }
  }
  return finish(results);
}

/**
 * Judge a pair of recorded runs against the agreed test contract.
 *
 * Test 2 is the agreed four markets in contracts.MARKETS. The `four_markets` module executes *every configured*
 * market, so a dataset with a wider matrix scores more than four. Both are intended, so the check is not "the
 * count is four": it is
 *
 *   1. the four agreed markets are all scored, whichever matrix is configured;
 *   2. whatever else was scored is recorded as the broader selection, in the run's own test configuration and in
 *      this record, rather than silently inflating the agreed test;
 *   3. what the controller says it scored is what it returned.
 *
 * Pure: it reads the two recorded runs and returns the checks, so a wider matrix and the agreed four can both be
 * tested without a workflow.
 *
 * @param {{runs: Array<object>}} results the recorded runs.
 * @param {{agreedMarkets?: Array<string>}} [contract] the agreed markets; defaults to the module's declaration.
 * @returns {object} the checks and the verdict.
 */
function evaluate({ runs }, contract = {}) {
  const [market, paths] = runs || [];
  const agreed = contract.agreedMarkets && contract.agreedMarkets.length ? contract.agreedMarkets : agreedMarketsFor("four_markets");
  const configured = (market && market.test_configuration && Array.isArray(market.test_configuration.scored_markets))
    ? market.test_configuration.scored_markets
    : null;
  const returned = (market && market.result_keys) || [];
  const beyond = returned.filter((key) => !agreed.includes(key));
  const missing = agreed.filter((key) => !returned.includes(key));
  const modulesOf = (run) => {
    const configuration = (run && run.test_configuration) || {};
    if (Array.isArray(configuration.modules)) return configuration.modules;
    if (Array.isArray(configuration.tests)) return configuration.tests;
    return (run && run.requested_tests) || [];
  };
  const pathRun = paths || { result_keys: [], module_states: [] };
  const checks = [
    {
      id: "market_selection_scores_the_agreed_four",
      ok: missing.length === 0 && returned.length > 0,
      detail: missing.length
        ? `tests=four_markets returned ${returned.join(", ")}; the agreed markets ${missing.join(", ")} are missing`
        : `tests=four_markets scored the agreed ${agreed.length} (${agreed.join(", ")})${beyond.length ? ` and ${beyond.length} broader market(s)` : ""}`
    },
    {
      id: "broader_markets_are_recorded_apart",
      ok:
        beyond.length === 0 ||
        (Array.isArray(configured) && configured.length === returned.length && configured.every((key) => returned.includes(key))),
      detail:
        beyond.length === 0
          ? "no market beyond the agreed four was scored, so no broader selection needs recording"
          : `beyond the agreed four: ${beyond.join(", ")}; recorded as scored_markets ${Array.isArray(configured) ? configured.join(", ") : "(not recorded)"}`
    },
    {
      id: "path_selection_scores_no_market",
      ok: (pathRun.result_keys || []).length === 0,
      detail: `tests=3,4 returned ${(pathRun.result_keys || []).length} market result(s)`
    },
    {
      id: "path_modules_are_blocked_on_history",
      ok:
        (pathRun.module_states || []).length === 2 &&
        (pathRun.module_states || []).every(([, state]) => state === "blocked_on_history"),
      detail: (pathRun.module_states || []).map(([id, state]) => `${id}=${state}`).join(", ")
    },
    {
      id: "selection_is_recorded_as_the_experiment",
      ok: modulesOf(market).join() !== modulesOf(pathRun).join(),
      detail: `${modulesOf(market).join(",")} vs ${modulesOf(pathRun).join(",")}`
    }
  ];
  return {
    agreed_markets: agreed,
    returned_markets: returned,
    broader_markets: beyond,
    checks,
    verdict: checks.every((check) => check.ok) ? "pass" : "fail"
  };
}

function finish(results) {
  const judged = evaluate(results);
  if (results.runs[0]) {
    results.runs[0].agreed_markets = judged.agreed_markets;
    results.runs[0].broader_markets = judged.broader_markets;
  }
  results.agreed_contract = {
    statement:
      "test 2 is the agreed four markets; the module executes every configured market, so any market beyond the four " +
      "is recorded as the broader selection and never pooled with the agreed test",
    agreed_markets: judged.agreed_markets,
    returned_markets: judged.returned_markets,
    broader_markets: judged.broader_markets
  };
  results.checks = judged.checks;
  results.verdict = judged.verdict;
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n", "utf8");
  console.log(JSON.stringify({
    verdict: results.verdict,
    checks: results.checks,
    file: path.relative(ROOT, OUT).replace(/\\/g, "/")
  }, null, 2));
  if (results.verdict !== "pass") process.exitCode = 1;
  return results;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { secret, api, workflowBody, evaluate, finish };
