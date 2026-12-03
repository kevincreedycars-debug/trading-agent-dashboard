"use strict";
/**
 * Rebuild the three derived artefacts until they are a fixed point.
 *
 * `input-status-v1.json` records the screen's digest, and the screen embeds the input path built from the status and
 * reconciliation artefacts, so a single ordered pass cannot be stable: the screen has to be rebuilt after the status
 * file that describes it. Two or three passes reach a fixed point; this stops at six and fails loudly rather than
 * looping.
 *
 * `n8n-execution-evidence-v1.json` belongs in the chain as well: it reads the screen's H1 identity and test
 * definitions, and the reconciliation artefact records its digest. It runs first in every pass, because it reads only
 * fields the screen does not get from the reconciliation, so its own output is stable within a pass and the chain
 * closes instead of oscillating.
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const STEPS = [
  ["node", ["scripts/build_usd_l1_n8n_evidence.js"]],
  ["node", ["scripts/build_input_status.js"]],
  ["node", ["scripts/build_input_reconciliation.js"]],
  ["node", ["scripts/build_backtesting_screen.js"]],
  // Readiness records the screen's digest, so it follows the screen in the same pass.
  ["node", ["scripts/build_usd_l1_market_readiness.js"]],
  // The gatherer status the Backtest Engine v2 tree reads is a projection of the screen's own progress block, so it
  // is written after the screen and checked in the same fixed-point loop.
  ["node", ["lib/layer1_backtesting/gatherer_status.js"]],
];
const CHECKS = [
  ["node", ["scripts/build_usd_l1_input_contract.js", "--check"]],
  ["node", ["scripts/build_usd_l1_n8n_evidence.js", "--check"]],
  ["node", ["scripts/build_input_status.js", "--check"]],
  ["node", ["scripts/build_input_reconciliation.js", "--check"]],
  ["node", ["scripts/build_backtesting_screen.js", "--check"]],
  ["node", ["scripts/build_usd_l1_market_readiness.js", "--check"]],
  ["node", ["lib/layer1_backtesting/gatherer_status.js", "--check"]],
];

function run(args) {
  return execFileSync(args[0], args.slice(1), { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

let converged = false;
for (let pass = 1; pass <= 6 && !converged; pass += 1) {
  for (const [command, args] of STEPS) run([command, ...args]);
  try {
    for (const [command, args] of CHECKS) run([command, ...args]);
    converged = true;
    console.log(`fixed point reached after ${pass} pass(es)`);
  } catch (error) {
    if (pass === 6) {
      console.error(error.stdout || error.message);
      process.exitCode = 1;
    }
  }
}
if (converged) for (const [command, args] of CHECKS) process.stdout.write(run([command, ...args]));
