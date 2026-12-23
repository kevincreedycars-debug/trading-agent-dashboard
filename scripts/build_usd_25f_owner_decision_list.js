/**
 * Build the committed list of strategy decisions that genuinely require the owner's approval.
 *
 * Usage:
 *   node scripts/build_usd_25f_owner_decision_list.js
 *   node scripts/build_usd_25f_owner_decision_list.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json.
 *
 * Every row is read from a committed record rather than typed: the backtest engine board's cards that wait on the
 * owner (`status: waiting_on_you`), the collection feed's per-factor gating decisions that still carry
 * `decision: null`, and the factor resolutions record for what the completed research already answered. The output
 * is the owner's reading list, not a decision: nothing here approves a rule, answers a question or moves a card.
 *
 * Research only.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TARGET = "data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json";
const SCHEMA_VERSION = "usd-l1-25f-owner-decision-list-v1";
const BUILT_ON = "2026-12-23";

const BOARD_FILE = "data/backtest-engine-board/register.json";
const FEED_FILE = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const RESOLUTIONS_FILE = "data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

function sourceRow(relative, role) {
  const buffer = fs.readFileSync(path.join(ROOT, relative));
  return { path: relative, bytes: buffer.length, sha256: sha256(buffer), role };
}

/** The values a gating decision is decided by, quoted from the decision record itself. */
function decidedValue(decision) {
  if (decision === null || decision === undefined) return null;
  if (typeof decision === "object") return decision.value !== undefined ? decision.value : decision.status || null;
  return decision;
}

/**
 * One board card that waits on the owner. The card's own words are kept; nothing is paraphrased.
 */
function ownerCard(card) {
  return {
    kind: "board_card",
    id: card.id,
    lane: card.lane || null,
    title: card.title,
    priority: card.priority || null,
    owner: card.owner || null,
    status: card.status,
    why: card.why || null,
    what_is_asked: (card.user_action && card.user_action.what) || card.next_action || null,
    unblocks: (card.user_action && card.user_action.unblocks) || null,
    route: (card.user_action && card.user_action.route) || null,
    acceptance: Array.isArray(card.acceptance) ? card.acceptance.slice() : [],
    evidence: (card.evidence || []).map((row) => row.path),
  };
}

/**
 * The gating decisions the collection feed still marks `decision: null`, collected per decision id from the factors
 * that name it. A decision recorded on any one of its factors is quoted for what it decided; a decision that is
 * still null on every factor that names it is listed as open.
 */
function gatingDecisions(feed) {
  const byId = new Map();
  for (const factor of (feed && feed.factors) || []) {
    const gating = (factor.evidence && factor.evidence.gating_decisions) || [];
    for (const id of gating) {
      if (!byId.has(id)) {
        byId.set(id, {
          kind: "gating_decision",
          id,
          factors: [],
          owner: [],
          decision: null,
          decided: false,
          open_model_decision: false,
          next_actions: [],
        });
      }
      const row = byId.get(id);
      if (!row.factors.includes(factor.code)) row.factors.push(factor.code);
      for (const owner of factor.owner || []) if (!row.owner.includes(owner)) row.owner.push(owner);
      if (factor.decision !== null && factor.decision !== undefined) {
        row.decision = factor.decision;
        row.decided = typeof factor.decision === "object" ? factor.decision.status === "decided" : true;
      }
      if (factor.open_model_decision === true) row.open_model_decision = true;
      if (factor.next_action) row.next_actions.push({ factor: factor.code, next_action: factor.next_action });
    }
  }
  // A decision recorded on a factor that does not list it among its gating decisions, so it cannot be missed.
  for (const factor of (feed && feed.factors) || []) {
    const decision = factor.decision;
    if (decision && typeof decision === "object" && decision.id && !byId.has(decision.id)) {
      byId.set(decision.id, {
        kind: "gating_decision",
        id: decision.id,
        factors: [factor.code],
        owner: (factor.owner || []).slice(),
        decision,
        decided: decision.status === "decided",
        open_model_decision: factor.open_model_decision === true,
        next_actions: factor.next_action ? [{ factor: factor.code, next_action: factor.next_action }] : [],
      });
    }
  }
  return [...byId.values()].sort((a, b) => {
    const left = /^D(\d+)$/.exec(a.id);
    const right = /^D(\d+)$/.exec(b.id);
    if (left && right) return Number(left[1]) - Number(right[1]);
    if (left) return -1;
    if (right) return 1;
    return a.id.localeCompare(b.id);
  });
}

/** What the factor resolutions record already answered, and what it handed back to the owner. */
function ownerAnswers(resolutions) {
  const rows = ((resolutions && resolutions.owner_decisions) || []).map((row) => ({
    factor_id: row.factor_id,
    od: row.od,
    state: row.state,
    owner: row.owner,
    disposition: row.disposition,
    answered_by_research: /^resolved_/.test(String(row.state)),
  }));
  return {
    counts_by_state: (resolutions && resolutions.resolutions_counts_by_state) || {},
    answered: rows.filter((row) => row.answered_by_research),
    handed_back_to_owner: rows.filter((row) => !row.answered_by_research),
    all: rows,
  };
}

