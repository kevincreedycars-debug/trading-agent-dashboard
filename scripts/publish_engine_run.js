#!/usr/bin/env node
"use strict";

/**
 * Publish one Layer 1 engine run as the artefacts a static page can read (research only).
 *
 *   node scripts/publish_engine_run.js --asset usd-tape-demo
 *   node scripts/publish_engine_run.js --asset usd-engine-demo --tests four_markets --check
 *
 * The published page is served by GitHub Pages, which runs no Node and answers no `/api/engine`, so the page
 * cannot execute a run itself. What it can do is read what an authenticated execution left behind. This script
 * is the producer half of that route, and it deliberately adds no engine logic of its own:
 *
 *   - the run is `backtester/scripts/run_l1_engine.js` with `--run-dir <tmp> --save`, the same command a person
 *     runs at a terminal, so the record is the engine's own;
 *   - the reopen is `--open` and the analysis is `--analyse` over that same saved file, so neither is a second
 *     opinion computed here;
 *   - this file's only decisions are where the three documents are written, what the index entry says, and that
 *     no machine path from the machine that ran it survives into a published file.
 *
 * What is written, under `data/usd-layer1-backtester/engine-runs/`:
 *
 *   index.json              one entry per published run, newest first, keyed by `run_id`
 *   <run_id>/record.json    the run record `store.saveRunRecord` wrote
 *   <run_id>/reopen.json    `--open` over that record: identity recomputed, completeness stated
 *   <run_id>/analysis.json  `--analyse` over that record: counts reconciled against its own summary
 *
 * `--check` recomputes the declaration and compares it with what is committed, so a stale published run fails a
 * test rather than being read as today's answer. Exit 0 on success, 1 on a stale comparison, 2 on a refusal or a
 * bad argument.
 *
 * **Eligibility is enforced before anything is written** (`publicationProblems`). A record may be published only if
 * the engine's own labels say the run and its dataset are synthetic, the dataset it read is a committed fixture
 * under `backtester/fixtures/`, the record withholds publication (`scoring.published === false`), the record carries
 * no candle series, and the write lands under this route's own directory or a temporary one. An eligible run is a
 * *demonstration*; a research record - licensed data, a real tape, any dataset outside the fixtures - is refused
 * here, not merely discouraged by a label. `--record <file>` re-runs the same gate over an already saved record, so
 * the refusal is testable end to end rather than only in unit form.
 *
 * Nothing here publishes a verdict or a result: every record carries `labels.published: false`, every asset this
 * script can publish is a labelled synthetic fixture, and a run of one is a demonstration of the machinery. It reads
 * no network, no broker and no account.
 */

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "backtester", "scripts", "run_l1_engine.js");
const DEFAULT_OUT = path.join("data", "usd-layer1-backtester", "engine-runs");
/** The only tree a publishable dataset may come from: committed fixtures, never a tape under `backtester/tmp/`. */
const ELIGIBLE_DATASET_DIR = "backtester/fixtures";
const INDEX_FILE = "index.json";
const INDEX_VERSION = "layer1-engine-published-runs-v1";
const FILES = { record: "record.json", reopen: "reopen.json", analysis: "analysis.json" };
/** The workflow that runs this script on a dispatch, so an index entry can name the execution that made it. */
const WORKFLOW_FILE = ".github/workflows/engine-run.yml";

const VALUE_FLAGS = new Set(["asset", "dataset", "tests", "validation", "dates", "from", "to", "abort-after", "out", "record"]);
/** Flags that select a run; they cannot be combined with `--record`, which names a run that already happened. */
const RUN_FLAGS = ["dataset", "tests", "validation", "dates", "from", "to", "abortAfter"];

class BadArgument extends Error {}

/** A refusal to publish, carrying every reason rather than only the first one. */
class PublicationRefused extends Error {
  constructor(problems) {
    super(problems.map((problem) => problem.problem).join("; "));
    this.problems = problems;
  }
}

