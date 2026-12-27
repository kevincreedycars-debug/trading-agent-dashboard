"use strict";

/**
 * The authorised private candle preview, bound to loopback only.
 *
 * The five-minute tapes behind the Phase 22 L2L simulation are a private local research copy: they are not
 * committed, not redistributed and not published. This server is the one path that reads them, and it reads them
 * only under the authorisation the owner gave on 2026-12-27
 * (data/usd-layer1-inputs/usd-25f-v12-private-replay-preview-authorisation-v1.json):
 *
 *   GET /private-preview/authorisation             the authorisation record and a probe of the private store
 *   GET /private-preview/tape?market=..&date=..    one tape, only for an allowed market and an eligible session,
 *                                                  and only when its sha256 matches the accepted package manifest
 *
 * Three gates hold before a single bar is returned, and any one of them refuses the whole request:
 *
 *   1. the authorisation record exists, permits the read, and binds this server to 127.0.0.1;
 *   2. the market is one of the four lanes and the date is inside the 41 ladder-eligible sessions the Phase 22
 *      simulation covers - no other session has a ladder that existed before it started;
 *   3. the package manifest's sha256 equals the digest the Phase 22 artefact accepted, and the tape's own sha256
 *      equals its entry in that manifest. A tape that does not match is refused, not served.
 *
 * Nothing here writes a file, calls a network, or copies a tape into the repository. The ladder levels the preview
 * draws are read by the page from the committed snapshot, not from here.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const API_PREFIX = "/private-preview";
const AUTHORISATION_PATH = "data/usd-layer1-inputs/usd-25f-v12-private-replay-preview-authorisation-v1.json";
const PHASE22_PATH = "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/plain; charset=utf-8"
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function json(response, status, body) {
  const payload = JSON.stringify(body, null, 2);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload)
  });
  response.end(payload);
}

function refused(code, message, detail) {
  return { ok: false, code, refused: true, error: message, detail: detail === undefined ? null : detail };
}

/** The authorisation record as committed, or a refusal naming what is missing. */
function readAuthorisation(root) {
  const file = path.join(root, AUTHORISATION_PATH);
  if (!fs.existsSync(file)) {
    return { ok: false, code: "no_authorisation", error: `${AUTHORISATION_PATH} is not in this checkout` };
  }
  let record;
  try {
    record = readJson(file);
  } catch (error) {
    return { ok: false, code: "authorisation_unreadable", error: `${AUTHORISATION_PATH} is not JSON: ${error.message}` };
  }
  const permits = record.permits || {};
  if (record.research_only !== true || permits.read_private_tapes !== true) {
    return { ok: false, code: "not_permitted", error: "the authorisation record does not permit a private tape read" };
  }
  if (permits.bind !== "127.0.0.1 only") {
    return { ok: false, code: "not_permitted", error: "the authorisation record does not bind this server to 127.0.0.1" };
  }
  return { ok: true, record };
}

/** What the Phase 22 artefact says the simulation covers: the 41 eligible sessions. */
function eligibleFrom(root) {
  const phase22 = readJson(path.join(root, PHASE22_PATH));
  const l2l = phase22.l2l_simulation || {};
  const eligible = l2l.eligible_sessions || {};
  return {
    first: String(eligible.first || ""),
    last: String(eligible.last || ""),
    sessions: typeof eligible.count === "number" ? eligible.count : 0,
    snapshot: eligible.snapshot || {}
  };
}

/** One tape's digest from the accepted package manifest, or null when the manifest does not list it exactly once. */
function manifestDigest(manifest, relativePath) {
  const entries = (manifest.files || []).filter((entry) => entry && entry.path === relativePath);
  return entries.length === 1 ? String(entries[0].sha256 || "") : null;
}

/**
 * The private store, read through the three gates. `storeRoot` defaults to the path the authorisation record names,
 * so a test can point at a temporary tree without touching the real one.
 */
