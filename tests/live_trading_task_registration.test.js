"use strict";

// What a registration would write, proved without registering anything. `-Show` builds the two command lines and the
// plan in memory and writes neither the wrapper nor the task, so these cases can run against the working tree on any
// machine with PowerShell and answer the one question that has actually been got wrong before: which caps the live
// lane carries. The owner removed the strategy-imposed daily entry limit on all three accounts on 2026-11-14, so a
// registration that names no `-MaxPerDay` has to state `--max-per-day unlimited` - the word, not an absent flag, so
// that a restart or a re-registration cannot quietly bring four a day back.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const script = path.join(root, "scripts", "register-live-trading-trader-task.ps1");
const windowsOnly = process.platform === "win32" ? test : test.skip;

function show(extraArgs, { taskName = "LiveTradingTraderTick-RegistrationProbe" } = {}) {
  const run = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      script,
      "-Show",
      "-TaskName",
      taskName,
      ...extraArgs
    ],
    { cwd: root, encoding: "utf8", timeout: 120000 }
  );
  return { code: run.status, out: `${run.stdout || ""}`, err: `${run.stderr || ""}` };
}

// Lane 1's registration as the lanes file states it: its own row names the session-wide put-back gate since the
// owner's ruling of 2026-12-05, and a registration that leaves the flag off is the one the file refuses. Stated here
// once so each case below is about the thing it names rather than about the gate.
function lane1Registration() {
  return ["-Lane", "ftmo-1", "-ReentrySequence"];
}

