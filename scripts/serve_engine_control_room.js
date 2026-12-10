"use strict";

/**
 * The Layer 1 engine, attached to the page (research only).
 *
 * `backtest-engine-v2.html` reads published artefacts and draws the evidence path. That is a *status viewer*: its
 * buttons zoom, they do not run anything. This file is the missing half - the connection between the page's
 * controls and the engine's own code path - so a reader can drive the real journey from a browser rather than
 * watch a rendering of a run somebody else performed:
 *
 *   selection   GET  /api/engine/registry      the registered assets, their datasets and their declared tests
 *   start       POST /api/engine/runs          a declaration, executed by `run_store.executeRun`
 *   progress    GET  /api/engine/runs/<id>     one event per morning, as the store emitted it
 *   cancel      POST /api/engine/runs/<id>/cancel
 *   save        POST /api/engine/runs/<id>/save
 *   reopen      GET  /api/engine/runs/<id>/open
 *   analyse     GET  /api/engine/runs/<id>/analyse
 *
 * Three rules hold, and they are the reason this is a server rather than JavaScript in the page:
 *
 *   - every endpoint calls the same function the command line calls (`registry.resolveRun`,
 *     `store.executeRun`, `store.saveRunRecord`, `store.openRunRecord`, `analysis.analyseRunRecord`). No rule, score
 *     or identity is re-implemented in the browser, so the page cannot disagree with the CLI.
 *   - a refusal is returned as a refusal, with its code and its problems, and the page prints it. Nothing here
 *     catches a refusal and draws a green tick instead.
 *   - the dataset is the isolation boundary. Every asset this server can serve is a registered fixture, each one is
 *     labelled synthetic, and the registry refuses a dataset it does not declare - so a synthetic check cannot be
 *     run over a real candidate's mornings by asking for them.
 *
 * Nothing here reads the network, a broker or a live account, and nothing it returns is publishable: the records
 * it saves carry `scoring: { claim: "proxy", published: false }`.
 */

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const analysis = require("../backtester/lib/layer1_engine/analysis");
const registry = require("../backtester/lib/layer1_engine/registry");
const store = require("../backtester/lib/usd_layer1_backtester/run_store");

const ROOT = path.resolve(__dirname, "..");
const API_PREFIX = "/api/engine";
const SESSION_VERSION = "layer1-engine-page-session-v1";
const MAX_BODY = 64 * 1024;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8"
};

/** Every run this server has been asked for, in this process only. Nothing is persisted here. */
const sessions = new Map();
let nextSession = 1;
/** Where a save writes when the request names no directory. The command line's own default unless a caller sets one. */
let runtimeRunDir = store.DEFAULT_RUN_DIR;

function json(response, status, body) {
  const payload = JSON.stringify(body, null, 2);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload)
  });
  response.end(payload);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("the request body is too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error(`the request body is not JSON: ${error.message}`));
      }
    });
    request.on("error", reject);
  });
}

/** A refusal from any of the engine's own layers, as one shape the page can print. */
function refusal(error) {
  const known =
    error instanceof store.RunRefused ||
    error instanceof registry.RegistryRefused ||
    error instanceof analysis.AnalysisRefused;
  return {
    ok: false,
    refused: known,
    kind: known ? error.name : "Error",
    code: known ? error.code : "error",
    stage: known ? error.stage : null,
    problems: known ? error.problems : [],
    detail: known && error.detail !== undefined ? error.detail : null,
    error: error.message
  };
}

function statusOf(code) {
  if (code === "record_missing" || code === "session_unknown") return 404;
  if (code === "record_would_be_overwritten") return 409;
  return 400;
}

