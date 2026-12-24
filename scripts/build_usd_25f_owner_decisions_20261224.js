#!/usr/bin/env node
/**
 * Build the committed record of the five owner approvals given on 2026-12-24.
 *
 * Usage:
 *   node scripts/build_usd_25f_owner_decisions_20261224.js
 *   node scripts/build_usd_25f_owner_decisions_20261224.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json.
 *
 * The five approvals are quoted verbatim and in the order they were given. Each one is bound to the factors and
 * the gating decisions it answers, and each one states what it does not establish: an approval of an instrument
 * is not a data right, an approval of a no-cost enquiry is not a purchase, and a scope restriction is not a
 * licence. Nothing here approves a model rule, extends the OANDA gold proxy to the 25-factor book, approves
 * H1-A02, signs a PA-1 or collects a value.
 *
 * Research only. Pure data: no network, no storage write beyond the target file.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TARGET = "data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-owner-decisions-20261224-v1";
const RECORDED_ON = "2026-12-24";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * The five approvals, verbatim. `verbatim` is the owner's own wording and is never paraphrased; every other
 * field is this record's reading of what the sentence decides and what it leaves untouched.
 */
const DECISIONS = Object.freeze([
  Object.freeze({
    id: "OD-20261224-1",
    verbatim: "F5: Use the Federal Reserve broad dollar index, correctly labelled as DTWEXBGS.",
    factors: ["F5"],
    gating_decisions: ["D5"],
    board_cards: ["BT-111"],
    establishes: [
      "F5 reads the Federal Reserve Board's broad dollar index (FRED DTWEXBGS), the series the contract's F5 declares, and the row is labelled DTWEXBGS and never called DXY",
      "the Board's broad trade-weighted index is no longer a substitute the register excludes for F5: the owner names it as the series",
    ],
    does_not_establish: [
      "D5 stays open: the storage basis for the remaining FRED series, and the storage and derived-reuse terms of the Board's H.10 series, are not answered by naming the instrument",
      "the F5 release clock: no stored session carries a verified publication instant, so the register's T-1 join is what the leg is measured with",
      "any F5 value, spread, threshold, weight or rule, and any factor ready",
      "any entitlement to the ICE DXY cash index, which is a different index and is not what F5 is told to read",
    ],
  }),
  Object.freeze({
    id: "OD-20261224-2",
    verbatim: "F10: Use the Nasdaq-100 index, subject to confirmed data rights.",
    factors: ["F10"],
    gating_decisions: ["D8"],
    board_cards: ["BT-103"],
    establishes: [
      "the F10 equity leg is the Nasdaq-100 index, not the Invesco QQQ fund: D8's instrument question is answered",
      "the answer is expressly conditional: the leg is used subject to confirmed data rights, so no value may be stored until those rights are confirmed",
    ],
    does_not_establish: [
      "any data right: no licence, entitlement or written permission for the Nasdaq-100 index is held or confirmed",
      "any route: no official-close, index or fund route is named, tested or promoted, and the rejected S6b route is not revived",
      "adoption of the QQQ fund, the 35 quarantined qqq sessions or the stored qqq_nq_proxy observations",
      "any F10 value, rule or ready state",
    ],
  }),
  Object.freeze({
    id: "OD-20261224-3",
    verbatim: "Retain official DXY and the research-specified gold instrument, without unapproved broker substitutes.",
    factors: ["F6", "F11", "F12"],
    gating_decisions: ["D2", "D7"],
    board_cards: ["BT-111", "BT-113"],
    establishes: [
      "D7 is answered on the instrument: F6 keeps the research-specified gold instrument, the LBMA Gold Price PM USD auction the supplied contract names, and no separately specified CME contract was named",
      "no broker substitute is approved for either row: the broker DXY.cash tape is declined as an F11/F12 path and the OANDA XAU/USD one-hour proxy is not adopted for F6's gold input",
      "the official ICE DXY cash index stays the dollar-index instrument the register names, which is why no substitute is adopted in its place",
    ],
    does_not_establish: [
      "any gold or dollar-index entitlement: the LBMA/IBA licence and the ICE DXY terms stay open, so no value may be stored under either",
      "an extension of the OANDA XAU/USD proxy: the proxy approved for the H1 package under H1-A03 is not extended to F6 and is not approved as a safe-haven source for F16",
      "D2's terms and sample question: retaining the official index is not an entitlement to it, and the seven DXY head sessions of 2024-12-02..2024-12-10 stay open",
      "the seven gold absences filed by DQ-10: they stay absent, not zero, and no bar is filled",
      "any F6, F11 or F12 value, rule, threshold or weight",
    ],
  }),
  Object.freeze({
    id: "OD-20261224-4",
    verbatim: "Authorise no-cost commercial data and licensing enquiries.",
    factors: ["F1", "F6", "F10", "F22"],
    gating_decisions: ["D2", "D5", "D11"],
    board_cards: ["BT-110", "BT-206"],
    establishes: [
      "enquiries to commercial publishers and licensors may be made where they cost nothing: the authorisation now covers asking about terms, storage, derived reuse and licensing",
      "asking is authorised for the rows that were waiting on it, which are the open rights rows F1, F6, F10 and F22",
    ],
    does_not_establish: [
      "any purchase, subscription, trial, account or payment: no-cost enquiries only, and nothing here authorises spending",
      "any storage, derived-reuse or redistribution right: an answer is not a licence held, and a right whose terms have not been offered stays open",
      "that an enquiry has been sent: nothing was sent with the approval, and each enquiry and its answer is to be recorded when it happens",
      "any gating decision by itself: D2, D5 and D11 are touched, not decided",
    ],
  }),
  Object.freeze({
    id: "OD-20261224-5",
    verbatim: "Restrict this phase to research and backtesting.",
    factors: ["F1", "F6", "F10", "F22"],
    gating_decisions: ["D11"],
    board_cards: ["BT-106"],
    establishes: [
      "the phase's scope is research and backtesting only: rights beyond research are not sought, so no redistribution, publication, live-trading or onward-sharing right is requested for this phase",
      "the Cboe question at D11 is narrowed to that scope: what is asked is what research and backtesting need",
    ],
    does_not_establish: [
      "a right to store or reuse any series: research scope narrows what is asked for and grants nothing, and an internal-use-only series stays unstorable while its terms are open",
      "any live-trading use, any redistribution or publication, and any claim of a licence",
      "any factor's readiness, any model rule or any PA-1",
    ],
  }),
]);

