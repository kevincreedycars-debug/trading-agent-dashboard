'use strict';

// Exports the USD LLM Analysis Challenger V2 assessments in the shape the existing backtester reads,
// for the two L2L mechanics tests (full L2L 5R and half L2L 3R).
//
// Input: the run's own output, saved from n8n as JSON. Either node's output is accepted:
//   - the "Validate assessment" output  { assessment: [...64 answers...], validation, model }
//   - the "Compare against the engine" output { diagnostic: { rows: [...] }, model, ... } - the per-session
//     LLM answers are read from diagnostic.rows[].llm
//
// Output: data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json, whose per_session rows
// carry the engine's answer under the executable record's own field names (date, outcome, direction,
// band, net_score, failed_checks, usable_signals, usable_families, gate, gate_value, calendar_staged,
// plus trade) and the challenger's answer under `challenger` (direction, band = conviction, trade,
// key_factors, counter_narrative, rationale, abstention_reason). The L2L block names the 41 sessions the
// archived ladder can price, the overlap with this sample, and the one side rule both models are mapped
// through.
//
//   node scripts/export_usd_llm_challenger_v2_assessments.js --run <run.json> [--out <file>]
//   node scripts/export_usd_llm_challenger_v2_assessments.js --check --run <run.json>
//
// Research only. Nothing here is a verdict, a position or an order, and nothing calls a model.

const fs = require('node:fs');
const path = require('node:path');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');

const ROOT = path.resolve(__dirname, '..');
const SELECTION_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-llm-challenger-v2-selection.json');
const OUT_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-llm-challenger-v2-assessment-export.json');
const PHASE22_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-25f-v12-phase22-execution-results-v1.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-assessment-export-v1';

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return challenger.sha256(value);
}

/** The 64 answers, read from whichever node output was saved. */
function assessmentFromRun(run) {
  if (Array.isArray(run && run.assessment)) return run.assessment;
  const rows = run && run.diagnostic && Array.isArray(run.diagnostic.rows) ? run.diagnostic.rows : null;
  if (rows) {
    return rows.map(row => Object.assign({ session_id: row.session_id }, row.llm));
  }
  throw new Error('the run file carries neither a Validate output (assessment) nor a Compare output (diagnostic.rows)');
}

/**
 * Builds the export document from the committed selection record, the run output and the Phase 22
 * results. Pure: nothing is read from disk here.
 */
