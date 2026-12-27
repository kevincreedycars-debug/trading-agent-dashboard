'use strict';

// Read-only preview of the built USD LLM Analysis Challenger V2. Nothing here is registered, sent or
// written: the script rebuilds the V2 inputs in memory and prints what the owner is shown before the
// one paid call:
//
//   1. the research adjudication's identity and coverage: the registered document the payload carries
//      whole, its digest, its byte and line count, its sections, its 25 factor sections and its 182
//      probes, and the leakage scan the build ran over it;
//   2. the prompt boundary: session count, fields, supplied and absent cells, characters and digests of
//      the two messages the model node sends;
//   3. the sample: the extended pool of 64 untested mornings (27 engine hits, 37 engine misses), the
//      balanced primary sample of 54 (27 hits and the 27 seed-drawn misses), and the two mornings that
//      fall inside the 41-session ladder window;
//   4. the engine's own answers on the sample, so the comparison can be read against them.
//
//   node scripts/preview_usd_llm_challenger_v2.js [--json]

const build = require('./build_usd_llm_challenger_v2_workflow');

function main() {
  const inputs = build.buildInputs();
  const { pack, answerKey, selectionRecord, adjudication } = inputs;
  const prompts = build.promptsOf(pack);
  const balancedRows = selectionRecord.rows.filter(row => row.balanced);
  const ladderRows = selectionRecord.rows.filter(row => row.ladder_eligible);
  const summary = {
    experiment: selectionRecord.experiment,
    adjudication: {
      document_id: adjudication.document_id,
      title: adjudication.title,
      repo_path: adjudication.repo_path,
      source_commit: adjudication.source_commit,
      sha256: adjudication.sha256,
      bytes: adjudication.bytes,
      lines: adjudication.lines,
      characters: adjudication.characters,
      headings: adjudication.headings.length,
      top_level_sections: adjudication.headings.filter(heading => /^\d+\.\s/.test(heading) || /^Complete candidate/.test(heading)),
      factor_sections: adjudication.factor_sections.length,
      probes: adjudication.probes,
      leakage_scan: pack.research_adjudication.leakage_scan,
      supplied_whole: pack.research_adjudication.text === adjudication.text
    },
    prompts: {
      stats: prompts.prompt_stats,
      system_sha256: build.sha256(prompts.system_prompt),
      user_prompt_sha256: build.sha256(prompts.user_prompt),
      pack_sha256: build.sha256(JSON.stringify(pack)),
      answer_key_sha256: build.sha256(JSON.stringify(answerKey))
    },
    sample: {
      frame: selectionRecord.frame,
      excluded_v1: selectionRecord.exclusion.sessions,
      untested_pool: selectionRecord.untested_pool,
      extended: selectionRecord.rows.length,
      extended_cohorts: selectionRecord.rows.reduce((counts, row) => {
        counts[row.cohort] = (counts[row.cohort] || 0) + 1;
        return counts;
      }, {}),
      balanced_primary: balancedRows.length,
      balanced_cohorts: balancedRows.reduce((counts, row) => {
        counts[row.cohort] = (counts[row.cohort] || 0) + 1;
        return counts;
      }, {}),
      balanced_dates: balancedRows.map(row => row.date).sort(),
      ladder_eligible_in_sample: ladderRows.map(row => ({ session_id: row.session_id, date: row.date, balanced: row.balanced })),
      ladder_eligible_sessions: selectionRecord.l2l.ladder_eligible_sessions.length,
      engine_trades_in_sample: selectionRecord.rows.filter(row => row.engine.trade).length,
      engine_abstained_with_direction_in_sample: selectionRecord.rows.filter(row => !row.engine.trade).length
    }
  };
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  printSummary(summary);
}

function printSummary(summary) {
  console.log('USD LLM Analysis Challenger V2 - read-only preview');
  console.log('');
  console.log('research adjudication the payload carries whole:');
  console.log('  ' + summary.adjudication.document_id + ' (' + summary.adjudication.title + ')');
  console.log('  sha256 ' + summary.adjudication.sha256 + ', ' + summary.adjudication.bytes + ' bytes, ' + summary.adjudication.lines + ' lines');
  console.log('  sections: ' + summary.adjudication.top_level_sections.length + ' top-level, ' + summary.adjudication.factor_sections + ' factor sections, ' + summary.adjudication.probes + ' probes');
  console.log('  leakage scan: ' + JSON.stringify(summary.adjudication.leakage_scan));
  console.log('  pack text equals the registered document: ' + summary.adjudication.supplied_whole);
  console.log('');
  console.log('prompt boundary:');
  console.log('  sessions ' + summary.prompts.stats.sessions + ', fields ' + summary.prompts.stats.fields + ', supplied cells ' + summary.prompts.stats.supplied_cells + ', absent cells ' + summary.prompts.stats.absent_cells);
  console.log('  system ' + summary.prompts.stats.system_chars + ' chars, user prompt ' + summary.prompts.stats.user_prompt_chars + ' chars (of which the research adjudication ' + summary.prompts.stats.research_adjudication_chars + ')');
  console.log('  system sha256 ' + summary.prompts.system_sha256);
  console.log('  user prompt sha256 ' + summary.prompts.user_prompt_sha256);
  console.log('');
  console.log('sample:');
  console.log('  frame ' + summary.sample.frame.sessions + ' (' + summary.sample.frame.engine_hit + ' engine hits, ' + summary.sample.frame.engine_miss + ' engine misses); V1 used ' + summary.sample.excluded_v1 + ' of them');
  console.log('  extended sample: ' + summary.sample.extended + ' mornings ' + JSON.stringify(summary.sample.extended_cohorts));
  console.log('  balanced primary sample: ' + summary.sample.balanced_primary + ' mornings ' + JSON.stringify(summary.sample.balanced_cohorts));
  console.log('  ladder-eligible mornings in the sample: ' + summary.sample.ladder_eligible_in_sample.map(entry => entry.session_id + ' ' + entry.date + (entry.balanced ? ' (balanced)' : '')).join(', '));
  console.log('  engine answers on the sample: trade ' + summary.sample.engine_trades_in_sample + ', abstained with a direction held ' + summary.sample.engine_abstained_with_direction_in_sample);
  console.log('');
  console.log('balanced primary sample dates: ' + summary.sample.balanced_dates.join(', '));
}

if (require.main === module) main();

module.exports = { main, build };