const NOT_APPROVED = Object.freeze([
  "No model rule, coefficient, threshold, weight, gate floor, labelling rule or membership: every rulebook row stays unapproved and PA-1 is unsigned.",
  "The OANDA XAU/USD gold proxy is not approved for the 25-factor book: the proxy approved for H1 under H1-A03 is not extended to F6 and is not an approved safe-haven source for F16.",
  "H1-A02 is not approved, and neither is any other source amendment: the five approvals name instruments, enquiries and scope and say nothing about an amendment to the contract.",
  "No purchase, subscription, trial, account or payment is authorised; only no-cost enquiries.",
  "No data right is confirmed, no source is accepted and no value is collected or stored under any of the five approvals.",
  "No factor is ready and no requirement is satisfied: the collection feed's per-factor states stand as published.",
]);

/** What the five approvals do to the open gating decisions. Nothing that was not answered is marked decided. */
const GATING_EFFECT = Object.freeze({
  decided: Object.freeze([
    Object.freeze({
      id: "D7",
      by: "OD-20261224-3",
      question: "LBMA Gold Price or a separately specified CME contract, and which redistribution licence applies",
      answer:
        "the research-specified gold instrument, the LBMA Gold Price PM USD auction the supplied contract names; no CME contract was named and no broker substitute is adopted",
      still_open: [
        "the LBMA/IBA licence and redistribution terms",
        "any stored value: the seven gold absences stay absent",
      ],
    }),
    Object.freeze({
      id: "D8",
      by: "OD-20261224-2",
      question: "QQQ official fund data export, or the Nasdaq-100 index on a registered route",
      answer: "the Nasdaq-100 index, subject to confirmed data rights",
      still_open: [
        "a route with confirmed data rights",
        "any stored value: F10 stays NOT_COLLECTED|PERMISSION_UNVERIFIED",
      ],
    }),
  ]),
  touched_and_still_open: Object.freeze({
    D2: "OD-20261224-3 retains the official ICE DXY cash index and declines broker substitutes and OD-20261224-4 authorises a no-cost enquiry; the terms and the sample question stay open",
    D5: "OD-20261224-1 names DTWEXBGS for F5 alone; the storage basis for the remaining FRED series at CH-F4, CH-F18, CH-F21 and CH-F22 stays open",
    D11: "OD-20261224-4 and OD-20261224-5 narrow the Cboe question to research and backtesting; the storage and derived-reuse terms stay open",
  }),
  still_open: Object.freeze(["D1", "D2", "D3", "D4", "D5", "D9", "D10", "D11", "K-3M-CONVENTION"]),
  note:
    "a decision is recorded as decided only where one of the five sentences answers the question that was asked; a " +
    "sentence that touches a decision without answering it is recorded beside it, not instead of it",
});