/** The registry as the page's selects need it: what may be run, over which dataset, with which tests. */
function registryDocument() {
  const document = registry.publicRegistry({ resolveAdapters: true });
  // One field the registry document does not carry: which of an asset's selections a run-level arming scope can
  // change, and which scopes the documented rule knows. It is derived by the registry itself, so the page's select
  // and the committed journey document cannot drift apart from each other.
  document.assets = document.assets.map((entry) =>
    Object.assign({}, entry, { arming: registry.armingScope(registry.getAsset(entry.key)) })
  );
  return {
    ok: true,
    attached: true,
    attachment: {
      version: SESSION_VERSION,
      source: "scripts/serve_engine_control_room.js",
      note:
        "This page is being served by the engine's own preview server, so its controls call the engine. A copy " +
        "served as static files has no /api/engine and says so instead of pretending."
    },
    registry: document
  };
}

function sessionView(session) {
  const record = session.record;
  return {
    ok: true,
    session: session.id,
    state: session.state,
    error: session.error,
    declaration: {
      asset: session.request.asset,
      asset_key: session.declaration ? session.declaration.asset_key : null,
      dataset: session.declaration ? session.declaration.dataset_key : null,
      dataset_path: session.declaration ? session.declaration.dataset_path : null,
      tests: session.declaration ? session.declaration.tests.slice() : [],
      tests_defaulted: session.declaration ? session.declaration.test_selection_defaulted : null,
      validation: session.request.validation || "structural",
      arming: session.request.arming || null,
      arming_source: session.record && session.record.identity && session.record.identity.configuration &&
        session.record.identity.configuration.arming
        ? "run"
        : "dataset",
      fixture: session.declaration ? session.declaration.fixture : null,
      labels: session.declaration ? session.declaration.labels : null
    },
    progress: {
      expected: session.expected,
      completed: session.events.length,
      cancelled: session.cancelled,
      events: session.events.slice()
    },
    run_id: record ? record.run_id : null,
    // The scope the record itself bound, read back from its own identity: the page states what the engine did, not
    // what it was asked to do.
    record_arming:
      record && record.identity && record.identity.configuration
        ? record.identity.configuration.arming || null
        : null,
    record_state: record ? record.state : null,
    decisions_complete: record ? record.decisions_complete : null,
    labels: record ? record.labels : null,
    summary: record && record.result ? record.result.summary : null,
    accounting: record ? (record.result ? record.result.accounting || null : record.accounting || null) : null,
    saved: session.saved
  };
}

/** Start one run. The work happens after the response, so the page can watch the progress it reports. */
function startRun(body) {
  const requested = {
    asset: body.asset === undefined || body.asset === null ? null : String(body.asset),
    dataset: body.dataset === undefined || body.dataset === null || body.dataset === "" ? null : String(body.dataset),
    tests: body.tests === undefined || body.tests === null || body.tests === "" ? null : body.tests,
    validation: body.validation === undefined ? "structural" : String(body.validation),
    arming: body.arming === undefined || body.arming === null || body.arming === "" ? null : String(body.arming),
    cancel_after: body.cancel_after === undefined || body.cancel_after === null ? null : Number(body.cancel_after),
    run_dir: body.run_dir === undefined ? runtimeRunDir : String(body.run_dir)
  };
  if (!requested.asset) {
    throw new registry.RegistryRefused(
      ["no asset was named; the page names one from its own select, and a run never defaults the declaration"],
      { code: "asset_not_named", stage: "arguments" }
    );
  }
  if (requested.cancel_after !== null && (!Number.isInteger(requested.cancel_after) || requested.cancel_after < 0)) {
    throw new Error(`cancel_after must be a whole number of mornings, received ${requested.cancel_after}`);
  }
  // Resolution happens here, before the session exists, so a declaration the registry refuses never reaches a
  // progress bar. That is the same order the command line uses.
  const declaration = registry.resolveRun({
    asset: requested.asset,
    dataset: requested.dataset,
    tests: requested.tests === null ? null : String(requested.tests)
  });
  // The scope is checked here, before the session exists, for the same reason the declaration is: a scope this asset
  // cannot name is a bad argument, not a run that was attempted and refused. The engine's own pre-execution gate
  // still refuses a scope asked of a selection that runs no documented rule.
  if (requested.arming !== null) {
    const offered = registry.armingScope(registry.requireAsset(requested.asset));
    if (!offered.scopes.includes(requested.arming)) {
      throw new registry.RegistryRefused(
        [
          `${JSON.stringify(requested.arming)} is not an arming scope ${requested.asset} can name; it offers ` +
            `[${offered.scopes.join(", ")}]` +
            (offered.scopes.length === 0
              ? ", because it declares no documented L2L module and a scope would change nothing there"
              : "")
        ],
        { code: "arming_unknown", stage: "arguments" }
      );
    }
  }
  const session = {
    id: `session-${nextSession}`,
    request: requested,
    declaration,
    state: "running",
    error: null,
    events: [],
    expected: declaration.dataset && Array.isArray(declaration.dataset.sessions) ? declaration.dataset.sessions.length : null,
    cancelled: null,
    record: null,
    saved: null,
    abort: requested.cancel_after === null ? null : new AbortController()
  };
  nextSession += 1;
  sessions.set(session.id, session);

  const execute = () => {
    try {
      session.record = store.executeRun({
        dataset: declaration.dataset,
        datasetPath: declaration.dataset_path,
        backtest: declaration.backtest,
        adapter: declaration.adapter,
        validationMode: requested.validation,
        testModules: declaration.run_tests,
        arming: requested.arming,
        onProgress: (event) => {
          session.events.push(event);
          session.expected = event.expected;
          if (session.abort && requested.cancel_after !== null && event.completed >= requested.cancel_after) {
            session.abort.abort();
          }
        },
        signal: session.abort ? session.abort.signal : null
      });
      session.state = session.record.state;
      session.cancelled = session.record.progress.cancelled;
      session.expected = session.record.progress.expected;
    } catch (error) {
      session.state = "refused";
      session.error = refusal(error);
    }
  };
  // `setImmediate` keeps the HTTP response ahead of the work: the page gets a session id it can poll while the
  // engine is still running instead of waiting for the whole run inside one request.
  setImmediate(execute);
  return session;
}

