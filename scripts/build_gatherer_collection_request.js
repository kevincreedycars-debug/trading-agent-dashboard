"use strict";

/**
 * Render the full-window DGS2 collection request, and the doc that repeats it for a reader.
 *
 * Dataset version 3 holds six of the 521 requested sessions. The reviewed assignment configuration of 2026-12-01
 * withholds the four flags a wider collection needs, and the owner's recorded instruction of 2026-12-05 grants
 * them for this window on existing access with raw values kept private, so what is written here is the request:
 * exact window, exact target version, the ALFRED bound the slice's own rule produces, both authorisation records as
 * they stand, the union that makes 521 sessions one dataset, and the checks that will decide whether the collection
 * is accepted. Nothing is fetched and nothing is written to storage.
 *
 * Writes:
 *   data/usd-layer1-inputs/gatherer-collection-request-v1.json   the request, machine form
 *   docs/research/usd-session/v2/DGS2_FULL_WINDOW_COLLECTION_REQUEST_20261205.md   the same, for a reader
 *
 * `--check` writes nothing and exits non-zero if either differs from a fresh render, or if the request no longer
 * reproduces from the window, the seal, the status, the assignment configuration and the slice fixture.
 *
 * Research only.
 */

const fs = require("node:fs");
const path = require("node:path");

const {
  REQUEST_PATH,
  DOC_PATH,
  WINDOW_FILE,
  DATASET_FILE,
  SEAL_PATH,
  STATUS_PATH,
  CONFIG_FILE,
  REGISTER_FILE,
  AUTHORISATION_FILE,
  FIXTURE_FILE,
  buildRequest,
  assessRequest,
  renderDoc,
} = require("../lib/layer1_backtesting/gatherer_collection_request");

const ROOT = path.join(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

function inputs() {
  return {
    windowDoc: read(WINDOW_FILE),
    front: read(DATASET_FILE),
    seal: read(SEAL_PATH),
    status: read(STATUS_PATH),
    config: read(CONFIG_FILE),
    register: read(REGISTER_FILE),
    authorisation: read(AUTHORISATION_FILE),
    fixture: read(FIXTURE_FILE),
  };
}

function writeOrCompare(file, text, check, drift) {
  const absolute = path.join(ROOT, file);
  const relative = file.replace(/\\/g, "/");
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
    if (current.replace(/\r\n/g, "\n") !== text) {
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
  const source = inputs();
  const request = buildRequest(source);
  const assessment = assessRequest(request, source);
  if (!assessment.ok) {
    process.stderr.write(`the request would not be readable: ${assessment.problems.join("; ")}\n`);
    return 1;
  }
  const drift = [];
  writeOrCompare(REQUEST_PATH, `${JSON.stringify(request, null, 2)}\n`, check, drift);
  writeOrCompare(DOC_PATH, renderDoc({ request }), check, drift);
  process.stdout.write(
    `${request.status}: ${request.gap.sessions} of ${request.window.total_sessions} sessions requested ` +
      `(${request.gap.first_missing}..${request.gap.last_missing}) as dataset version ${request.target.dataset_version}, ` +
      `holding ${request.held.sessions} sealed identities; blocked by ${request.authority.blocked_by.join(", ") || "nothing"}\n`
  );
  if (check && drift.length) {
    process.stderr.write(`drift: ${drift.join(", ")}\n`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { inputs, main };
