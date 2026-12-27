'use strict';

// Writes the pre-registered sample of the USD LLM Analysis Challenger V2, before anything is paid for:
//
//   data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json   the record: which sixty-four mornings,
//     in which blinded order, which fifty-four are the balanced primary sample, from which frame, and how
//     the engine and the five markets answered on each;
//   data/usd-layer1-inputs/usd-llm-challenger-v2-snapshots.json   the blinded pack the workflow and the
//     model see, with the research adjudication whole and no date, no engine answer, no outcome and no
//     balanced-sample flag.
//
// Both files are computed from sealed dataset version 12, the verified research adjudication and the
// frozen configs by lib/layer1_backtesting/usd_llm_challenger_v2.js, the same call that fills the
// workflow. `--check` rebuilds both and fails if the committed files are stale, so the record cannot
// drift from the seal or the research document.

const fs = require('node:fs');
const path = require('node:path');

const build = require('./build_usd_llm_challenger_v2_workflow');
const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-selection.json');
const SNAPSHOTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-snapshots.json');

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

// The one way the pack could leak the answer: a morning's date, the withheld half of a row, or a
// balanced-sample flag. The research adjudication inside the pack is checked by the module's own scan.
function assertPackWithholdsAnswer(pack, answerKey, selectionRecord) {
  const packText = JSON.stringify(pack);
  challenger.assertBlinded(pack.sessions, pack.field_order);
  for (const row of selectionRecord.rows) {
    if (packText.includes(row.date)) throw new Error(`the pack carries the date of ${row.session_id}`);
    if (packText.includes(JSON.stringify(row.DXY))) {
      throw new Error(`the pack carries the DXY outcome of ${row.session_id}`);
    }
    const engine = JSON.stringify(row.engine || {});
    if (engine.length > 2 && packText.includes(engine)) {
      throw new Error(`the pack carries the engine answer of ${row.session_id}`);
    }
  }
  const sessionsText = JSON.stringify(pack.sessions);
  for (const flag of ['"balanced"', '"balanced_reason"', '"cohort"', '"engine_hit"', '"engine_miss"']) {
    if (sessionsText.includes(flag)) throw new Error(`the blinded sessions carry ${flag}`);
  }
  if (pack.sessions.length !== answerKey.rows.length) throw new Error('pack and answer key disagree on the sample size');
}

function main() {
  const inputs = build.buildInputs();
  assertPackWithholdsAnswer(inputs.pack, inputs.answerKey, inputs.selectionRecord);
  const selectionText = text(inputs.selectionRecord);
  const snapshotsText = text(inputs.pack);

  if (process.argv.includes('--check')) {
    const stale = [];
    const current = file => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null);
    if (current(SELECTION_FILE) !== selectionText) stale.push(path.relative(ROOT, SELECTION_FILE));
    if (current(SNAPSHOTS_FILE) !== snapshotsText) stale.push(path.relative(ROOT, SNAPSHOTS_FILE));
    if (stale.length) {
      console.error(`${stale.join(' and ')} stale; run node scripts/select_usd_llm_challenger_v2_sample.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({
      ok: true,
      experiment: inputs.selectionRecord.experiment.id,
      sessions: inputs.selectionRecord.rows.length,
      balanced_primary: inputs.selectionRecord.rows.filter(row => row.balanced).length,
      frame: inputs.selectionRecord.frame,
      selection_sha256: build.sha256(selectionText),
      snapshots_sha256: build.sha256(snapshotsText)
    }, null, 2));
    return;
  }

  fs.mkdirSync(INPUTS, { recursive: true });
  fs.writeFileSync(SELECTION_FILE, selectionText, 'utf8');
  fs.writeFileSync(SNAPSHOTS_FILE, snapshotsText, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    experiment: inputs.selectionRecord.experiment.id,
    sessions: inputs.selectionRecord.rows.length,
    cohorts: inputs.selectionRecord.rows.reduce((counts, row) => {
      counts[row.cohort] = (counts[row.cohort] || 0) + 1;
      return counts;
    }, {}),
    balanced_primary: inputs.selectionRecord.rows.filter(row => row.balanced).reduce((counts, row) => {
      counts[row.cohort] = (counts[row.cohort] || 0) + 1;
      return counts;
    }, {}),
    frame: inputs.selectionRecord.frame,
    selection_bytes: selectionText.length,
    snapshots_bytes: snapshotsText.length,
    files: [SELECTION_FILE, SNAPSHOTS_FILE].map(file => path.relative(ROOT, file).replace(/\\/g, '/'))
  }, null, 2));
}

if (require.main === module) main();

module.exports = { SELECTION_FILE, SNAPSHOTS_FILE, assertPackWithholdsAnswer };
