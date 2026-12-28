"use strict";
// FEC-10 Method and definitions, FEC-11 Data status and awaiting artefacts.
const { esc, pct, signed, num } = require("./format");
const { C, COL, SRC, sw, page } = require("./pagekit");

function page10(A) {
  const s = A.four.sessions;
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const p22m = Object.fromEntries(A.p22.four_market_direction.markets.map((m) => [m.key, m]));

  const defs = `<dl class="kv">
    <dt>Directional call</dt><dd>BULLISH or BEARISH for the US dollar on a morning. Bullish predicts DXY up and the USD-quoted lanes down.</dd>
    <dt>Abstention (NO_CALL)</dt><dd>No direction issued. It leaves the denominator and is never counted as a miss. Engine window: ${s.abstentions.deadband_no_call} no-call + ${s.abstentions.called_but_abstained} called-but-abstained of ${s.run} mornings.</dd>
    <dt>Blocked morning</dt><dd>The engine's gate was closed or an input was missing (${s.outcomes.blocked} of ${s.run}). A blocked morning never enters any denominator.</dd>
    <dt>Scored morning</dt><dd>A direction was issued, the outcome was readable and the move left the frozen flat band. Flat (${c1.flat} DXY) and unreadable (${c1.no_outcome}) outcomes are counted apart.</dd>
    <dt>Trade approval</dt><dd>A morning the engine or the analyst answered trade = yes. It is not a position and not an order.</dd>
    <dt>Orders · fills</dt><dd>Orders are the taken setups with a valid geometry; a fill reached the dealing side of the book (ask for a long, bid for a short).</dd>
    <dt>Win · loss · open</dt><dd>A win reached the target, a loss the stop; an open position marked at the session end and a no-fill are never either.</dd>
    <dt>Win rate</dt><dd>Wins / (wins + losses) on filled paths only.</dd>
    <dt>Net R</dt><dd>Sum of each filled path's R. The spread sits inside the two sides of the tape; no commission, slippage or financing is charged.</dd>
    <dt>Expectancy</dt><dd>Mean R per filled trade (net R ÷ fills).</dd>
    <dt>Cumulative R · drawdown</dt><dd>Equity units = 100 + cumulative R in date order; drawdown is the largest peak-to-trough fall in R, and as a percentage of the peak.</dd>
    <dt>Wilson 95 % lower bound</dt><dd>The lower bound printed beside an accuracy so a small sample reads as wide, not certain.</dd>
  </dl>`;

  const bands = `<table class="t small">
<thead><tr><th>Market</th><th>USD-bullish predicts</th><th class="r">Flat band</th><th class="r">Engine scored</th></tr></thead>
<tbody>
<tr><td class="k">DXY.cash</td><td>UP</td><td class="r">${num(c1.flat_band_pct, 3)} %</td><td class="r">${c1.scored}</td></tr>
${["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].map((k) => `<tr><td class="k">${k === "BTCUSD" ? "BTC/USD" : k === "XAUUSD" ? "XAU/USD" : k}</td><td>${p22m[k].usd_bullish_predicts}</td><td class="r">${num(p22m[k].flat_band_pct, 3)} %</td><td class="r">${p22m[k].scored}</td></tr>`).join("")}
</tbody></table>`;

  const frames = `<table class="t small">
<thead><tr><th>Frame</th><th class="r">Mornings</th><th>Dates</th></tr></thead>
<tbody>
<tr><td class="k">Engine, sealed v12 window</td><td class="r">521</td><td>2024-12-02 → 2026-11-30</td></tr>
<tr><td class="k">Astra V1 diagnostic</td><td class="r">20</td><td>2025-01-28 → 2026-11-02</td></tr>
<tr><td class="k">Astra V2 balanced primary / extended</td><td class="r">54 / 64</td><td>2024-12-19 → 2026-11-06</td></tr>
<tr><td class="k">Astra V2 cohort union</td><td class="r">88</td><td>2024-12-19 → 2026-11-19</td></tr>
<tr><td class="k">Ladder-eligible L2L sessions</td><td class="r">41</td><td>2026-10-05 → 2026-11-30</td></tr>
</tbody></table>`;

  const content = `<div class="stack">
    <div class="grid2wide">
      <div>
        <h2 class="sec"><span class="num">01</span>The contract — every word the tables use</h2>
        ${defs}
      </div>
      <div class="stack">
        <div>
          <h2 class="sec"><span class="num">02</span>Polarity and frozen flat bands</h2>
          ${bands}
          <p class="tiny">Flat bands are frozen before scoring and differ per market. BTC/USD direction is the Phase 22 addition on the FTMO hourly mid (510 of 521 sessions); sealed scoring covers the other three markets.</p>
        </div>
        <div>
          <h2 class="sec"><span class="num">03</span>Frames, kept apart</h2>
          ${frames}
        </div>
      </div>
    </div>
    <p class="tiny"><b>Not claimed anywhere in this report:</b> an edge, a validated strategy, an approval, a rule change, a model change, a position or an order. The 54- and 64-morning arms and the 88-morning union are diagnostic samples, not full-period performance; the 88 mornings are preselected and 80 of them had been seen by an Astra challenger before. The 64 purchased answers were given on a payload whose four lookback fields were sample-anchored — recorded against that payload and not rewritten here. The engine's L2L figures are a mechanics measurement on one archived ladder.</p>
  </div>`;

  return page({
    id: "FEC-10", n: 10,
    title: "Method and definitions: the contract behind every figure",
    lead: "One set of words for the whole comparison, taken from the artefacts' own definitions: a directional call, an abstention, a blocked morning, a scored morning, a trade approval and an L2L path.",
    content,
    note: { label: "Denominator discipline", text: "An abstention is neither a hit nor a miss; a blocked morning never enters a denominator; a flat or unreadable outcome is counted apart. Every accuracy in this report is printed with its denominator and its Wilson 95 % lower bound, and no accuracy is blended across markets." },
    evidence: [SRC.four, SRC.p22, SRC.v1, SRC.v2, SRC.cohort]
  });
}

