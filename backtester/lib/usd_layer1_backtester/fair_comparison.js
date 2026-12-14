"use strict";

// A comparison is only fair when both runs are asked the same question. This module applies one rule to
// the two committed USD Layer 1 runs: score only the London sessions both runs actually stored, only the
// markets both runs actually have outcomes for, and only the mornings on which both runs made a
// directional call that cleared the same frozen no-trade band. BT001 is the original USD baseline; the
// second arm is the USD 25-factor research replay (`USD-L1-25F-H1-v0.1.0`, directional arm). BT002 stays
// pending: this replay comes from a local research script, not an approved BT002 executable run, so its
// figures are labelled with the replay's own name and never as a BT002 result. H1 is the historical input
// audit, not a third arm, so it is reported beside the comparison and never inside its denominator.

const BAND_RULE = "20th percentile of the absolute 05:00-to-05:00 move over development dates, frozen before the unseen dates and applied unchanged";
const DECISION_CLOCK = "05:00 Europe/London";
const EVALUATION_CLOCK = "05:00 Europe/London on the next local calendar date";
const LABELS = Object.freeze({
  comparison_title: "BT001 vs USD 25-factor research replay · fair comparison",
  bt001_short: "BT001",
  bt001_label: "BT001 · Original USD baseline",
  bt002_short: "BT002",
  bt002_label: "BT002 pending · USD 25-factor research replay",
  h1_short: "H1",
  h1_label: "H1 · Historical input audit"
});

// What the second arm actually is. The 52.97% (241/455) figure comes from this run, not from an approved
// BT002 executable run, so the comparison names the experiment, its executable, its inputs and its status.
const EXPERIMENT = Object.freeze({
  id: "usd-25-factor-research",
  label: "USD 25-factor research replay",
  model: "USD-L1-25F-H1-v0.1.0",
  model_key: "usd_l1_25f_h1",
  model_source: "backtester/packages/USD-L1-25F-H1-v0.1.0/models.js",
  arm: "directional",
  arm_note: "the declared arm blocks every morning because no archived release calendar is staged; the directional arm reports the same votes, families, deadband and bands with the calendar gate unsatisfied and the trade flag withheld",
  executable: "backtester/scripts/run_usd_25f_h1_521.js",
  dataset: "data/usd-layer1-inputs/window-v1.json",
  input_evidence: "data/usd-layer1-backtester/h1-v1/",
  run: "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json",
  board_backtest: "usd-25-factor-research",
  board_label: "USD 25-factor backtest",
  bt002_status: "pending",
  note: "BT002 is still pending: this arm is the USD-L1-25F-H1-v0.1.0 directional research replay from a local script, not an approved BT002 executable run. Its figures are reported under the research replay's own name and are not a BT002 result."
});

function unique(values) {
  return [...new Set(values)];
}

function weekdayCount(start, end) {
  if (!start || !end) return 0;
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime()) || cursor > last) return 0;
  let count = 0;
  while (cursor <= last) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

function round(value, places = 4) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function normalQuantile(p) {
  // Acklam's inverse normal CDF keeps the interval reproducible without adding a dependency.
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const high = 1 - low;
  if (p <= 0 || p >= 1) throw new Error("normalQuantile requires a probability strictly between 0 and 1");
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > high) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function binomial(n, k) {
  let value = 1;
  for (let index = 1; index <= k; index += 1) value = (value * (n - k + index)) / index;
  return value;
}

function mcnemarExactP(onlyA, onlyB) {
  const discordant = onlyA + onlyB;
  if (!discordant) return 1;
  const tail = Math.min(onlyA, onlyB);
  let probability = 0;
  for (let index = 0; index <= tail; index += 1) {
    probability += binomial(discordant, index) / 2 ** discordant;
  }
  return Math.min(1, probability * 2);
}

function bt001Status(session, market) {
  return (session && session.results && session.results.current && session.results.current[market]) || "no_outcome";
}