function sessionOr404(id) {
  const session = sessions.get(String(id || ""));
  if (!session) {
    throw new store.RunRefused([`no run session ${JSON.stringify(String(id))} is open in this server`], {
      code: "session_unknown",
      stage: "lookup"
    });
  }
  return session;
}

/** The record this session saved, opened by the store from the file - not from the object still in memory. */
function reopenSession(session) {
  return store.openRunRecord({
    runId: session.record.run_id,
    root: ROOT,
    runDir: session.request.run_dir,
    backtest: session.declaration.backtest
  });
}

async function handleApi(request, response, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  const rest = parts.slice(2);
  if (request.method === "GET" && rest.length === 1 && rest[0] === "registry") {
    json(response, 200, registryDocument());
    return;
  }
  if (request.method === "POST" && rest.length === 1 && rest[0] === "runs") {
    const body = await readBody(request);
    json(response, 202, sessionView(startRun(body)));
    return;
  }
  if (rest.length >= 2 && rest[0] === "runs") {
    const session = sessionOr404(rest[1]);
    const action = rest[2] || null;
    if (request.method === "GET" && action === null) {
      json(response, 200, sessionView(session));
      return;
    }
    if (request.method === "POST" && action === "cancel") {
      if (session.state !== "running") {
        json(response, 409, {
          ok: false,
          refused: true,
          code: "run_already_finished",
          problems: [`this run already ended as ${session.state}; there is nothing to cancel`]
        });
        return;
      }
      if (!session.abort) session.abort = new AbortController();
      session.abort.abort();
      json(response, 200, sessionView(session));
      return;
    }
    if (session.state === "running") {
      json(response, 409, {
        ok: false,
        refused: true,
        code: "run_in_progress",
        problems: ["the run has not finished; save, reopen and analysis read a record that exists"]
      });
      return;
    }
    if (action === "save") {
      if (!session.record) {
        json(response, 409, Object.assign({}, session.error || {}, { ok: false, refused: true }));
        return;
      }
      try {
        session.saved = store.saveRunRecord(session.record, {
          root: ROOT,
          runDir: session.request.run_dir,
          file: null
        });
        json(response, 200, sessionView(session));
      } catch (error) {
        json(response, statusOf(error.code), refusal(error));
      }
      return;
    }
    if (action === "open") {
      if (!session.saved) {
        json(response, 409, {
          ok: false,
          refused: true,
          code: "record_missing",
          problems: ["this session has not saved its record yet; reopening reads the file, not the memory"]
        });
        return;
      }
      try {
        const opened = reopenSession(session);
        json(response, 200, {
          ok: opened.reopen.complete === true,
          session: session.id,
          file: opened.file,
          run_id: opened.run_id,
          state: opened.state,
          reopen: opened.reopen,
          labels: opened.labels,
          summary: opened.summary,
          accounting: opened.result ? opened.result.accounting || null : null,
          trading_days: opened.decisions.map((decision) => ({
            date: decision.date,
            status: decision.status,
            direction: decision.call ? decision.call.direction : null,
            gate:
              decision.validation && Array.isArray(decision.validation.reasons)
                ? decision.validation.reasons.map((reason) => reason.code)
                : []
          }))
        });
      } catch (error) {
        json(response, statusOf(error.code), refusal(error));
      }
      return;
    }
    if (action === "analyse") {
      if (!session.saved) {
        json(response, 409, {
          ok: false,
          refused: true,
          code: "record_missing",
          problems: ["this session has not saved its record yet; analysis reads a saved record"]
        });
        return;
      }
      try {
        const opened = reopenSession(session);
        const document = analysis.analyseRunRecord({
          schema_version: store.RUN_RECORD_VERSION,
          run_id: opened.run_id,
          identity: opened.identity,
          labels: opened.labels,
          state: opened.state,
          result: opened.result,
          decisions: opened.decisions
        });
        document.provenance.reopened = {
          file: opened.file,
          identity_reproduces: opened.reopen.identity_reproduces === true,
          dataset_digest_matches: opened.reopen.dataset_digest_matches,
          complete: opened.reopen.complete === true
        };
        json(response, 200, Object.assign({ ok: true, session: session.id }, document));
      } catch (error) {
        json(response, statusOf(error.code), refusal(error));
      }
      return;
    }
  }
  json(response, 404, {
    ok: false,
    refused: true,
    code: "not_found",
    problems: [`no engine endpoint at ${url.pathname}`]
  });
}