function readTape(options) {
  const opts = options || {};
  const root = opts.root || ROOT;
  const authorisation = readAuthorisation(root);
  if (!authorisation.ok) return authorisation;
  const record = authorisation.record;
  const permits = record.permits || {};
  const store = record.private_store || {};

  const market = String(opts.market || "");
  const date = String(opts.date || "");
  if (!/^[A-Za-z0-9]+$/.test(market)) return refused("bad_market", "the market is not a plain symbol");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refused("bad_date", "the date is not YYYY-MM-DD");
  if (!Array.isArray(permits.markets) || permits.markets.indexOf(market) < 0) {
    return refused("market_not_permitted", `${market} is not one of the four lanes the authorisation names`, permits.markets || []);
  }
  if (date < String(permits.first_session) || date > String(permits.last_session)) {
    return refused("session_not_eligible", `${date} is outside the ${permits.sessions} ladder-eligible sessions ` +
      `(${permits.first_session} to ${permits.last_session})`);
  }

  const storeRoot = opts.storeRoot || String(store.root || "");
  if (!storeRoot) return refused("no_store", "the authorisation record names no private store root");
  const manifestFile = path.join(storeRoot, String(store.manifest || ""));
  if (!fs.existsSync(manifestFile)) {
    return refused("no_manifest", "the phase 22 package manifest is not in the private store", manifestFile);
  }
  const manifestSha = sha256File(manifestFile);
  if (manifestSha !== String(store.manifest_sha256 || "")) {
    return refused("manifest_digest_mismatch",
      "the package manifest's sha256 is not the digest the Phase 22 artefact accepted",
      { expected: String(store.manifest_sha256 || ""), actual: manifestSha });
  }
  const manifest = readJson(manifestFile);

  const relative = String(store.tape_path || "")
    .replace("<MARKET>", market).replace("<DATE>", date).split("\\").join("/");
  const resolved = path.resolve(path.join(storeRoot, relative));
  if (!resolved.startsWith(path.resolve(storeRoot) + path.sep)) {
    return refused("outside_store", "the resolved tape path leaves the private store");
  }
  if (!fs.existsSync(resolved)) {
    return refused("no_tape", `no tape is in the private store for ${market} on ${date}`, relative);
  }
  const manifestPath = ".local/usd25f/" + relative;
  const expected = manifestDigest(manifest, manifestPath);
  if (!expected) {
    return refused("tape_not_in_manifest", "the accepted package manifest does not list this tape", manifestPath);
  }
  const actual = sha256File(resolved);
  if (expected !== actual) {
    return refused("tape_digest_mismatch", "the tape's sha256 is not the digest the accepted manifest lists for it",
      { expected, actual, manifest_entry: manifestPath });
  }
  let tape;
  try {
    tape = readJson(resolved);
  } catch (error) {
    return refused("tape_unreadable", `the tape is not JSON: ${error.message}`, relative);
  }
  return {
    ok: true,
    market,
    date,
    tape,
    digest: { expected, actual, verified: true },
    manifest: { file: String(store.manifest || ""), sha256: manifestSha, accepted: String(store.manifest_sha256 || "") },
    authorisation: {
      path: AUTHORISATION_PATH,
      built_on: record.built_on,
      instruction: record.instruction || {},
      permits
    }
  };
}

/** The authorisation record plus a probe: is the store there, and does the manifest match its pin? No tape read. */
function authorisationView(root, storeRoot) {
  const authorisation = readAuthorisation(root || ROOT);
  if (!authorisation.ok) return authorisation;
  const record = authorisation.record;
  const store = record.private_store || {};
  const base = storeRoot || String(store.root || "");
  const manifestFile = path.join(base, String(store.manifest || ""));
  const manifestPresent = !!base && fs.existsSync(manifestFile);
  const manifestSha = manifestPresent ? sha256File(manifestFile) : null;
  const tapesDirectory = path.join(base, String(store.tapes_directory || ""));
  return {
    ok: true,
    authorisation: record,
    eligibility: eligibleFrom(root || ROOT),
    probe: {
      store_root: base,
      store_present: !!base && fs.existsSync(base),
      manifest_present: manifestPresent,
      manifest_digest: manifestSha,
      manifest_digest_matches: manifestSha !== null && manifestSha === String(store.manifest_sha256 || ""),
      tapes_directory_present: !!base && fs.existsSync(tapesDirectory)
    }
  };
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

/** The API half: two read-only endpoints, each answering with a refusal rather than an empty success. */
function handleApi(request, response, url, config) {
  if (url.pathname === `${API_PREFIX}/authorisation`) {
    const view = authorisationView(config.root, config.storeRoot);
    json(response, view.ok ? 200 : 403, view);
    return;
  }
  if (url.pathname === `${API_PREFIX}/tape`) {
    const tape = readTape({
      root: config.root,
      storeRoot: config.storeRoot,
      market: url.searchParams.get("market"),
      date: url.searchParams.get("date")
    });
    json(response, tape.ok ? 200 : 403, tape);
    return;
  }
  json(response, 404, refused("unknown_endpoint", `${url.pathname} is not an endpoint of this preview`));
}

function createServer(config) {
  const settings = Object.assign({ root: ROOT, storeRoot: null }, config || {});
  return http.createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (url.pathname.startsWith(API_PREFIX)) {
      handleApi(request, response, url, settings);
      return;
    }
    // Static files, resolved inside the checkout and nowhere else. The private store is never under it.
    const requested = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(settings.root, requested);
    serveFile(response, file.startsWith(settings.root) ? file : path.join(settings.root, "index.html"));
  });
}

/** Start the preview; `port: 0` picks a free port, which the test uses. Loopback only, and it refuses otherwise. */
function start({ port = 4175, host = "127.0.0.1", root = ROOT, storeRoot = null } = {}) {
  const authorisation = readAuthorisation(root);
  if (!authorisation.ok) return Promise.reject(new Error(authorisation.error));
  if (host !== "127.0.0.1") {
    return Promise.reject(new Error("the private preview binds 127.0.0.1 only: the authorisation names no other host"));
  }
  const server = createServer({ root, storeRoot });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({ server, port: address.port, host, url: `http://${host}:${address.port}` });
    });
  });
}

if (require.main === module) {
  const requested = Number.parseInt(process.argv[2] || "4175", 10);
  start({ port: Number.isInteger(requested) ? requested : 4175 })
    .then(({ url }) => {
      console.log(JSON.stringify({
        ok: true,
        url: `${url}/backtester/private/replay-preview.html`,
        authorisation: `${url}${API_PREFIX}/authorisation`,
        note: "loopback only: the candles are a private local research copy, the ladder is the committed snapshot, " +
          "and nothing here is published or committed"
      }, null, 2));
    })
    .catch((error) => {
      console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
      process.exitCode = 1;
    });
}

module.exports = {
  ROOT,
  API_PREFIX,
  AUTHORISATION_PATH,
  readAuthorisation,
  eligibleFrom,
  readTape,
  authorisationView,
  createServer,
  start
};
