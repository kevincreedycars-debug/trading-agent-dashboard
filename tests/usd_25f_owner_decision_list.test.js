"use strict";

/**
 * The list of strategy decisions that genuinely require the owner's approval, and the two notes built on it.
 *
 * The record is derived from committed files only, so every case here runs everywhere. The build-time check proves the
 * committed record is what a fresh build produces; the document cases prove the owner-facing page names the same
 * decisions and the same record digest, so a page and a record cannot drift apart.
 */

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_owner_decision_list.js");
const OWNER_DOC = path.join(ROOT, "docs/orchestration/USD_25F_OWNER_DECISIONS_20261223.md");
const QUERY_DOC = path.join(ROOT, "docs/orchestration/REQUIRED_INPUTS_VSC_QUERY_20261223.md");

const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

test("the record lists the board cards and gating decisions that wait on the owner and nothing already answered", () => {
  assert.equal(record.schema_version, "usd-l1-25f-owner-decision-list-v1");
  assert.equal(record.research_only, true);
  assert.match(record.rule, /waiting_on_you/);
  assert.match(record.authority, /no_rule_approved/);

  const cards = record.decisions.filter((row) => row.kind === "board_card");
  const gating = record.decisions.filter((row) => row.kind === "gating_decision");
  assert.equal(cards.length, record.summary.board_cards_waiting_on_you);
  assert.equal(gating.length, record.summary.gating_decisions_open);
  assert.ok(cards.every((row) => row.status === "waiting_on_you"), "every listed card waits on the owner");
  assert.ok(gating.every((row) => row.decided === false), "every listed gating decision is still open");
  assert.deepEqual(record.summary.open_gating_ids, [
    "D1",
    "D2",
    "D3",
    "D4",
    "D5",
    "D9",
    "D10",
    "D11",
    "K-3M-CONVENTION",
  ]);
  assert.deepEqual(
    record.summary.decided_gating_ids,
    ["D6", "D7", "D8"],
    "D6 was decided on 2026-12-07 and D7 and D8 on 2026-12-24, so none of the three is on the list"
  );
  assert.equal(record.decided[0].answer, "ZAR");
  assert.equal(record.decided[0].status, "decided");
  assert.equal(record.decided[0].decided_on, "2026-12-07");
  assert.ok(record.decided[0].question, "the decided row keeps the question it answered");

  // The two decisions taken on 2026-12-24 are quoted from the owner's own record and name it.
  const byId = new Map(record.decided.map((row) => [row.id, row]));
  assert.equal(byId.get("D7").decided_on, "2026-12-24");
  assert.equal(
    byId.get("D7").answer,
    "the research-specified gold instrument: the LBMA Gold Price PM USD auction the supplied contract names, with no broker substitute"
  );
  assert.equal(byId.get("D8").decided_on, "2026-12-24");
  assert.equal(byId.get("D8").answer, "the Nasdaq-100 index, subject to confirmed data rights");
  for (const id of ["D7", "D8"]) {
    assert.equal(
      byId.get(id).decision_record,
      "data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json",
      `${id} does not name the record it was decided in`
    );
    assert.equal(record.decisions.some((row) => row.id === id), false, `${id} is decided and not on the list`);
    assert.ok(byId.get(id).question, `${id} keeps the question it answered`);
  }

  assert.deepEqual(
    record.answered_by_research.map((row) => row.factor_id).sort(),
    ["F13", "F17", "F21", "F22", "F8", "F9"]
  );
  assert.deepEqual(record.handed_back_to_owner.map((row) => row.factor_id).sort(), ["F12", "F16", "F25", "F7"]);
  assert.ok(record.not_asked_here.some((line) => /purchase/.test(line)));

  for (const source of record.sources) {
    const buffer = fs.readFileSync(path.join(ROOT, source.path));
    assert.equal(sha256(buffer), source.sha256, `${source.path} is not the file the record was built from`);
  }
});

test("a fresh build reproduces the committed decision list", () => {
  const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
});

test("the owner page names every open decision and cites the record it rests on", () => {
  const doc = fs.readFileSync(OWNER_DOC, "utf8");
  const bytes = fs.statSync(RECORD).size;
  const digest = sha256(fs.readFileSync(RECORD));
  assert.ok(doc.includes(`${bytes.toLocaleString("en-US")} B`), "the page states the record's byte count");
  assert.ok(doc.includes(`${digest.slice(0, 8)}…`) && doc.includes(digest.slice(-8)), "the page quotes both ends of the record digest");
  for (const row of record.decisions) assert.ok(doc.includes(row.id), `the page does not name ${row.id}`);
  assert.match(doc, /Nothing on this page is approved/);
  assert.match(doc, /no backtest has been run/);
});

test("the Required Inputs note stays unsent and asks bounded questions", () => {
  const doc = fs.readFileSync(QUERY_DOC, "utf8");
  assert.match(doc, /UNSENT/);
  assert.match(doc, /no row for a required-inputs worker/);
  assert.match(doc, /No file owned by the Required Inputs window is edited from here/);
  const questions = doc.split("\n").filter((line) => /^\d\. \*\*/.test(line));
  assert.equal(questions.length, 5, "five questions, each with a numbered heading");
  for (const id of ["X-06", "X-07", "X-11", "TGT-03"]) assert.ok(doc.includes(id), `the note does not name ${id}`);
});
