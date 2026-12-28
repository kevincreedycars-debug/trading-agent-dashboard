"use strict";
// The sealed Data Gatherer evidence package behind the v1.1 rebuild.
//
// The package was completed on 2026-12-28 at the Data Gatherer's evidence root and handed over with the
// digests below. Every pinned file is read, hashed and checked on the way in; only the summary, the
// execution ledger and the F7/F8 counterfactual are parsed into figures here. The other four are hashed,
// pinned and cited so the register on the page names the whole package — `parsed` records which is which.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const SEALED_ROOT_DEFAULT = "D:/trading-agent-data-gatherer/.local/comparative-evidence-20261228";

// name -> pin. `role` is the summary's own artefact key where it has one; `parsed` marks the three files
// whose JSON this rebuild reads for figures (the rest are verified and cited, never parsed).
const PINS = {
  "usd-l1-four-engine-evidence-summary-v1.json": {
    role: "summary", parsed: true, text: "sealed evidence summary",
    bytes: 1352884, sha256: "373a6b683024eaab749c279e11b85d90dc5cebba7364d304e6e6848008c3bc5c"
  },
  "usd-l1-four-engine-directional-v1.json": {
    role: "directional", parsed: false, text: "directional ledger",
    bytes: 985547, sha256: "ace9071028f7b75f728b94ec8de4734baccaf13d91353ba5c68a6b44ad7a9d38"
  },
  "usd-l1-four-engine-execution-v1.json": {
    role: "execution", parsed: true, text: "execution ledger",
    bytes: 13106423, sha256: "ac06c2a76e696dde8d387cbe0254236351bf092058d780a7c5b919e959954cb0"
  },
  "usd-l1-four-engine-session-ledger-v1.json": {
    role: "session_ledger", parsed: false, text: "session ledger",
    bytes: 724822, sha256: "5d96b6e203783aaaff6d4418f2966116c6226642303b27e0f874c92235de2fc3"
  },
  "usd-l1-four-engine-trade-ledger-v1.json": {
    role: "trade_ledger", parsed: false, text: "trade ledger",
    bytes: 6817814, sha256: "a2b2bb75d2adf281246844b3a437f9e9e8d31ebb3cb9a754275fe37b470bc3da"
  },
  "live-f7-f8-counterfactual-v1.json": {
    role: "live_counterfactual", parsed: true, text: "F7/F8 counterfactual (research only)",
    bytes: 5073, sha256: "9a84293de74fdafdf8097fccf3d6a54349129986523f20abf5313aade545836a"
  },
  "armed-counts-v1.json": {
    role: "armed_counts", parsed: false, text: "armed counts",
    bytes: 902537, sha256: "1b6a6caea8849d0d3c78f26aec2ca79ccf23fec431cc8950e3e2791a0e016b48"
  }
};

const SUMMARY_FILE = "usd-l1-four-engine-evidence-summary-v1.json";
const EXECUTION_FILE = "usd-l1-four-engine-execution-v1.json";
const COUNTERFACTUAL_FILE = "live-f7-f8-counterfactual-v1.json";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function sealedRoot(dir) {
  return path.resolve(dir || process.env.FOUR_ENGINE_SEALED_DIR || SEALED_ROOT_DEFAULT).replace(/\\/g, "/");
}

// Every pinned file is hashed on the way in. A missing file or a digest that disagrees stops the build: the
// report may print only what the sealed package carries at these digests.
function loadSealed({ dir } = {}) {
  const root = sealedRoot(dir);
  const sources = [];
  const buffers = {};
  for (const [name, pin] of Object.entries(PINS)) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) throw new Error(`source missing: ${file}`);
    const buffer = fs.readFileSync(file);
    const digest = sha256(buffer);
    if (buffer.length !== pin.bytes || digest !== pin.sha256) {
      throw new Error(`source digest disagrees for ${name}: ${buffer.length} bytes sha256 ${digest}, pinned ${pin.bytes} bytes sha256 ${pin.sha256}`);
    }
    buffers[pin.role] = buffer;
    sources.push({ path: name, text: pin.text, role: pin.role, bytes: pin.bytes, sha256: digest, parsed: pin.parsed });
  }
  const summary = JSON.parse(buffers.summary.toString("utf8"));
  const execution = JSON.parse(buffers.execution.toString("utf8"));
  const counterfactual = JSON.parse(buffers.live_counterfactual.toString("utf8"));
  // The summary's own hand-off register must name exactly the files pinned here, at the same digests.
  for (const [role, art] of Object.entries(summary.artefacts)) {
    const name = path.basename(art.path);
    const pin = PINS[name];
    if (!pin) throw new Error(`the sealed summary names ${name} (${role}), which is not pinned here`);
    if (pin.role !== role) throw new Error(`the sealed summary calls ${name} ${role}; this register calls it ${pin.role}`);
    if (pin.bytes !== art.bytes || pin.sha256 !== art.sha256) throw new Error(`the sealed summary's digest for ${name} disagrees with this register`);
  }
  if (Object.keys(summary.artefacts).length !== Object.keys(PINS).length - 1) {
    throw new Error("the sealed summary's artefact register and this pin list differ in length");
  }
  return { root, summary, execution, counterfactual, sources };
}

module.exports = { PINS, SEALED_ROOT_DEFAULT, SUMMARY_FILE, EXECUTION_FILE, COUNTERFACTUAL_FILE, loadSealed, sealedRoot, sha256 };