function serveFile(response, file) {
  fs.readFile(file, (error, content) => {
    if (error) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "content-type": CONTENT_TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "cache-control": "no-store"
    });
    response.end(content);
  });
}

function createServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (url.pathname.startsWith(API_PREFIX)) {
      handleApi(request, response, url).catch((error) => json(response, 400, refusal(error)));
      return;
    }
    // Static files, resolved inside the checkout and nowhere else.
    const requested = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(ROOT, requested);
    serveFile(response, file.startsWith(ROOT) ? file : path.join(ROOT, "index.html"));
  });
}

/** Start the preview server; `port: 0` picks a free port and reports it, which is what the browser test uses. */
function start({ port = 4174, host = "127.0.0.1", runDir = null } = {}) {
  const server = createServer();
  if (runDir) runtimeRunDir = String(runDir);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({ server, port: address.port, host, url: `http://${host}:${address.port}` });
    });
  });
}

if (require.main === module) {
  const requested = Number.parseInt(process.argv[2] || "4174", 10);
  start({ port: Number.isInteger(requested) ? requested : 4174 })
    .then(({ url }) => {
      console.log(
        JSON.stringify(
          {
            ok: true,
            url: `${url}/backtest-engine-v2.html`,
            api: `${url}${API_PREFIX}/registry`,
            note:
              "research only: every registered asset is a synthetic fixture, saving writes into the run directory " +
              "named in the request, and nothing here publishes a result"
          },
          null,
          2
        )
      );
    })
    .catch((error) => {
      console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
      process.exitCode = 1;
    });
}

module.exports = {
  ROOT,
  API_PREFIX,
  SESSION_VERSION,
  createServer,
  start,
  registryDocument,
  sessionView,
  startRun
};