function bt002Status(row, market) {
  if (!row || !row.directional || row.directional.direction === "NO_CALL") return "no_call";
  return (row.results && row.results[market]) || "no_outcome";
}

function missingInputs(row) {
  return row && Array.isArray(row.inputs_missing) ? row.inputs_missing : [];
}

function isScored(status) {
  return status === "hit" || status === "miss";
}

function buildComparison({ runV1, run25f, inputStatus } = {}) {
  if (!runV1 || !run25f) throw new Error("buildComparison needs both committed runs");
  const bt001Rows = runV1.sessions || [];
  const bt002Rows = run25f.rows || [];
  const bt001ByDate = new Map(bt001Rows.map(row => [row.date, row]));
  const bt002ByDate = new Map(bt002Rows.map(row => [row.date, row]));
  const bt001Dates = bt001Rows.map(row => row.date).filter(Boolean).sort();
  const bt002Dates = bt002Rows.map(row => row.date).filter(Boolean).sort();
  const sharedDates = bt001Dates.filter(date => bt002ByDate.has(date));

  const overlapStart = sharedDates[0] || null;
  const overlapEnd = sharedDates[sharedDates.length - 1] || null;
  const plannedSessions = weekdayCount(overlapStart, overlapEnd);
  const bt001Markets = unique(bt001Rows.flatMap(row => Object.keys((row.results && row.results.current) || {}))).sort();
  const bt002AllMarkets = unique(bt002Rows.flatMap(row => Object.keys(row.results || {}).filter(key => !key.endsWith("_move_pct")))).sort();
  const declared = (run25f.outcomes && run25f.outcomes.markets) || [];
  const declaredMarkets = declared.map(item => item.key).sort();
  const absentMarkets = (run25f.outcomes && run25f.outcomes.markets_absent || []).map(item => item.key).sort();
  const presentMarkets = declared.filter(item => !item.outcome_absent).map(item => item.key);
  const sharedMarkets = bt001Markets.filter(market => presentMarkets.includes(market));
  const scoringMarkets = sharedMarkets.filter(market => bt002AllMarkets.includes(market));
  const excludedMarkets = bt001Markets
    .filter(market => !scoringMarkets.includes(market))
    .map(market => ({ market, reason: absentMarkets.includes(market) ? "No BT002 outcome tape for this market" : "No BT002 market result in the committed run" }));

  const bt002First = bt002Dates[0] || null;
  const bt002Last = bt002Dates[bt002Dates.length - 1] || null;
  const bt001Last = bt001Dates[bt001Dates.length - 1] || null;
  const bt001OnlyDates = bt001Dates.filter(date => !bt002ByDate.has(date));
  const bt002OnlyDates = bt002Dates.filter(date => !bt001ByDate.has(date));

  const cells = [];
  let bt001CalledMornings = 0;
  let bt002CalledMornings = 0;
  let bt001IncompleteMornings = 0;
  let bt002IncompleteMornings = 0;
  const bt001MissingByInput = {};
  const bt002MissingByInput = {};
  const byMarket = {};
  for (const market of scoringMarkets) {
    byMarket[market] = { market, compared_mornings: 0, bt001_hits: 0, bt001_misses: 0, bt001_flats: 0, bt001_no_calls: 0, bt001_no_outcomes: 0, bt002_hits: 0, bt002_misses: 0, bt002_flats: 0, bt002_no_calls: 0, bt002_no_outcomes: 0, paired: 0, bt001_only_correct: 0, bt002_only_correct: 0, neither_correct: 0, both_correct: 0 };
  }
  for (const date of sharedDates) {
    const bt001 = bt001ByDate.get(date);
    const bt002 = bt002ByDate.get(date);
    for (const market of scoringMarkets) {
      const bt001Cell = bt001Status(bt001, market);
      const bt002Cell = bt002Status(bt002, market);
      cells.push({ date, market, bt001: bt001Cell, bt002: bt002Cell });
      const tally = byMarket[market];
      tally.compared_mornings += 1;
      if (bt001Cell === "hit") tally.bt001_hits += 1;
      else if (bt001Cell === "miss") tally.bt001_misses += 1;
      else if (bt001Cell === "flat") tally.bt001_flats += 1;
      else if (bt001Cell === "no_call") tally.bt001_no_calls += 1;
      else tally.bt001_no_outcomes += 1;
      if (bt002Cell === "hit") tally.bt002_hits += 1;
      else if (bt002Cell === "miss") tally.bt002_misses += 1;
      else if (bt002Cell === "flat") tally.bt002_flats += 1;
      else if (bt002Cell === "no_call") tally.bt002_no_calls += 1;
      else tally.bt002_no_outcomes += 1;
      if (isScored(bt001Cell) && isScored(bt002Cell)) {
        tally.paired += 1;
        if (bt001Cell === "hit" && bt002Cell === "hit") tally.both_correct += 1;
        else if (bt001Cell === "hit") tally.bt001_only_correct += 1;
        else if (bt002Cell === "hit") tally.bt002_only_correct += 1;
        else tally.neither_correct += 1;
      }
    }
    if (scoringMarkets.some(market => bt001Status(bt001, market) !== "no_call")) bt001CalledMornings += 1;
    if (bt002 && bt002.directional && bt002.directional.direction && bt002.directional.direction !== "NO_CALL") bt002CalledMornings += 1;
    const bt001Missing = missingInputs(bt001);
    const bt002Missing = missingInputs(bt002);
    if (bt001Missing.length) bt001IncompleteMornings += 1;
    if (bt002Missing.length) bt002IncompleteMornings += 1;
    for (const key of bt001Missing) bt001MissingByInput[key] = (bt001MissingByInput[key] || 0) + 1;
    for (const key of bt002Missing) bt002MissingByInput[key] = (bt002MissingByInput[key] || 0) + 1;
  }

  const marketTallies = Object.values(byMarket);
  const paired = marketTallies.reduce((sum, market) => sum + market.paired, 0);
  const bt001OnlyCorrect = marketTallies.reduce((sum, market) => sum + market.bt001_only_correct, 0);
  const bt002OnlyCorrect = marketTallies.reduce((sum, market) => sum + market.bt002_only_correct, 0);
  const bothCorrect = marketTallies.reduce((sum, market) => sum + market.both_correct, 0);
  const neitherCorrect = marketTallies.reduce((sum, market) => sum + market.neither_correct, 0);
  // Both numerators are counted on the same paired cell. Otherwise a hit on a morning the other run did
  // not call, or BT002's extra DXY market, would leak into a comparison defined only on shared ground.
  const bt001PairedHits = bothCorrect + bt001OnlyCorrect;
  const bt002PairedHits = bothCorrect + bt002OnlyCorrect;
  const bt001Accuracy = paired ? bt001PairedHits / paired : null;
  const bt002Accuracy = paired ? bt002PairedHits / paired : null;
  const difference = paired ? bt002Accuracy - bt001Accuracy : null;
  const standardError = paired ? Math.sqrt((bt001OnlyCorrect + bt002OnlyCorrect) / (paired * paired)) : null;
  const margin = standardError === null ? null : normalQuantile(0.975) * standardError;
  const pairedResult = paired ? {
    denominator: paired,
    denominator_rule: "London sessions present in both runs, markets with an outcome tape in both runs, and mornings on which both runs made a directional call outside the flat band",
    bt001_hits: bt001PairedHits,
    bt002_hits: bt002PairedHits,
    bt001_accuracy: round(bt001Accuracy),
    bt002_accuracy: round(bt002Accuracy),
    difference: round(difference),
    difference_pp: round(difference * 100, 2),
    difference_ci95: [round(difference - margin), round(difference + margin)],
    difference_ci95_pp: [round((difference - margin) * 100, 2), round((difference + margin) * 100, 2)],
    bt001_only_correct: bt001OnlyCorrect,
    bt002_only_correct: bt002OnlyCorrect,
    both_correct: bothCorrect,
    neither_correct: neitherCorrect,
    mcnemar_exact_p: round(mcnemarExactP(bt001OnlyCorrect, bt002OnlyCorrect)),
    interval_rule: "95% paired-difference interval; correlation comes from the same market-morning, not from treating overlapping sessions as independent",
    by_market: byMarket
  } : null;

  const scoringCells = sharedDates.length * scoringMarkets.length;
  const sumTally = key => marketTallies.reduce((sum, market) => sum + market[key], 0);
  const modelCoverage = ({ label, experiment, calledMornings, incompleteMornings, missingByInput, prefix }) => {
    const hits = sumTally(`${prefix}_hits`);
    const misses = sumTally(`${prefix}_misses`);
    const flats = sumTally(`${prefix}_flats`);
    const noOutcomes = sumTally(`${prefix}_no_outcomes`);
    const noCalls = sumTally(`${prefix}_no_calls`);
    const scored = hits + misses;
    return {
      label,
      experiment,
      called_mornings: calledMornings,
      call_rate: sharedDates.length ? round(calledMornings / sharedDates.length, 4) : null,
      no_call_mornings: sharedDates.length - calledMornings,
      incomplete_mornings: incompleteMornings,
      complete_mornings: sharedDates.length - incompleteMornings,
      missing_by_input: missingByInput,
      hits,
      misses,
      flats,
      no_outcomes: noOutcomes,
      no_calls: noCalls,
      called_market_mornings: scoringCells - noCalls,
      no_call_market_mornings: noCalls,
      scored_market_mornings: scored,
      scored_outside_paired: scored - paired,
      excluded_market_mornings: scoringCells - paired
    };
  };
  const coverage = {
    rule: "Each model's own coverage on the shared sessions and scoring markets, reported beside the paired denominator rather than folded into it. Input completeness follows each model's own input contract, so the two models do not list the same inputs.",
    shared_sessions: sharedDates.length,
    scoring_markets: scoringMarkets,
    scoring_market_mornings: scoringCells,
    paired_market_mornings: paired,
    excluded_market_mornings: scoringCells - paired,
    excluded_markets: excludedMarkets,
    models: {
      bt001: modelCoverage({
        label: LABELS.bt001_label,
        experiment: "Original USD baseline",
        calledMornings: bt001CalledMornings,
        incompleteMornings: bt001IncompleteMornings,
        missingByInput: bt001MissingByInput,
        prefix: "bt001"
      }),
      bt002: modelCoverage({
        label: LABELS.bt002_label,
        experiment: EXPERIMENT.label,
        calledMornings: bt002CalledMornings,
        incompleteMornings: bt002IncompleteMornings,
        missingByInput: bt002MissingByInput,
        prefix: "bt002"
      })
    }
  };

  const bt001Bands = (runV1.run && runV1.run.flat_bands) || runV1.flat_bands || {};
  const bt002Bands = new Map(declared.map(item => [item.key, item.flat_band && item.flat_band.flat_band_pct]));
  const bandRows = scoringMarkets.map(market => ({
    market,
    bt001: bt001Bands[market] && bt001Bands[market].flat_band_pct,
    bt002: bt002Bands.get(market)
  }));
  const sameBands = bandRows.length > 0 && bandRows.every(row => Number(row.bt001) === Number(row.bt002));
  const bt001Contract = runV1.run && runV1.run.session_contract || {};
  const bt001Clock = bt001Contract.cutoff_local && bt001Contract.cutoff_zone
    ? `${bt001Contract.cutoff_local} ${bt001Contract.cutoff_zone}`
    : null;
  const bt002Clock = run25f.window && run25f.window.cutoff_local || null;
  const sameClock = bt001Clock === DECISION_CLOCK && bt002Clock === DECISION_CLOCK &&
    Number(bt001Contract.endpoint_day_offset) === 1 &&
    /next local calendar date/.test(run25f.window && run25f.window.endpoint || "");
  const bt001CoversOverlap = bt001Dates.every(date => date < overlapStart || date > overlapEnd || bt002ByDate.has(date));
  const bt002CoversOverlap = bt002Dates.every(date => date < overlapStart || date > overlapEnd || bt001ByDate.has(date));
  const datesCoverWindows = plannedSessions > 0 && sharedDates.length === plannedSessions && bt001CoversOverlap && bt002CoversOverlap;
  const checks = [
    { id: "dates", ok: datesCoverWindows, detail: datesCoverWindows ? `${sharedDates.length} shared weekdays from ${overlapStart} to ${overlapEnd}; every one is present in both runs` : `The shared window has ${sharedDates.length} sessions but ${plannedSessions} weekdays; one run is missing a date` },
    { id: "clock", ok: sameClock, detail: sameClock ? `Both runs call at ${DECISION_CLOCK} and score the next 05:00 London boundary` : "The two runs do not share the same call and evaluation clock" },
    { id: "markets", ok: scoringMarkets.length > 0, detail: `${scoringMarkets.length} market(s) have calls and outcomes in both runs: ${scoringMarkets.join(", ") || "none"}` },
    { id: "flat_band", ok: sameBands, detail: sameBands ? `Both runs use the same frozen band on every compared market (${bandRows.map(row => `${row.market} ${row.bt001}%`).join(", ")})` : "The compared markets do not share one frozen flat band" },
    { id: "outcomes", ok: scoringMarkets.every(market => declaredMarkets.includes(market) && !absentMarkets.includes(market)), detail: `${declaredMarkets.length} outcomes declared for BT002; ${absentMarkets.length} absent: ${absentMarkets.join(", ") || "none"}` }
  ];
  const comparable = checks.every(check => check.ok) && Boolean(pairedResult) && pairedResult.denominator > 0;
  const intervalIncludesZero = Boolean(pairedResult) && pairedResult.difference_ci95[0] <= 0 && pairedResult.difference_ci95[1] >= 0;
  const headline = !comparable
    ? "Not comparable yet: the two runs do not share a complete date, clock, market and flat-band contract."
    : intervalIncludesZero && pairedResult.mcnemar_exact_p >= 0.05
      ? `On the markets and mornings both runs can score, BT001 and the USD 25-factor research replay are ${Math.abs(pairedResult.difference_pp).toFixed(2)} percentage points apart over ${pairedResult.denominator} paired market-mornings; the interval includes zero and McNemar's exact test does not separate them (p = ${pairedResult.mcnemar_exact_p.toFixed(2)}).`
      : `On the markets and mornings both runs can score, BT001 and the USD 25-factor research replay are ${Math.abs(pairedResult.difference_pp).toFixed(2)} percentage points apart over ${pairedResult.denominator} paired market-mornings; the 95% paired interval runs from ${pairedResult.difference_ci95_pp[0].toFixed(2)} to ${pairedResult.difference_ci95_pp[1].toFixed(2)} points and McNemar's exact test gives p = ${pairedResult.mcnemar_exact_p.toFixed(2)}.`;



  const h1 = inputStatus ? {
    id: "H1",
    short_label: LABELS.h1_short,
    label: LABELS.h1_label,
    source: "data/usd-layer1-backtester/input-status-v1.json",
    window: inputStatus.window || null,
    totals: inputStatus.totals || null,
    outcome_coverage: inputStatus.outcome_coverage || inputStatus.coverage || null,
    inputs: inputStatus.inputs || null,
    boundary: "H1 is the historical input audit. It records what the nine inputs could support, not what either model scored, and it is not a third arm in the comparison."
  } : null;

  return {
    schema: "usd-layer1-fair-comparison-v1",
    generated_at: run25f.generated_at || runV1.generated_at || null,
    labels: LABELS,
    experiment: EXPERIMENT,
    bt002_status: EXPERIMENT.bt002_status,
    status: comparable ? "comparable" : "not_comparable",
    comparable,
    headline,
    comparison_rule: pairedResult ? pairedResult.denominator_rule : "No paired denominator could be formed.",
    caveat: `This is a contract-matched score on shared ground, not a like-for-like model test: BT001 supplies ${bt001Markets.length} markets and the USD 25-factor research replay supplies ${declaredMarkets.length}, so only the ${scoringMarkets.length} markets with a call and an outcome in both runs are scored.`,
    runs: {
      BT001: {
        id: "BT001",
        short_label: LABELS.bt001_short,
        label: LABELS.bt001_label,
        model: (runV1.run && runV1.run.current_model_version) || null,
        source: "data/usd-layer1-backtester/run-v1.json",
        saved_sessions: bt001Dates.length,
        saved_window: (runV1.run && runV1.run.date_range) || { start: bt001Dates[0] || null, end: bt001Last },
        evaluation_sessions: (runV1.run && runV1.run.sessions_processed) || bt001Dates.length,
        outcome_markets: bt001Markets,
        excluded_markets: excludedMarkets
      },
      BT002: {
        id: "BT002",
        short_label: LABELS.bt002_short,
        label: LABELS.bt002_label,
        experiment: EXPERIMENT.label,
        experiment_id: EXPERIMENT.id,
        bt002_status: EXPERIMENT.bt002_status,
        note: EXPERIMENT.note,
        model: (run25f.model && (run25f.model.version || run25f.model.key)) || null,
        source: "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json",
        saved_sessions: bt002Dates.length,
        saved_window: { start: bt002First, end: bt002Dates[bt002Dates.length - 1] || null },
        evaluation_sessions: (run25f.window && run25f.window.sessions) || bt002Dates.length,
        outcome_markets: bt002AllMarkets,
        declared_markets: declaredMarkets,
        absent_markets: absentMarkets,
        excluded_markets: excludedMarkets
      }
    },
    overlap: {
      start: overlapStart,
      end: overlapEnd,
      sessions: sharedDates.length,
      planned_sessions: plannedSessions,
      basis: "date_range_overlap",
      basis_note: `The ${sharedDates.length} shared sessions are every weekday from ${overlapStart} to ${overlapEnd}: the overlap of BT001's saved window (${bt001Dates[0] || "none"} to ${bt001Last || "none"}) and the research replay's saved window (${bt002First || "none"} to ${bt002Last || "none"}). Both runs store every one of those sessions. This is a date-range overlap, not a separately pinned list of swapped dates, and it is not the same count as the replay's own mornings with an outcome.`,
      bt001_before_overlap: bt001OnlyDates.filter(date => overlapStart && date < overlapStart).length,
      bt002_after_overlap: bt002OnlyDates.filter(date => overlapEnd && date > overlapEnd).length,
      bt001_missing_from_bt002: bt001OnlyDates.filter(date => overlapStart && date >= overlapStart && date <= overlapEnd).length,
      bt002_missing_from_bt001: bt002OnlyDates.filter(date => overlapStart && date >= overlapStart && date <= overlapEnd).length
    },
    settings: {
      decision_clock_local: DECISION_CLOCK,
      evaluation_clock_local: EVALUATION_CLOCK,
      flat_band_rule: BAND_RULE,
      bands: bandRows,
      same_bands: sameBands,
      same_clock: sameClock
    },
    markets: {
      bt001: bt001Markets,
      bt002_declared: declaredMarkets,
      bt002_present: presentMarkets,
      bt002_absent: absentMarkets,
      shared: sharedMarkets,
      scoring: scoringMarkets,
      excluded: excludedMarkets
    },
    checks,
    paired: pairedResult,
    coverage,
    by_market: byMarket,
    cells,
    h1
  };
}

module.exports = {
  BAND_RULE,
  DECISION_CLOCK,
  EVALUATION_CLOCK,
  EXPERIMENT,
  LABELS,
  buildComparison,
  mcnemarExactP,
  weekdayCount,
  normalQuantile
};