/** The record body. Pure over the committed files: it writes nothing. */
function build() {
  const board = readJson(BOARD_FILE);
  const feed = readJson(FEED_FILE);
  const resolutions = readJson(RESOLUTIONS_FILE);

  const cards = (board.cards || [])
    .filter((card) => card.status === "waiting_on_you")
    .sort((a, b) => String(a.priority || "").localeCompare(String(b.priority || "")) || String(a.id).localeCompare(String(b.id)))
    .map(ownerCard);
  const blocked = (board.cards || [])
    .filter((card) => card.status === "blocked")
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((card) => ({
      id: card.id,
      lane: card.lane || null,
      title: card.title,
      dependency: (card.dependency && card.dependency.text) || null,
      dependency_owner: (card.dependency && card.dependency.owner) || null,
    }));

  const gating = gatingDecisions(feed);
  const open = gating.filter((row) => !row.decided);
  const decided = gating.filter((row) => row.decided);
  const answers = ownerAnswers(resolutions);
  const factorsOpenModelDecision = ((feed && feed.factors) || [])
    .filter((factor) => factor.open_model_decision === true)
    .map((factor) => factor.code);

  return {
    schema_version: SCHEMA_VERSION,
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_owner_decision_list.js [--check]",
    purpose:
      "the strategy decisions that genuinely require the owner's approval, read from the backtest engine board and the " +
      "collection feed; everything a committed record already answers is listed separately with its source",
    rule:
      "a row is listed as requiring the owner when a committed record says so: a board card whose status is " +
      "waiting_on_you, or a gating decision the collection feed still carries as decision null. Nothing is inferred and " +
      "nothing here answers a question",
    authority: "decision_list_only_no_rule_approved_no_pa1_signed",
    sources: [
      sourceRow(BOARD_FILE, "the backtest engine board: the cards that wait on the owner and the cards blocked behind them"),
      sourceRow(FEED_FILE, "the collection feed: per-factor gating decisions and the next action each waits on"),
      sourceRow(RESOLUTIONS_FILE, "the factor resolutions: what the completed research already answered"),
    ],
    summary: {
      board_cards_waiting_on_you: cards.length,
      board_cards_blocked: blocked.length,
      gating_decisions: gating.length,
      gating_decisions_open: open.length,
      gating_decisions_decided: decided.length,
      open_gating_ids: open.map((row) => row.id),
      decided_gating_ids: decided.map((row) => row.id),
      factors_with_an_open_model_decision: factorsOpenModelDecision,
      factor_answers: {
        answered_by_research: answers.answered.length,
        handed_back_to_owner: answers.handed_back_to_owner.length,
      },
    },
    decisions: [...cards, ...open],
    decided: decided.map((row) => {
      const decision = row.decision && typeof row.decision === "object" ? row.decision : {};
      return {
        id: row.id,
        factors: row.factors,
        question: decision.question || null,
        status: decision.status || null,
        answer: decision.value !== undefined ? decision.value : decision.decision !== undefined ? decision.decision : null,
        recommendation: decision.recommendation || null,
        decided_on: decision.decided_on || null,
        decided_series: decision.decided_series || null,
        decision_record: decision.decision_record || null,
        decision_fields: Object.keys(decision).sort(),
      };
    }),
    board_cards_blocked: blocked,
    answered_by_research: answers.answered,
    handed_back_to_owner: answers.handed_back_to_owner,
    resolutions_counts_by_state: answers.counts_by_state,
    not_asked_here: [
      "a coordinator or collector task: no owner answer is needed for the Data Gatherer's collection, the engine's validation or a record's build",
      "anything the completed research already answered: see answered_by_research, each row with the record it came from",
      "a purchase, subscription or account: nothing in this list authorises spending, and a rights decision that would need one quotes the source whose terms are open",
    ],
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const record = build();
  const text = `${JSON.stringify(record, null, 2)}\n`;
  const file = path.join(ROOT, TARGET);
  if (check) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      console.error(`drift: ${TARGET} is not what a fresh build produces`);
      return 1;
    }
    console.log(
      `${TARGET} is current (${record.summary.board_cards_waiting_on_you} board cards waiting on the owner, ` +
        `${record.summary.gating_decisions_open} open gating decisions, ${record.summary.factor_answers.answered_by_research} ` +
        `factors already answered by the research)`
    );
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    `wrote ${TARGET} ${Buffer.byteLength(text)} B sha256 ${sha256(Buffer.from(text, "utf8"))} — ` +
      `${record.summary.board_cards_waiting_on_you} board cards waiting on the owner, ${record.summary.gating_decisions_open} ` +
      `open gating decisions (${record.summary.open_gating_ids.join(", ")})`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, TARGET, SCHEMA_VERSION, ownerCard, gatingDecisions, ownerAnswers };