function page11(A, sources, researchRef) {
  const ex = A.export.l2l;
  const ladder = A.v2rep.ladder;
  const awaiting = `<table class="t tight">
<thead><tr><th style="width:11%">Pages</th><th style="width:30%">Cell that is waiting</th><th style="width:32%">What will fill it</th><th>State today</th></tr></thead>
<tbody>
<tr><td class="k">FEC-01 · 05 · 06</td><td>Challenger L2L execution: pooled and per market, both gates.</td><td>Expanded mathematical L2L on the 88 cohort predictions (export status <b>${esc(ex.status)}</b>; simplified ladder not run).</td><td><span class="st wait">awaiting</span> <span class="mini">${ex.overlap_count} ladder-eligible overlap mornings recorded (${ex.overlap_sessions.map((o) => o.date).join(", ")}); not scored</span></td></tr>
<tr><td class="k">FEC-03</td><td>Astra V1 and Astra V2 on the ten cohorts and the 88 union.</td><td>Same-frame re-scoring of the 16 V1-exposed and 64 V2-exposed mornings.</td><td><span class="st wait">awaiting</span> <span class="mini">not returned · engine and cohort arm verified only</span></td></tr>
<tr><td class="k">FEC-05 · 06</td><td>Engine native-approval arm on the 41 ladder sessions.</td><td>The same expanded L2L with the trade gate.</td><td><span class="st wait">awaiting</span> <span class="mini">trade on ${ladder.sample.engine_trade_answers} of 41 (called on ${ladder.sample.engine_called}); max-opportunity arm verified</span></td></tr>
<tr><td class="k">FEC-01 · 04</td><td>Engine approved-day accuracy, 521-session window.</td><td>Trade-day scoring of its 17 allowed mornings.</td><td><span class="st wait">awaiting</span> <span class="mini">88 union: ${pct(A.cohort.trades.engine.benchmarks.DXY.hit_pct)} (${A.cohort.trades.engine.benchmarks.DXY.hit}/${A.cohort.trades.engine.benchmarks.DXY.scored})</span></td></tr>
<tr><td class="k">FEC-04</td><td>Approved days and trade performance by band.</td><td>L2L paths joined to each conviction band.</td><td><span class="st wait">awaiting</span> <span class="mini">no per-band L2L has been run</span></td></tr>
<tr><td class="k">FEC-07</td><td>Challenger equity curves.</td><td>The expanded L2L's own curves, in their own windows.</td><td><span class="st wait">awaiting</span> <span class="mini">only the engine's 41-session curves exist</span></td></tr>
<tr><td class="k">FEC-09</td><td>The next all-25-factor evaluation.</td><td>Astra V3 spec, PREPARED_NOT_RUN; budget $3.25, cap $4.00.</td><td><span class="st na">not run</span> <span class="mini">owner go-ahead pending; separate from this report</span></td></tr>
</tbody></table>`;

  const register = `<table class="t tight">
<thead><tr><th style="width:46%">Artefact read for this build</th><th class="r">Bytes</th><th>SHA-256 (first 16)</th><th>Read from</th></tr></thead>
<tbody>${sources.map((s) => `<tr><td><a href="../../../${esc(s.path)}">${esc(s.path.replace("data/usd-layer1-inputs/", "").replace("data/usd-layer1-backtester/", ""))}</a></td><td class="r">${s.bytes.toLocaleString("en-GB")}</td><td><code>${s.sha256.slice(0, 16)}…</code></td><td class="mini">${s.from === "checkout" ? "checkout" : esc(s.from)}</td></tr>`).join("")}</tbody></table>`;

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>What waits, and the page it lands on</h2>
      ${awaiting}
      <p class="tiny">The template reads nine committed artefacts; when a waiting file lands in <code>data/usd-layer1-inputs/</code> the builder reads it and the named cells fill with no layout change.</p>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>Source register — pinned at build time</h2>
      ${register}
      <p class="tiny">Challenger artefacts were read from <code>${esc(researchRef || "origin/research/usd-llm-challenger-v1-20261227")}</code> at the pinned digests until merged to main; the builder reads the checkout copy first and refuses to build on a digest mismatch. Rebuild: <code>node scripts/build_four_engine_report.js</code> (<code>--check</code> verifies this copy).</p>
    </div>
  </div>`;

  return page({
    id: "FEC-11", n: 11,
    title: "Template status: what is filled and what waits",
    lead: "The report is complete against every verified figure available on 28 December 2026. Six cells wait on the Data Gatherer; each is marked awaiting on its own page and none is filled by estimate.",
    content,
    note: { label: "Handover path", text: "Publication-ready path: docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.0.pdf in this repository, with its HTML source, builder, evidence report and page renders beside it. Once merged to main it is served at the same path on the project's GitHub Pages site." },
    evidence: [SRC.export, SRC.cohort, SRC.v2rep, SRC.p22]
  });
}

module.exports = { page10, page11 };

