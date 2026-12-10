"use strict";

/**
 * The published page's journey bridge, tested without a browser (research only).
 *
 * The bridge is pure planning: it maps a declaration to the exact dispatch command and the exact local URL, and it
 * reads the choices from a document written from the registry. This test holds those mappings and the registry-derived
 * choices, so a page change cannot silently hand a dispatch a declaration the registry does not declare.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const journey = require("../assets/backtest-engine-v2-journey");
const builder = require("../../scripts/build_engine_journey");

const ROOT = path.resolve(__dirname, "..", "..");
const committed = JSON.parse(fs.readFileSync(path.join(ROOT, builder.OUT), "utf8"));

test("the committed journey document is the registry's own declaration list and reproduces", () => {
  assert.equal(committed.schema_version, builder.SCHEMA_VERSION);
  assert.deepEqual(
    committed.assets.map((asset) => asset.key),
    ["usd-engine-demo", "chf-engine-demo", "usd-tape-demo", "usd-documented-l2l"]
  );
  const documented = committed.assets.find((asset) => asset.key === "usd-documented-l2l");
  assert.deepEqual(documented.tests, ["l2l_documented_reclaim", "l2l_documented_half"]);
  assert.deepEqual(documented.default_tests, ["l2l_documented_reclaim", "l2l_documented_half"]);

  // The document holds routes, not credentials: no field carries a token or a secret.
  const text = JSON.stringify(committed);
  assert.equal(/x-usd-l1-token|api[_-]?key|token"/i.test(text), false);
  assert.equal(Object.keys(committed.routes).sort().join(","), "dispatch,local");

  const check = childProcess.execFileSync(process.execPath, [path.join(ROOT, "scripts", "build_engine_journey.js"), "--check"], {
    cwd: ROOT,
    encoding: "utf8",
    windowsHide: true
  });
  assert.equal(JSON.parse(check).ok, true);
});

test("a declaration maps to the exact dispatch command and local URL", () => {
  const selection = journey.selectionFor(committed, {
    asset: "usd-documented-l2l",
    dataset: "standard",
    tests: "l2l_documented_reclaim",
    validation: "structural"
  });
  // The selection runs the documented rule, so the arming scope is part of the handoff: it is offered, and required.
  assert.deepEqual(selection, {
    asset: "usd-documented-l2l",
    asset_label: "Documented L2L reclaim acceptance fixture (held, left, reclaimed)",
    dataset: "standard",
    tests: "l2l_documented_reclaim",
    validation: "structural",
    arming: null,
    arming_scopes: ["per_line", "first_per_pair"],
    arming_required: true
  });
  // Withheld until the scope is named: `dataset default` is a real scope, so handing it over silently would settle a
  // choice that is not settled.
  assert.equal(journey.dispatchCommand(committed, selection), "");

  const named = journey.selectionFor(committed, {
    asset: "usd-documented-l2l",
    dataset: "standard",
    tests: "l2l_documented_reclaim",
    validation: "structural",
    arming: "first_per_pair"
  });
  assert.equal(
    journey.dispatchCommand(committed, named),
    'gh workflow run engine-run.yml -f asset="usd-documented-l2l" -f dataset="standard" -f ' +
      'tests="l2l_documented_reclaim" -f validation="structural" -f arming="first_per_pair" -f publish=true'
  );
  const url = new URL(journey.localUrl(committed, named));
  assert.equal(url.origin + url.pathname, "http://127.0.0.1:4174/backtest-engine-v2.html");
  assert.equal(url.searchParams.get("asset"), "usd-documented-l2l");
  assert.equal(url.searchParams.get("dataset"), "standard");
  assert.equal(url.searchParams.get("tests"), "l2l_documented_reclaim");
  assert.equal(url.searchParams.get("validation"), "structural");
  assert.equal(url.searchParams.get("arming"), "first_per_pair");

  // "asset default" is the dispatch's own choice, so the command carries the modules the asset defaults to.
  const defaulted = journey.selectionFor(committed, {
    asset: "usd-documented-l2l",
    dataset: "standard",
    tests: "asset default",
    validation: "structural"
  });
  assert.equal(defaulted.tests, "l2l_documented_reclaim,l2l_documented_half");
  // A scope chosen for one selection does not survive into an asset that has no documented rule: the argument is
  // omitted rather than handed over as a value that would change nothing.
  const tape = journey.selectionFor(committed, {
    asset: "usd-tape-demo",
    dataset: "standard",
    tests: "asset default",
    validation: "structural",
    arming: "per_line"
  });
  assert.deepEqual(
    { arming: tape.arming, scopes: tape.arming_scopes, required: tape.arming_required },
    { arming: null, scopes: [], required: false }
  );
  assert.equal(
    journey.dispatchCommand(committed, tape),
    'gh workflow run engine-run.yml -f asset="usd-tape-demo" -f dataset="standard" -f ' +
      'tests="l2l_full_5r,l2l_half_3r" -f validation="structural" -f publish=true'
  );
  assert.equal(new URL(journey.localUrl(committed, tape)).searchParams.get("arming"), null);
});

test("an undeclared dataset falls back to the asset's default, and an undeclared asset yields no handoff", () => {
  const fallback = journey.selectionFor(committed, {
    asset: "chf-engine-demo",
    dataset: "not-a-dataset",
    tests: "four_markets",
    validation: "structural"
  });
  assert.equal(fallback.dataset, "standard");
  assert.equal(journey.selectionFor(committed, { asset: "not-an-asset" }), null);
  assert.equal(journey.dispatchCommand(committed, null), "");
  assert.equal(journey.localUrl(committed, null), "http://127.0.0.1:4174/backtest-engine-v2.html");
  assert.deepEqual(journey.testChoices(null), ["asset default"]);
});

test("the test choices are the asset's own declared modules, never a list typed into the page", () => {
  const asset = committed.assets.find((entry) => entry.key === "usd-documented-l2l");
  assert.deepEqual(journey.testChoices(asset), [
    "asset default",
    "l2l_documented_reclaim",
    "l2l_documented_half",
    "l2l_documented_reclaim,l2l_documented_half"
  ]);
  const tape = committed.assets.find((entry) => entry.key === "usd-tape-demo");
  assert.deepEqual(journey.testChoices(tape), [
    "asset default",
    "l2l_full_5r",
    "l2l_half_3r",
    "extension_probe_half_3r",
    "l2l_full_5r,l2l_half_3r"
  ]);
});