/** The record body. Pure: it reads nothing and writes nothing. */
function build() {
  const ids = DECISIONS.map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) throw new Error("two owner decisions share an id");
  if (DECISIONS.length !== 5) throw new Error(`${DECISIONS.length} owner decisions, expected the five given on 2026-12-24`);
  return {
    schema_version: SCHEMA_VERSION,
    recorded_on: RECORDED_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_owner_decisions_20261224.js [--check]",
    purpose:
      "the five owner approvals given on 2026-12-24, quoted verbatim and bound to the factors, gating decisions and " +
      "board cards each one answers, with what each one does not establish",
    authority: "owner_decisions_recorded_no_rule_approved_no_pa1_signed_no_collection_run",
    recorded_from:
      "the owner's own words, given on 2026-12-24 and quoted in the order received; nothing is paraphrased, inferred " +
      "or extended beyond the sentence quoted",
    decisions: DECISIONS.map((entry) => ({
      id: entry.id,
      given_on: RECORDED_ON,
      verbatim: entry.verbatim,
      factors: entry.factors.slice(),
      gating_decisions: entry.gating_decisions.slice(),
      board_cards: entry.board_cards.slice(),
      establishes: entry.establishes.slice(),
      does_not_establish: entry.does_not_establish.slice(),
    })),
    gating_effect: {
      decided: GATING_EFFECT.decided.map((row) => ({
        id: row.id,
        by: row.by,
        question: row.question,
        answer: row.answer,
        still_open: row.still_open.slice(),
      })),
      touched_and_still_open: { ...GATING_EFFECT.touched_and_still_open },
      still_open: GATING_EFFECT.still_open.slice(),
      note: GATING_EFFECT.note,
    },
    not_approved: NOT_APPROVED.slice(),
    sources: [],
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
      `${TARGET} is current (${record.decisions.length} owner decisions, ` +
        `${record.gating_effect.decided.length} gating decisions decided, ${record.gating_effect.still_open.length} still open)`
    );
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    `wrote ${TARGET} ${Buffer.byteLength(text)} B sha256 ${sha256(Buffer.from(text, "utf8"))} — ` +
      `${record.decisions.length} owner decisions, decided ${record.gating_effect.decided.map((row) => row.id).join(", ")}`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, TARGET, SCHEMA_VERSION, RECORDED_ON, DECISIONS, NOT_APPROVED, GATING_EFFECT };