windowsOnly("a registration that names no cap writes the loop's own no-cap, and never four a day", () => {
  const run = show(lane1Registration());

  assert.equal(run.code, 0, run.err || run.out);
  // The plan's own row, then the command line the task would actually carry.
  assert.match(run.out, /max_per_day\s+=\s+unlimited \(no strategy cap, owner 2026-11-14\)/);
  assert.match(run.out, /--max-per-day unlimited/);
  // The removed default must not survive anywhere on the line: four entries a day was a count kept beside the rule.
  assert.doesNotMatch(run.out, /--max-per-day 4(\s|")/);
});

windowsOnly("a hand cap is written only when it is asked for, and the plan states it as one", () => {
  const run = show([...lane1Registration(), "-MaxPerDay", "2"]);

  assert.equal(run.code, 0, run.err || run.out);
  assert.match(run.out, /max_per_day\s+=\s+2/);
  assert.match(run.out, /--max-per-day 2(\s|")/);
  assert.doesNotMatch(run.out, /--max-per-day unlimited/);
});

windowsOnly("lane 3's registration keeps the blind rule, its own magic, its identity file and the publisher", () => {
  // The publisher path is this checkout and the identity file is a throwaway one, so the resolution the script performs
  // is the one a host would perform rather than a stub: both have to exist before a task may name them.
  const fs = require("node:fs");
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "registration-identity-"));
  const identityPath = path.join(dir, "lane-ftmo3-identity.json");
  fs.writeFileSync(identityPath, JSON.stringify({ login: 1, server: "FTMO-Server3" }), "utf8");

  const run = show([
    "-Lane",
    "ftmo-3",
    "-Blind",
    "-Magic",
    "20261006",
    "-ExpectIdentity",
    identityPath,
    "-Published",
    root,
    "-Arm"
  ]);

  assert.equal(run.code, 0, run.err || run.out);
  const loop = run.out.split(/\r?\n/).find(line => line.includes("run-live-trading-trader.js"));
  assert.ok(loop, "the plan states the loop command line it would write");
  assert.match(loop, /--lane "?ftmo-3"?/);
  assert.match(loop, /--blind /);
  assert.match(loop, /--magic 20261006/);
  const quotedIdentity = identityPath.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  assert.match(loop, new RegExp(`--expect-identity "?${quotedIdentity}"?`));
  assert.match(loop, /--published "/);
  assert.match(loop, /--max-per-day unlimited/);
  assert.match(run.out, /rule\s+=\s+blind: two watched lines, no Layer 1 call/);
});

windowsOnly("a called lane cannot be registered with the blind rule, and the refusal names the flag", () => {
  // -Blind against a lane whose row trades the Layer 1 call would write a command line its own account does not
  // describe. The plan is refused before anything is written, and the message is what tells the operator which flag.
  const run = show(["-Lane", "ftmo-1", "-Blind"]);

  assert.notEqual(run.code, 0);
  assert.match(`${run.err}${run.out}`, /-Blind/);
});

windowsOnly("lane 2 enters on lane 1's gate, and a registration that writes any other gate is refused", () => {
  // The owner's ruling of 2026-12-05 (R1): FTMO 1 is the reference model, so FTMO 2 re-enters on lane 1's
  // session-wide window and carries no crossing-after-exit restriction of its own. The parity is a value in the lanes
  // file, and the registration is where a command line that disagrees with it stops: a lane that kept the old
  // `--reentry-crossing` would be entering on a different rule while every other row of its task read the same.
  const fs = require("node:fs");
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "registration-identity-"));
  const identityPath = path.join(dir, "lane-ftmo2-identity.json");
  fs.writeFileSync(identityPath, JSON.stringify({ login: 2, server: "FTMO-Server3" }), "utf8");
  const lane2 = ["-Lane", "ftmo-2", "-Grid", "half", "-RMultiple", "3", "-Magic", "20261005", "-ExpectIdentity", identityPath, "-Standing", "bounded"];

  const agreed = show([...lane2, "-ReentrySequence"]);
  assert.equal(agreed.code, 0, agreed.err || agreed.out);
  const loop = agreed.out.split(/\r?\n/).find(line => line.includes("run-live-trading-trader.js"));
  assert.ok(loop, "the plan states the loop command line it would write");
  assert.match(loop, /--reentry-sequence /, "lane 1's gate, on lane 2");
  assert.doesNotMatch(loop, /--reentry-crossing/, "and not the crossing window R1 withdrew");
  assert.match(agreed.out, /put_back_gate\s+=\s+sequence/);
  // The level rule of 2026-12-08: lane 2 prices inside the morning range, and the plan says which rule it wrote.
  assert.match(loop, /--standing bounded /, "lane 2's own level rule is in the task");
  assert.match(agreed.out, /level_rule\s+=\s+bounded/);
  // A missing -Standing would register lane 2 on the reference model, so the registration refuses and names the flag.
  const withoutRule = show([...lane2.filter((token, index, all) => token !== "-Standing" && all[index - 1] !== "-Standing"), "-ReentrySequence"]);
  assert.notEqual(withoutRule.code, 0);
  assert.match(`${withoutRule.err}${withoutRule.out}`, /-Standing bounded/);

  // The gate the lane carried from 2026-11-11, which the same row now refuses.
  const crossing = show([...lane2, "-ReentryCrossing"]);
  assert.notEqual(crossing.code, 0);
  assert.match(`${crossing.err}${crossing.out}`, /put-back gate/);
  assert.match(`${crossing.err}${crossing.out}`, /-ReentrySequence/, "and the message names the flag to pass instead");

  // And no gate at all, which is a loosed put-back rather than a different one.
  const ungated = show(lane2);
  assert.notEqual(ungated.code, 0);
  assert.match(`${ungated.err}${ungated.out}`, /put-back gate/);
});

windowsOnly("a row that states a gate this file does not know is refused rather than registered", () => {
  // The row is read, not guessed at: a typo in it would otherwise be a lane registered with whatever the operator
  // happened to pass, which is the failure the comparison exists to prevent. The root is a throwaway one carrying only
  // what the script checks before it reads the row - the runner it would write into the task - so nothing here can
  // touch a live file.
  const fs = require("node:fs");
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "registration-lanes-"));
  fs.mkdirSync(path.join(dir, "config"), { recursive: true });
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(dir, "scripts", "run-live-trading-trader.js"), "// placeholder for the plan's own path check\n", "utf8");
  fs.mkdirSync(path.join(dir, "tools", "mt5-bridge"), { recursive: true });
  fs.writeFileSync(path.join(dir, "tools", "mt5-bridge", "live-trading-order.py"), "# placeholder for the plan's own path check\n", "utf8");
  fs.writeFileSync(
    path.join(dir, "config", "live-trading-lanes.json"),
    JSON.stringify({
      lanes: [{ id: "ftmo-1", root: ".", magic: 20261004, strategy: { grid: "full", r_multiple: 5, reentry: "sequenz" } }]
    }),
    "utf8"
  );

  const run = show(["-RepoRoot", dir, "-Lane", "ftmo-1", "-ReentrySequence"]);
  assert.notEqual(run.code, 0);
  assert.match(`${run.err}${run.out}`, /strategy\.reentry/);
  assert.match(`${run.err}${run.out}`, /sequenz/);
});

windowsOnly("-Show registers nothing and writes no wrapper", () => {
  const before = (() => {
    try {
      return require("node:fs").readFileSync(path.join(root, "tmp", "live-trading-trader-run.cmd"), "utf8");
    } catch {
      return null;
    }
  })();
  const run = show([...lane1Registration(), "-Arm"]);

  assert.equal(run.code, 0, run.err || run.out);
  const after = (() => {
    try {
      return require("node:fs").readFileSync(path.join(root, "tmp", "live-trading-trader-run.cmd"), "utf8");
    } catch {
      return null;
    }
  })();
  assert.equal(after, before, "a read-only plan leaves the live wrapper exactly as it found it");
  // And the armed flag is stated as a plan, not applied.
  assert.match(run.out, /armed\s+=\s+true/);
});