function buildExport({ selectionRecord, run, selectionSha256, runSha256, phase22, adjudication }) {
  const assessment = assessmentFromRun(run);
  if (assessment.length !== selectionRecord.rows.length) {
    throw new Error(`the run carries ${assessment.length} answers, the selection record ${selectionRecord.rows.length} mornings`);
  }
  const byId = new Map(assessment.map(answer => [String(answer.session_id).toUpperCase(), answer]));
  const ladderEligible = selectionRecord.l2l.ladder_eligible_sessions;
  const rows = selectionRecord.rows.map(row => {
    const answer = byId.get(row.session_id);
    if (!answer) throw new Error(`the run carries no answer for ${row.session_id}`);
    const engine = row.engine;
    return {
      session_id: row.session_id,
      date: row.date,
      balanced: row.balanced,
      ladder_eligible: row.ladder_eligible,
      // Engine side, in the executable record's own field names.
      outcome: engine.outcome,
      direction: engine.direction,
      band: engine.band,
      net_score: engine.net_score,
      failed_checks: engine.failed_checks,
      usable_signals: engine.usable_signals,
      usable_families: engine.usable_families,
      gate: engine.gate,
      gate_value: engine.gate_value,
      calendar_staged: engine.calendar_staged,
      trade: engine.trade,
      // Challenger side, with the comparable fields named as the engine's are.
      challenger: {
        direction: answer.direction,
        band: answer.conviction === undefined ? null : answer.conviction,
        trade: answer.trade === true,
        key_factors: answer.key_factors || [],
        counter_narrative: answer.counter_narrative || '',
        rationale: answer.rationale || '',
        abstention_reason: answer.abstention_reason === undefined ? null : answer.abstention_reason
      }
    };
  });
  const overlap = rows.filter(row => row.ladder_eligible).map(row => ({ session_id: row.session_id, date: row.date, balanced: row.balanced }));
  const count = predicate => rows.filter(row => predicate(row.challenger)).length;
  return {
    schema_version: SCHEMA,
    built_on: challenger.EXPERIMENT.built_on,
    research_only: true,
    purpose:
      'the USD LLM Analysis Challenger V2 assessments over the 64 untested DXY-scored mornings, exported in the ' +
      'shape the existing backtester reads so the two L2L mechanics tests can be run on them with the identical ' +
      'Phase 22 bid/ask tapes, three-leg reclaim and archived pre-session ladder',
    source: {
      selection_record: 'data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json',
      selection_sha256: selectionSha256,
      run_file_sha256: runSha256,
      phase22_results: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json',
      phase22_executable_sha256: phase22.source.executable_sha256,
      adjudication_sha256: adjudication.sha256
    },
    experiment: selectionRecord.experiment,
    adjudication: {
      document_id: adjudication.document_id,
      sha256: adjudication.sha256,
      bytes: adjudication.bytes,
      lines: adjudication.lines
    },
    model: run && run.model ? {
      provider: run.model.provider === undefined ? null : run.model.provider,
      model_id: run.model.model_id === undefined ? null : run.model.model_id,
      api: run.model.api === undefined ? null : run.model.api,
      reasoning_effort: run.model.reasoning_effort === undefined ? null : run.model.reasoning_effort,
      returned_model: run.model.returned_model === undefined ? null : run.model.returned_model,
      tokens: run.model.tokens === undefined ? null : run.model.tokens
    } : null,
    assessment_contract: {
      direction: 'BULLISH, BEARISH or NO_CALL',
      band: 'the analyst\u2019s own conviction, 1 to 5, null on NO_CALL',
      trade: 'the analyst\u2019s own yes or no, read as given',
      extra_fields: ['key_factors', 'counter_narrative', 'rationale', 'abstention_reason']
    },
    l2l: {
      module: 'lib/layer1_backtesting/usd_llm_challenger_v2_l2l.js',
      version: l2l.VERSION,
      ladder_rule:
        'a session may be priced only by the latest archived snapshot stamped before its 05:00 London start; no level ' +
        'is invented, snapped or extrapolated',
      rules: l2l.RULES.slice(),
      arming: l2l.ARMING,
      side_of_direction: l2l.SIDE_OF_DIRECTION,
      side_rule: l2l.SIDE_RULE,
      gates: { primary: 'directional', secondary: 'trade' },
      eligible_sessions: ladderEligible.slice(),
      eligible_count: ladderEligible.length,
      overlap_sessions: overlap,
      overlap_count: overlap.length,
      note:
        'the L2L simulation reads this export, the Phase 22 bid/ask tapes and the archived ladder through ' +
        'scripts/build_usd_llm_challenger_v2_l2l.js; the tapes stay in the private research store'
    },
    per_session: rows,
    summary: {
      sessions: rows.length,
      balanced_primary: rows.filter(row => row.balanced).length,
      challenger_directions: {
        BULLISH: count(challengerRow => challengerRow.direction === 'BULLISH'),
        BEARISH: count(challengerRow => challengerRow.direction === 'BEARISH'),
        NO_CALL: count(challengerRow => challengerRow.direction === 'NO_CALL')
      },
      challenger_trades: count(challengerRow => challengerRow.trade === true),
      challenger_abstention_reasons: rows.reduce((reasons, row) => {
        if (row.challenger.abstention_reason !== null) {
          reasons[row.challenger.abstention_reason] = (reasons[row.challenger.abstention_reason] || 0) + 1;
        }
        return reasons;
      }, {}),
      engine_trades: rows.filter(row => row.trade).length,
      ladder_overlap: overlap.map(entry => entry.date)
    }
  };
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a file path`);
  return value;
}

function main() {
  const runFile = argValue('--run');
  if (!runFile) {
    console.error('usage: node scripts/export_usd_llm_challenger_v2_assessments.js --run <run.json> [--out <file>] [--check]');
    process.exit(1);
  }
  const runText = fs.readFileSync(path.resolve(runFile), 'utf8').replace(/^\uFEFF/, '');
  const run = JSON.parse(runText);
  const selectionText = fs.readFileSync(SELECTION_FILE, 'utf8').replace(/^\uFEFF/, '');
  const selectionRecord = JSON.parse(selectionText);
  const phase22 = JSON.parse(fs.readFileSync(PHASE22_FILE, 'utf8').replace(/^\uFEFF/, ''));
  const adjudication = challenger.verifyAdjudication(ROOT);
  const exportDoc = buildExport({
    selectionRecord,
    run,
    selectionSha256: sha256(selectionText),
    runSha256: sha256(runText),
    phase22,
    adjudication
  });
  const outFile = argValue('--out') || OUT_FILE;
  const outputText = text(exportDoc);
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current !== outputText) {
      console.error(`${path.relative(ROOT, outFile)} is stale against this run; rebuild the export without --check`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, export: path.relative(ROOT, outFile), sha256: sha256(outputText) }, null, 2));
    return;
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, outputText, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    export: path.relative(ROOT, outFile).replace(/\\/g, '/'),
    bytes: outputText.length,
    sha256: sha256(outputText),
    sessions: exportDoc.summary.sessions,
    balanced_primary: exportDoc.summary.balanced_primary,
    challenger_directions: exportDoc.summary.challenger_directions,
    challenger_trades: exportDoc.summary.challenger_trades,
    ladder_overlap: exportDoc.summary.ladder_overlap
  }, null, 2));
}

if (require.main === module) main();

module.exports = { SCHEMA, OUT_FILE, SELECTION_FILE, assessmentFromRun, buildExport };
