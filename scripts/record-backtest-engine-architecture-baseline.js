#!/usr/bin/env node
/**
 * Record the source baseline the architecture document describes.
 *
 *   node scripts/record-backtest-engine-architecture-baseline.js
 *   node scripts/record-backtest-engine-architecture-baseline.js --live-url <url> --out <file>
 *
 * Writes docs/backtester-architecture/evidence/baseline.json. Nothing here is typed by
 * hand: the commit, the live responses, the published run count, the manifest's bundle pin
 * and the deployed bundle observed in the committed capture are all read at run time, so a
 * reader can re-run this and compare field by field instead of trusting a sentence.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const https = require("node:https");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_OUT = path.join(REPO_ROOT, "docs", "backtester-architecture", "evidence", "baseline.json");
const DEFAULT_LIVE = "https://kevincreedycars-debug.github.io/trading-agent-dashboard/";

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] || null;
}

function git(args) {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(`${url} answered ${response.statusCode}`));
          return;
        }
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const body = Buffer.concat(chunks);
          resolve({ status: response.statusCode, bytes: body.length, sha256: sha256(body), body });
        });
      })
      .on("error", reject);
  });
}

async function main() {
  const out = path.resolve(argValue("--out") || DEFAULT_OUT);
  const live = (argValue("--live-url") || DEFAULT_LIVE).replace(/\/?$/, "/");
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "automation/n8n/usd-l1-cloud-workflows.manifest.json"), "utf8"));
  const deployed = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "data/usd-layer1-backtester/n8n/cloud-deployed-source-20261210.json"), "utf8")
  );
  const indexFile = path.join(REPO_ROOT, "data", "usd-layer1-backtester", "engine-runs", "index.json");
  const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));

  const page = await fetchUrl(`${live}backtest-engine-v2.html`);
  const liveIndex = await fetchUrl(`${live}data/usd-layer1-backtester/engine-runs/index.json`);
  const liveJourney = await fetchUrl(`${live}data/usd-layer1-backtester/engine-runs/journey.json`);
  const parsedLiveIndex = JSON.parse(liveIndex.body.toString("utf8"));

  const baseline = {
    schema_version: "backtest-engine-architecture-baseline-v1",
    recorded_at_utc: new Date().toISOString(),
    recorded_on: { node: process.version, platform: process.platform },
    source: {
      head: git(["rev-parse", "HEAD"]),
      origin_main: git(["rev-parse", "origin/main"]),
      head_date: git(["log", "-1", "--date=iso-strict", "--pretty=%ad"]),
      head_subject: git(["log", "-1", "--pretty=%s"]),
      branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
      in_sync_with_origin_main: git(["rev-parse", "HEAD"]) === git(["rev-parse", "origin/main"])
    },
    live: {
      base_url: live,
      page: { status: page.status, bytes: page.bytes, sha256: page.sha256 },
      index: { status: liveIndex.status, runs: parsedLiveIndex.runs.length, run_ids: parsedLiveIndex.runs.map((run) => run.run_id) },
      journey: { status: liveJourney.status, bytes: liveJourney.bytes }
    },
    committed_index: {
      path: path.relative(REPO_ROOT, indexFile).split(path.sep).join("/"),
      runs: index.runs.length,
      run_ids: index.runs.map((run) => run.run_id),
      matches_live: JSON.stringify(index.runs.map((run) => run.run_id)) === JSON.stringify(parsedLiveIndex.runs.map((run) => run.run_id))
    },
    bundles: {
      repository_manifest_pin: manifest.bundle_sha256,
      repository_bundle_version: manifest.bundle_version,
      observed_deployed: deployed.children[0].deployed_bundle_sha256,
      observed_deployed_parent: deployed.parent.workflow_id,
      observed_deployed_children: deployed.children.map((child) => ({ model: child.model, workflow_id: child.workflow_id, active: child.active })),
      observed_at_utc: deployed.captured_at_utc,
      base_url: deployed.base_url,
      deployed_equals_manifest: deployed.children[0].deployed_bundle_sha256 === manifest.bundle_sha256
    },
    published_run_sources: index.runs.map((run) => ({
      run_id: run.run_id,
      asset_key: run.asset_key,
      source_kind: run.source && run.source.kind,
      dispatch_run_id: (run.source && run.source.run_id) || null,
      published_at_utc: run.published_at_utc
    }))
  };

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(baseline, null, 2) + "\n", "utf8");
  process.stdout.write(JSON.stringify({
    ok: true,
    out: path.relative(REPO_ROOT, out).split(path.sep).join("/"),
    head: baseline.source.head,
    live_runs: baseline.live.index.runs.length,
    deployed_equals_manifest: baseline.bundles.deployed_equals_manifest
  }, null, 2) + "\n");
}

main().catch((error) => {
  process.stderr.write(`${(error && error.stack) || error}\n`);
  process.exitCode = 1;
});