function parseArgs(argv) {
  const options = {
    asset: null,
    dataset: null,
    tests: null,
    validation: null,
    dates: null,
    from: null,
    to: null,
    abortAfter: null,
    out: DEFAULT_OUT,
    record: null,
    check: false
  };
  for (let index = 2; index < argv.length; index += 1) {
    const raw = argv[index];
    if (raw === "--check") {
      options.check = true;
      continue;
    }
    if (raw === "--help" || raw === "-h") {
      options.help = true;
      continue;
    }
    if (!raw.startsWith("--")) throw new BadArgument(`unexpected argument ${JSON.stringify(raw)}`);
    const name = raw.slice(2);
    if (!VALUE_FLAGS.has(name)) throw new BadArgument(`unknown option ${raw}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new BadArgument(`${raw} needs a value`);
    index += 1;
    if (name === "abort-after") options.abortAfter = value;
    else options[name] = value;
  }
  if (!options.help && !options.asset && !options.record) {
    throw new BadArgument("--asset is required; nothing is defaulted to a guess (or --record to publish a saved one)");
  }
  if (options.record) {
    const conflicting = RUN_FLAGS.filter((name) => options[name]);
    if (conflicting.length) {
      throw new BadArgument(`--record publishes a run that already happened, so ${conflicting.map((name) => `--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`).join(", ")} cannot be combined with it`);
    }
    options.record = path.resolve(ROOT, options.record);
  }
  options.out = path.resolve(ROOT, options.out);
  options.publishedDir = path.resolve(ROOT, DEFAULT_OUT);
  return options;
}

/** One command line, its one JSON document. A refusal is rethrown with the engine's own words. */
function runCli(args) {
  let stdout = "";
  try {
    stdout = execFileSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  } catch (error) {
    const printed = [error.stdout, error.stderr].filter(Boolean).join("\n").trim();
    const failure = new Error(printed || error.message);
    failure.cli = printed;
    throw failure;
  }
  try {
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(`the engine did not print one JSON document: ${stdout.slice(0, 300)}`);
  }
}

/** The declaration, in the engine's own flags. */
function cliArgs(options) {
  const args = ["--asset", options.asset];
  if (options.dataset) args.push("--dataset", options.dataset);
  if (options.tests) args.push("--tests", options.tests);
  if (options.validation) args.push("--validation", options.validation);
  if (options.dates) args.push("--dates", options.dates);
  if (options.from) args.push("--from", options.from);
  if (options.to) args.push("--to", options.to);
  if (options.abortAfter) args.push("--abort-after", options.abortAfter);
  return args;
}

/** Every form of a machine path that could reach a published file, so none of them does. */
function machinePaths(tmp) {
  const pairs = [];
  for (const absolute of [ROOT, tmp]) {
    const replacement = absolute === ROOT ? "." : "<published>";
    const forms = [absolute, absolute.split(path.sep).join("/"), absolute.split(path.sep).join("\\")];
    // The separator *after* a machine path is part of what is written, so it is normalised with the prefix rather
    // than left as whatever the publishing operating system used: a document published on Windows and re-derived on
    // Linux (or the reverse) must read the same, and `<published>\<run>.json` did not.
    for (const form of forms) {
      const trailing = `${form}${path.sep}`;
      if (!pairs.some(([from]) => from === trailing)) pairs.push([trailing, `${replacement}/`]);
    }
    for (const form of forms) {
      if (!pairs.some(([from]) => from === form)) pairs.push([form, replacement]);
    }
  }
  return pairs;
}

function scrub(value, pairs) {
  if (typeof value === "string") {
    let text = value;
    for (const [from, to] of pairs) if (from && text.includes(from)) text = text.split(from).join(to);
    return text;
  }
  if (Array.isArray(value)) return value.map((entry) => scrub(entry, pairs));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) out[key] = scrub(entry, pairs);
    return out;
  }
  return value;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** True when any array in the document is a candle series, which is tape rather than a summary. */
function carriesCandles(value) {
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((entry) => entry && typeof entry === "object" && "open" in entry && "high" in entry && "low" in entry)) {
      return true;
    }
    return value.some((entry) => carriesCandles(entry));
  }
  if (value && typeof value === "object") return Object.values(value).some((entry) => carriesCandles(entry));
  return false;
}

/**
 * Whether a record may be published at all, decided from the record's own declarations and nothing else.
 *
 * The published page is a public surface, so the test is deliberately about what the engine already states: the run
 * and its dataset must be labelled synthetic, the dataset must be a committed fixture, the record must withhold
 * publication itself, and the record must not carry a tape. A research record - licensed prices, a real ladder, any
 * dataset under a tape directory - fails here whatever its labels say elsewhere.
 *
 * `root` is the checkout the rule reads its tree from. It is a parameter only so a test can ask what the rule says
 * about a checkout that sits inside the operating system's temporary directory (a CI container, or a verification
 * worktree under `%TEMP%`); every caller passes the module's own ROOT.
 *
 * @returns {Array<{code: string, problem: string}>} every reason it may not be published; empty when it may.
 */
function publicationProblems(record, { out, publishedDir = path.resolve(ROOT, DEFAULT_OUT), root = ROOT } = {}) {
  const problems = [];
  const identity = (record && record.identity) || {};
  const dataset = identity.dataset || {};
  const backtest = identity.backtest || {};
  const labels = (record && record.labels) || {};
  const scoring = (identity.configuration && identity.configuration.scoring) || null;
  const refuse = (code, problem) => problems.push({ code, problem });

  if (labels.synthetic !== true) {
    refuse("not_synthetic", "labels.synthetic is not true: only a run the engine labels synthetic may be published");
  }
  if (backtest.synthetic !== true || backtest.production === true) {
    refuse(
      "backtest_not_synthetic",
      `the backtest is ${backtest.production === true ? "declared production" : "not declared synthetic"} ` +
        `(backtest.synthetic=${JSON.stringify(backtest.synthetic)}, backtest.production=${JSON.stringify(backtest.production)})`
    );
  }
  if (dataset.synthetic !== true) {
    refuse("dataset_not_synthetic", `the dataset is not declared synthetic (dataset.synthetic=${JSON.stringify(dataset.synthetic)})`);
  }
  const declared = String(dataset.path || "");
  const normalised = declared.split("\\").join("/");
  if (!normalised || path.isAbsolute(declared) || !normalised.startsWith(`${ELIGIBLE_DATASET_DIR}/`)) {
    refuse(
      "dataset_not_a_committed_fixture",
      `the dataset ${declared || "(none)"} is not under ${ELIGIBLE_DATASET_DIR}/: a tape, a licensed series or a file ` +
        "outside the committed fixtures has no public publication"
    );
  }
  if (!scoring || scoring.published !== false) {
    refuse(
      "publication_not_withheld",
      `the record does not carry scoring.published === false (${scoring ? JSON.stringify(scoring.published) : "no scoring block"})`
    );
  }
  if (carriesCandles(record)) {
    refuse("record_carries_candles", "the record carries a candle series: a tape is not a published summary");
  }
  if (out !== undefined && out !== null) {
    // "A temporary directory" means a directory where a run is thrown away, which is why it is allowed. It cannot mean
    // "anywhere under os.tmpdir()", because a checkout may itself live there - a CI container builds under it, and so
    // does a verification worktree under %TEMP% - and that would exempt the repository's own docs, fixtures and every
    // sibling directory from the rule this gate exists to enforce. The tree is therefore decided first: inside the
    // checkout, only the published directory may be written; outside it, the published directory and a temporary
    // directory are both allowed.
    const target = path.resolve(out);
    const tmp = path.resolve(os.tmpdir());
    const insideTree = isInside(root, target);
    if (!isInside(publishedDir, target) && (insideTree || !isInside(tmp, target))) {
      refuse(
        "out_of_tree",
        `${target} is neither under the published directory ${publishedDir} nor a temporary directory outside the ` +
          "checkout: this route writes only where GitHub Pages serves or where a run is thrown away"
      );
    }
  }
  return problems;
}

/** Where this publication came from, so a reader can open the execution rather than trust the claim. */
function source() {
  const env = process.env;
  if (env.GITHUB_ACTIONS !== "true" || !env.GITHUB_RUN_ID) {
    return { kind: "local", note: "produced by a person running scripts/publish_engine_run.js; no hosted execution is claimed" };
  }
  const server = env.GITHUB_SERVER_URL || "https://github.com";
  const repository = env.GITHUB_REPOSITORY || "";
  return {
    kind: "dispatch",
    workflow: env.GITHUB_WORKFLOW || null,
    workflow_file: WORKFLOW_FILE,
    run_id: env.GITHUB_RUN_ID,
    run_attempt: env.GITHUB_RUN_ATTEMPT || null,
    repository: repository || null,
    url: repository ? `${server}/${repository}/actions/runs/${env.GITHUB_RUN_ID}` : null
  };
}

/** The record's own account, summarised for the index. Nothing is recomputed: the numbers are the record's. */
function accountSummary(record) {
  const accounting = record && record.accounting ? record.accounting : null;
  if (!accounting) return null;
  return {
    currency: accounting.currency || null,
    cost_model: accounting.cost_model ? accounting.cost_model.id : null,
    modules: (accounting.modules || []).map((module) => ({
      module: module.module,
      closing_equity: module.closing_equity === undefined ? null : module.closing_equity,
      monetary_refused: module.monetary_refused === true
    }))
  };
}

function entryFor({ record, reopen, analysis, files, outDir, assetKey }) {
  const relative = (file) => path.relative(outDir, file).split(path.sep).join("/");
  const configuration = record.identity.configuration || {};
  return {
    run_id: record.run_id,
    asset: record.identity.asset,
    asset_key: assetKey || null,
    backtest: record.identity.backtest,
    model: record.identity.model,
    dataset: { key: record.identity.dataset.path, digest: record.identity.dataset.digest },
    tests: configuration.test_modules || [],
    validation: configuration.validation_mode || null,
    scoring: configuration.scoring || null,
    period: record.identity.period,
    state: record.state,
    progress: record.progress,
    labels: record.labels,
    summary: reopen ? reopen.summary : null,
    accounting: accountSummary(record),
    artifacts: {
      record: relative(files.record),
      reopen: relative(files.reopen),
      analysis: relative(files.analysis)
    },
    reopen: reopen ? reopen.reopen : null,
    analysis: analysis
      ? { reconciliation_matches: analysis.reconciliation.matches, sessions_recorded: analysis.sessions.recorded }
      : null
  };
}

/** Publish, or recompute and compare when `options.check`. */
function publish(options) {
  const outDir = options.out;
  const publishedDir = options.publishedDir || path.resolve(ROOT, DEFAULT_OUT);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "engine-publish-"));
  try {
    const report = options.record
      ? { asset_key: options.asset || null, declaration: null }
      : runCli(cliArgs(options).concat(["--run-dir", tmp, "--save"]));
    let recordFile;
    if (options.record) {
      if (!fs.existsSync(options.record)) throw new Error(`no saved record at ${options.record}`);
      recordFile = options.record;
    } else {
      const saved = fs.readdirSync(tmp).filter((name) => name.endsWith(".json"));
      if (saved.length !== 1) {
        throw new Error(`expected one saved record, found ${saved.length ? saved.join(", ") : "none"}`);
      }
      recordFile = path.join(tmp, saved[0]);
    }
    const record = readJson(recordFile);
    // Before a single document is written, and before the reopen and the analysis are asked for.
    const problems = publicationProblems(record, { out: outDir, publishedDir });
    if (problems.length) throw new PublicationRefused(problems);
    const reopen = runCli(["--open", recordFile]);
    const analysis = runCli(["--analyse", recordFile]);
    const pairs = machinePaths(tmp);
    const published = {
      record: scrub(record, pairs),
      reopen: scrub(reopen, pairs),
      analysis: scrub(analysis, pairs)
    };
    const runDir = path.join(outDir, record.run_id);
    const files = {
      record: path.join(runDir, FILES.record),
      reopen: path.join(runDir, FILES.reopen),
      analysis: path.join(runDir, FILES.analysis)
    };
    const entry = entryFor({ record: published.record, reopen: published.reopen, analysis: published.analysis, files, outDir, assetKey: report.asset_key || options.asset });
    entry.source = source();
    entry.declaration = report.declaration ? { tests_resolved: report.declaration.tests_resolved } : null;
    const eligibility = {
      eligible: true,
      basis: "a labelled synthetic run of a committed fixture, with publication withheld by the record itself",
      dataset_path: published.record.identity.dataset.path,
      dataset_digest: published.record.identity.dataset.digest
    };
    if (options.check) return check({ entry, published, files, outDir, eligibility });
    fs.mkdirSync(runDir, { recursive: true });
    for (const [key, file] of Object.entries(files)) {
      fs.writeFileSync(file, JSON.stringify(published[key], null, 2) + "\n", "utf8");
    }
    const index = readIndex(outDir);
    entry.published_at_utc = new Date().toISOString();
    const kept = index.runs.filter((run) => run.run_id !== entry.run_id);
    const runs = [entry, ...kept].sort((left, right) =>
      String(right.published_at_utc || "").localeCompare(String(left.published_at_utc || ""))
    );
    writeIndex(outDir, runs);
    const shown = (file) => path.relative(ROOT, file).split(path.sep).join("/");
    return {
      ok: true,
      checked: false,
      run_id: entry.run_id,
      out: shown(outDir),
      files: Object.fromEntries(Object.entries(files).map(([key, file]) => [key, shown(file)])),
      entry,
      eligibility,
      published_runs: runs.length
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function readIndex(outDir) {
  const file = path.join(outDir, INDEX_FILE);
  if (!fs.existsSync(file)) return { schema_version: INDEX_VERSION, source: "scripts/publish_engine_run.js", runs: [] };
  const index = readJson(file);
  if (!Array.isArray(index.runs)) index.runs = [];
  return index;
}

function writeIndex(outDir, runs) {
  fs.mkdirSync(outDir, { recursive: true });
  const document = {
    schema_version: INDEX_VERSION,
    source: "scripts/publish_engine_run.js",
    note:
      "Each entry is one run the engine executed and saved through backtester/scripts/run_l1_engine.js. The page reads " +
      "these files; it recomputes nothing. Every asset here is a labelled synthetic fixture and no run is a published " +
      "selection or an accuracy claim.",
    runs
  };
  fs.writeFileSync(path.join(outDir, INDEX_FILE), JSON.stringify(document, null, 2) + "\n", "utf8");
}

/** `--check`: the committed files must be what this checkout reproduces, and the index must still describe them. */
function check({ entry, published, files, outDir, eligibility = null }) {
  const problems = [];
  for (const [key, file] of Object.entries(files)) {
    if (!fs.existsSync(file)) {
      problems.push(`${path.relative(ROOT, file)} is missing; publish with --asset ${entry.asset_key || entry.asset}`);
      continue;
    }
    if (JSON.stringify(readJson(file)) !== JSON.stringify(published[key])) {
      problems.push(`${path.relative(ROOT, file)} is stale: this checkout recomputes a different document`);
    }
  }
  const index = readIndex(outDir);
  const listed = index.runs.find((run) => run.run_id === entry.run_id) || null;
  if (!listed) problems.push(`index.json has no entry for ${entry.run_id}`);
  else if (JSON.stringify(listed.accounting) !== JSON.stringify(entry.accounting)) {
    problems.push(`index.json's account for ${entry.run_id} disagrees with the record`);
  }
  if (!published.analysis.reconciliation.matches) {
    problems.push(`the analysis does not reconcile: ${JSON.stringify(published.analysis.reconciliation.mismatches)}`);
  }
  if (!published.reopen.reopen.identity_reproduces) problems.push("the reopen does not reproduce the record's identity");
  return {
    ok: problems.length === 0,
    checked: true,
    run_id: entry.run_id,
    out: path.relative(ROOT, outDir).split(path.sep).join("/"),
    problems,
    eligibility,
    entry: listed
  };
}

function usage() {
  return [
    "Usage: node scripts/publish_engine_run.js --asset <key> [options]",
    "       node scripts/publish_engine_run.js --record <saved record.json> [--out <dir>] [--check]",
    "",
    "  --asset <key>          the registered asset to run (required; nothing is defaulted)",
    "  --dataset <key|path>   a dataset the asset registers",
    "  --tests <ids>          comma-separated test modules the asset declares",
    "  --validation <mode>    structural (default) | receipted",
    "  --dates <a,b>          explicit trading days",
    "  --from / --to          an inclusive trading-day range",
    "  --abort-after <n>      cancel after n mornings, as the CLI does",
    "  --record <file>        publish a record that was already saved, through the same eligibility gate",
    "  --out <dir>            publish under this directory (default " + DEFAULT_OUT + ")",
    "  --check                recompute and compare with what is committed instead of writing",
    "",
    "The run, the save, the reopen and the analysis are backtester/scripts/run_l1_engine.js. This script writes the",
    "three documents it produced into <out>/<run_id>/ and appends one entry to <out>/index.json.",
    "",
    "Eligibility, enforced before anything is written: a record is published only when the engine labels the run and",
    "its dataset synthetic, the dataset is a committed fixture under " + ELIGIBLE_DATASET_DIR + "/, the record carries",
    "scoring.published === false, it holds no candle series, and <out> is the published directory or a temporary one.",
    "A research or licensed record is refused with code publication_refused and every reason listed."
  ].join("\n");
}

function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof BadArgument) {
      console.error(JSON.stringify({ ok: false, code: "bad_argument", error: error.message }, null, 2));
      return 2;
    }
    throw error;
  }
  if (options.help) {
    console.log(usage());
    return 0;
  }
  let result;
  try {
    result = publish(options);
  } catch (error) {
    if (error instanceof PublicationRefused) {
      console.error(
        JSON.stringify(
          { ok: false, code: "publication_refused", error: error.message, problems: error.problems },
          null,
          2
        )
      );
      return 2;
    }
    console.error(JSON.stringify({ ok: false, code: "publish_refused", error: error.message, cli: error.cli || null }, null, 2));
    return 2;
  }
  console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv);

module.exports = {
  publish,
  check,
  parseArgs,
  cliArgs,
  scrub,
  machinePaths,
  publicationProblems,
  carriesCandles,
  readIndex,
  writeIndex,
  entryFor,
  accountSummary,
  source,
  BadArgument,
  PublicationRefused,
  INDEX_VERSION,
  INDEX_FILE,
  DEFAULT_OUT,
  ELIGIBLE_DATASET_DIR,
  FILES,
  WORKFLOW_FILE
};
