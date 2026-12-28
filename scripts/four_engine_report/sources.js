"use strict";
// The committed artefacts the report reads. Nothing is typed in from memory: every source is
// read, hashed and checked against the pin below, and a mismatch refuses to build.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_RESEARCH_REF = "origin/research/usd-llm-challenger-v1-20261227";

// file: { key, bytes, sha256 } — the pins the report was built against (2026-12-28).
const PINS = {
  "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json":
    { key: "four", bytes: 39254, sha256: "b5f8a558e7334937adbc674dddbeba6bc67e997f9f871458d975c2cbcbfb9e73" },
  "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json":
    { key: "p22", bytes: 1466379, sha256: "bfb1b3e0fbe33aaf54149972d31aa9950283131dc9a8ce3381d7d692f2f82b92" },
  "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json":
    { key: "v1", bytes: 15930, sha256: "24975927bbd1eaea4fe285e2ef47482056894a61f2a7229f0535b5bd90ad19c5" },
  "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json":
    { key: "ladder", bytes: 47758, sha256: "a5dc10a32e0ccb50a0eb816b649d1e6cb0dd35a647c04c1e6f03dfb4b4793704" },
  "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json":
    { key: "v2", bytes: 13224, sha256: "cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb" },
  "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json":
    { key: "v2rep", bytes: 144753, sha256: "c29698eaeaa9fa5f4b0498084602d3a9878e19415ee5fa77768e60dc3028999d" },
  "data/usd-layer1-inputs/usd-llm-challenger-v2-l2l-results.json":
    { key: "v2l2l", bytes: 109151, sha256: "fbe61cd35566ca335ed3c51862038ebac67e68cc2fa15c390c06b804072f0084" },
  "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json":
    { key: "cohort", bytes: 311602, sha256: "54c5aa4c6cfa80474ca340d0c75f908e4dde474316b232289f931ac203c21d91" },
  "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-assessment-export.json":
    { key: "export", bytes: 216909, sha256: "1f98836975be9be4f36270a1160ba0be1fdefc6a0c695bf375ae0ff67374d753" }
};

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function gitShow(ref, rel) {
  try {
    return execFileSync("git", ["-C", ROOT, "show", `${ref}:${rel}`], { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    return null;
  }
}

function refCommit(ref) {
  try {
    return execFileSync("git", ["-C", ROOT, "rev-parse", ref], { stdio: ["ignore", "pipe", "pipe"] }).toString("utf8").trim();
  } catch (error) {
    return null;
  }
}

// A source is read from the checkout when it is there (the ordinary case once the challenger
// artefacts are merged to main) and otherwise from the pinned research ref's git objects.
function loadSources({ researchRef = DEFAULT_RESEARCH_REF } = {}) {
  const sources = [];
  const artefacts = {};
  const commit = refCommit(researchRef);
  for (const [rel, pin] of Object.entries(PINS)) {
    let buffer = null;
    let from = null;
    const local = path.join(ROOT, rel);
    if (fs.existsSync(local)) {
      buffer = fs.readFileSync(local);
      from = "checkout";
    } else if (commit) {
      buffer = gitShow(researchRef, rel);
      from = researchRef;
    }
    if (!buffer) {
      throw new Error(`source missing: ${rel} is neither in the checkout nor in ${researchRef}. Run: git fetch origin research/usd-llm-challenger-v1-20261227:refs/remotes/${researchRef.replace(/^origin\//, "origin/")}`);
    }
    const digest = sha256(buffer);
    if (buffer.length !== pin.bytes || digest !== pin.sha256) {
      throw new Error(`source drift: ${rel} is ${buffer.length} bytes sha256 ${digest}, pinned ${pin.bytes} bytes sha256 ${pin.sha256}`);
    }
    artefacts[pin.key] = JSON.parse(buffer.toString("utf8"));
    sources.push({ path: rel, key: pin.key, bytes: buffer.length, sha256: digest, from });
  }
  return { artefacts, sources, researchRef, researchCommit: commit };
}

module.exports = { PINS, ROOT, DEFAULT_RESEARCH_REF, loadSources, sha256 };
