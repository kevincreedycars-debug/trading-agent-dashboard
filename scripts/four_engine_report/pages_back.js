"use strict";
// FEC-07 Equity curves, FEC-08 Trade validation, FEC-09 Validation scorecard.
const { esc, pct, signed, signedPp, num, ratio, usd } = require("./format");
const charts = require("./charts");
const { C, COL, SRC, sw, page } = require("./pagekit");

const RULE_COLOUR = { documented_reclaim_5r: "#1F5FA9", documented_reclaim_3r: "#5B3FD1" };
const RULE_LABEL = { documented_reclaim_5r: "Full 5R", documented_reclaim_3r: "Half 3R" };
const MK_LABEL = { EURUSD: "EUR/USD", XAUUSD: "XAU/USD", NAS100: "NAS100", BTCUSD: "BTC/USD" };

function curveSeries(source, ruleKey, market) {
  const rule = source.rules[ruleKey];
  const block = market ? rule.markets[market] : rule.pooled;
  const curve = block.equity_curve || [];
  return { points: curve.map((c) => ({ date: c.date, value: c.cumulative_r })), last: curve.length ? curve[curve.length - 1] : null };
}

function page07(A) {
  const primary = A.p22.l2l_simulation.sources.find((s) => s.key === "ftmo_mt5_ticks");
  const alt = A.p22.l2l_simulation.sources.find((s) => s.key === "oanda_m5_ba");
  const from = A.p22.l2l_simulation.eligible_sessions.first;
  const to = A.p22.l2l_simulation.eligible_sessions.last;
  const rules = ["documented_reclaim_5r", "documented_reclaim_3r"];
  const markets = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

  let lo = Infinity;
  let hi = -Infinity;
  for (const m of [null, ...markets]) {
    for (const rk of rules) {
      for (const p of curveSeries(primary, rk, m).points) { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }
    }
  }
  const yMin = Math.floor(lo / 5) * 5;
  const yMax = Math.ceil(hi / 5) * 5;
  const ticks = [];
  for (let t = yMin; t <= yMax; t += 5) ticks.push(t);

  const legendRow = `<div class="legend">
    <span><i class="eng" style="background:${RULE_COLOUR.documented_reclaim_5r}"></i><b>Full L2L 5R</b> primary</span>
    <span><i class="eng" style="background:${RULE_COLOUR.documented_reclaim_3r}"></i><b>Half L2L 3R</b> primary</span>
    <span><i class="eng" style="background:#8A98A8"></i>dashed: second source OANDA price=BA, filed apart</span>
  </div>`;

  const pooledSeries = [];
  for (const rk of rules) pooledSeries.push({ colour: RULE_COLOUR[rk], points: curveSeries(primary, rk, null).points, width: 1.6 });
  for (const rk of rules) pooledSeries.push({ colour: RULE_COLOUR[rk], dash: "3 2", width: 1.0, opacity: 0.5, points: curveSeries(alt, rk, null).points });
  const pooledChart = charts.lineChart({ series: pooledSeries, from, to, yMin, yMax, yTicks: ticks, width: 500, height: 92, aria: "pooled equity curves" });

  const smallTicks = ticks.filter((t) => t % 10 === 0);
  const marketCharts = markets.map((mk) => charts.lineChart({
    series: rules.map((rk) => ({ colour: RULE_COLOUR[rk], points: curveSeries(primary, rk, mk).points, width: 1.5 })),
    from, to, yMin, yMax, yTicks: smallTicks, width: 252, height: 66, aria: `${mk} equity curves`
  }));

  const lastLine = (m) => rules.map((rk) => {
    const s = curveSeries(primary, rk, m).last;
    return `${RULE_LABEL[rk]} ${signed(s ? s.cumulative_r : null, 2)} R after ${s ? s.trade : 0} trades`;
  }).join(" · ");

  const frames = `<table class="t tight">
<thead><tr><th style="width:17%">Window</th><th style="width:37%">Frame</th><th>Curve state</th></tr></thead>
<tbody>
<tr><td class="k">Engine · Phase 22</td><td>41 ladder-eligible sessions · 2026-10-05 → 2026-11-30 · four markets</td><td><span class="st ok">verified</span> · pooled ${lastLine(null)}</td></tr>
<tr><td class="k">Astra V2 cohort · 88</td><td>88 mornings · 2024-12-19 → 2026-11-19 · 5 overlap mornings</td><td><span class="st wait">awaiting</span> · expanded L2L not returned · own window, never spliced</td></tr>
<tr><td class="k">Astra V2 · 64</td><td>64 mornings · 2024-12-19 → 2026-11-06 · 2 overlap mornings</td><td><span class="st wait">awaiting</span> · 2-session mechanics test only (FEC-05)</td></tr>
<tr><td class="k">Astra V1 · 20</td><td>20 mornings · 2025-01-28 → 2026-11-02</td><td><span class="st na">not applicable</span> · no entry, stop, target or R</td></tr>
</tbody></table>`;
  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>Pooled equity — 100 units at start, cumulative R against date</h2>
      ${legendRow}
      <figure class="chart">${pooledChart}<figcaption>Pooled across the four markets in the order EURUSD → XAUUSD → NAS100 → BTCUSD; ${lastLine(null)}. Dashed lines are the second source, OANDA price=BA.</figcaption></figure>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>Per market — the same dates, the same starting R, one shared vertical scale</h2>
      <div class="grid2">
        ${markets.map((mk, i) => `<figure class="chart">${marketCharts[i]}<figcaption>${MK_LABEL[mk]} — ${lastLine(mk)}</figcaption></figure>`).join("")}
      </div>
    </div>
    <div>
      <h2 class="sec"><span class="num">03</span>Windows kept apart</h2>
      ${frames}
    </div>
  </div>`;

  return page({
    id: "FEC-07", n: 7,
    title: "Equity curves: same window, same starting R",
    lead: "Every curve starts at 100 units and plots cumulative R against the trade date. All five panels share one vertical scale and the same 41-session window; a challenger curve is never drawn on the engine's dates until its own L2L exists.",
    content,
    note: { label: "How the curves are built", text: "Equity units = 100 + cumulative R, in date order; nothing is smoothed, rescaled to money, or compounded. Maximum drawdown is the largest peak-to-trough fall in R; no lot size, account or currency is assumed, and no position is carried past the 05:00 London endpoint." },
    evidence: [SRC.p22, SRC.cohort, SRC.export]
  });
}
function page08(A) {
  const primary = A.p22.l2l_simulation.sources.find((s) => s.key === "ftmo_mt5_ticks");
  const SYM = { EURUSD: "EURUSD", XAUUSD: "XAUUSD", NAS100: "US100.cash", BTCUSD: "BTCUSD" };
  const rungsFor = (mk) => {
    const ins = A.ladder.instruments.find((i) => i.symbol === SYM[mk]);
    return ins ? ins.levels.map((l) => l.price) : [];
  };
  const allPaths = (ruleKey) => {
    const out = [];
    for (const mk of Object.keys(primary.rules[ruleKey].markets)) {
      for (const p of primary.rules[ruleKey].markets[mk].paths || []) out.push({ ...p, market: mk });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.market.localeCompare(b.market));
  };
  const paths5 = allPaths("documented_reclaim_5r");
  const paths3 = allPaths("documented_reclaim_3r");
  const win5 = paths5.find((p) => p.outcome === "target");
  const loss5 = paths5.find((p) => p.outcome === "stop");
  const win3 = paths3.find((p) => p.outcome === "target");
  const loss3 = paths3.find((p) => p.outcome === "stop" && !(p.date === loss5.date && p.market === loss5.market)) || paths3.find((p) => p.outcome === "stop");

  const examples = [
    { tag: "Full 5R · win", path: win5, colour: "#1F7A44" },
    { tag: "Full 5R · loss", path: loss5, colour: "#B3261E" },
    { tag: "Half 3R · win", path: win3, colour: "#1F7A44" },
    { tag: "Half 3R · loss", path: loss3, colour: "#B3261E" }
  ];

  const card = (ex) => {
    const p = ex.path;
    const diagram = charts.tradeDiagram({ path: p, rungs: rungsFor(p.market), width: 252, height: 126 });
    const rc = p.reclaim || {};
    return `<figure class="chart">${diagram}<figcaption>
      <b style="color:${ex.colour}">${ex.tag}</b> · ${p.market} · ${p.date} · ${p.direction} · entry ${p.entry} · stop ${p.stop} · target ${p.target} · exit ${p.exit} · <b>${signed(p.r_net, 2)} R</b> · held ${p.candles_held} M5 bars<br>
      reclaim: held ${(rc.held_at_utc || "").slice(11, 16)} → left ${(rc.left_at_utc || "").slice(11, 16)} → reclaimed ${(rc.reclaimed_at_utc || "").slice(11, 16)} · armed ${(p.armed_at_utc || "").slice(11, 16)} → fill ${(p.fill_at_utc || "").slice(11, 16)} → exit ${(p.exit_at_utc || "").slice(11, 16)} UTC · ${p.ladder === "original_levels" ? "archived 22 rungs" : "22 rungs + 21 midpoints"}
    </figcaption></figure>`;
  };

  const provenance = `<div class="grid2">
    <div class="callout">
      <p class="lbl" style="color:${C.green}">Archived grid</p>
      <p class="txt">One snapshot, <b>l2l-levels-2026-10-04T16-14-19Z.json</b>, stamped 2026-10-04T16:14:19Z: 22 hand-anchored rungs per instrument, verified against the archive index's sha256. It prices only sessions whose 05:00 London start is later than its stamp — 41 of 521, 2026-10-05 → 2026-11-30. No level is invented, snapped or interpolated.</p>
    </div>
    <div class="callout wait">
      <p class="lbl">Derived grid (Half 3R) and the tape</p>
      <p class="txt">Half 3R is the archived 22 rungs plus the midpoint of each adjacent pair (43 rungs) — derived from the archive, never marked. No candle is drawn: the five-minute bid/ask tapes are not in this repository, so the four published marks and the ladder rungs are drawn only; the authorised loopback preview draws the real M5 candles.</p>
    </div>
  </div>`;

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>Four representative paths — one win and one loss per rule, earliest by date</h2>
      <div class="grid2">${examples.map(card).join("")}</div>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>Grid provenance and what is not drawn</h2>
      ${provenance}
    </div>
  </div>`;

  return page({
    id: "FEC-08", n: 8,
    title: "Trade validation: marks on the archived ladder",
    lead: "Four filled paths from the engine's Phase 22 simulation, drawn from the artefact's own entry, stop, target and exit prices on the ladder lines that were in force. Wins in green, losses in red; nothing between the marks is invented.",
    content,
    note: { label: "Reading the diagrams", text: "Each diagram is a price axis for that session: grey rules are the archived ladder rungs crossing the trade's range, the purple line is the reclaim line and entry, green the target and red the stop; dots mark armed, fill and exit times in UTC. The candles themselves are not in the repository." },
    evidence: [SRC.p22, SRC.ladder]
  });
}
function page09(A) {
  const v1 = A.v1.diagnostic.dxy;
  const v2h = A.v2.headline;
  const coh = A.cohort;
  const head = Object.fromEntries(coh.headline.map((h) => [h.market, h]));
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const p5 = A.p22.headline.l2l.primary.documented_reclaim_5r;
  const p3 = A.p22.headline.l2l.primary.documented_reclaim_3r;
  const spent = A.v1.diagnostic.cost.total_usd + A.v2.engines[0].cost.total_usd + A.cohort.engines[0].cost.total_usd;

  const frames = [
    { name: "Astra V1 · 20", eng: v1.engine.accuracy_pct, ch: v1.astra_v1.accuracy_pct, colour: COL.astra_v1, diff: v1.astra_v1.accuracy_pct - v1.engine.accuracy_pct, n: "10/10" },
    { name: "Astra V2 · 54 balanced", eng: v2h.balanced_primary.engine.accuracy_pct, ch: v2h.balanced_primary.llm.accuracy_pct, colour: COL.astra_v2, diff: v2h.balanced_primary.difference_llm_minus_engine_pct, n: "27/27" },
    { name: "Astra V2 · 64 extended", eng: v2h.extended.engine.accuracy_pct, ch: v2h.extended.llm.accuracy_pct, colour: COL.astra_v2, diff: v2h.extended.difference_llm_minus_engine_pct, n: "27/37" },
    { name: "Astra V2 cohort · 88", eng: head.DXY.engine.accuracy_pct, ch: head.DXY.llm.accuracy_pct, colour: COL.astra_v2_cohort, diff: head.DXY.difference_llm_minus_engine_pct, n: "35/45" }
  ];
  const chart = charts.groupedBars({
    title: "DXY accuracy on the same mornings — engine (ink) against each challenger (its colour)",
    rows: frames.map((f) => ({
      label: f.name,
      sub: `Δ ${signedPp(f.diff)} · engine ${f.n} scored`,
      series: [
        { value: f.eng, colour: COL.engine, text: `${pct(f.eng)}  ${f.n}` },
        { value: f.ch, colour: f.colour, text: `${pct(f.ch)}` }
      ]
    })),
    labelW: 112, rightW: 76, rowH: 30, max: 100
  });

  const verified = `<div class="card" style="border-left-color:${C.green}">
    <div class="en" style="color:${C.green}">Verified now</div>
    <ul class="list">
      <li>One contract for all four arms: polarity, frozen flat bands, audited denominators (FEC-02, FEC-10).</li>
      <li>Engine, 521 sessions: 109 calls, DXY ${pct(c1.accuracy_pct)} (${c1.hit}/${c1.scored}), Wilson ≥ ${num(c1.wilson_lower_95_pct, 2)} %; four traded markets; L2L ${p5.trades} / ${p3.trades} fills on 41 sessions; second source apart.</li>
      <li>Astra V1, 20 mornings: ${pct(v1.astra_v1.accuracy_pct)} (${v1.astra_v1.hit}/${v1.astra_v1.scored}); recovered ${A.v1.diagnostic.dxy.recovered.count} of 10 misses; retained ${A.v1.diagnostic.dxy.retained.count} of 10 hits; agreement ${A.v1.diagnostic.dxy.direction_agreement.agree} of 20.</li>
      <li>Astra V2: 54 balanced ${pct(v2h.balanced_primary.llm.accuracy_pct)} vs ${pct(v2h.balanced_primary.engine.accuracy_pct)} (Δ ${signedPp(v2h.balanced_primary.difference_llm_minus_engine_pct)}); 64 extended ${pct(v2h.extended.llm.accuracy_pct)} vs ${pct(v2h.extended.engine.accuracy_pct)} (Δ ${signedPp(v2h.extended.difference_llm_minus_engine_pct)}); approved-day ${pct(A.v2rep.trades.challenger.hit_pct)} (${A.v2rep.trades.challenger.hit}/${A.v2rep.trades.challenger.scored}).</li>
      <li>Astra V2 cohort, 88: union ${pct(head.DXY.llm.accuracy_pct)} vs ${pct(head.DXY.engine.accuracy_pct)} (Δ ${signedPp(head.DXY.difference_llm_minus_engine_pct)}); ten paired cohorts; approved-day DXY ${pct(A.cohort.trades.challenger.benchmarks.DXY.hit_pct)} (${A.cohort.trades.challenger.benchmarks.DXY.hit}/${A.cohort.trades.challenger.benchmarks.DXY.scored}) vs engine ${pct(A.cohort.trades.engine.benchmarks.DXY.hit_pct)} (${A.cohort.trades.engine.benchmarks.DXY.hit}/${A.cohort.trades.engine.benchmarks.DXY.scored}); response checks all true; three requests, ${usd(spent)}.</li>
    </ul></div>`;

  const incomplete = `<div class="card" style="border-left-color:${C.amber}">
    <div class="en" style="color:${C.amber}">Incomplete — awaiting the Data Gatherer</div>
    <ul class="list">
      <li>Expanded L2L, Full 5R and Half 3R, maximum opportunity and native approval, pooled and per market, for the three challengers and the engine's native-approval arm.</li>
      <li>Same-frame re-scoring of Astra V1 (16 exposed mornings) and Astra V2 (64 exposed) on the ten balanced cohorts and the 88-session union.</li>
      <li>Engine approved-day accuracy on the 521-session window (88-union figure only: ${pct(A.cohort.trades.engine.benchmarks.DXY.hit_pct)}).</li>
      <li>Trade performance and approved days by conviction band; challenger equity curves.</li>
      <li>Astra V3 all-25-factor evaluation: specification prepared, <b>not run</b>, owner go-ahead pending — separate from this report.</li>
    </ul></div>`;
  const verdict = `<div class="card" style="border-left-color:${COL.astra_v2}">
    <div class="en" style="color:${COL.astra_v2}">Does the evidence support a replacement?</div>
    <p class="mid" style="font-size:13pt;margin:1.2mm 0 1.4mm">No.</p>
    <ul class="list">
      <li>On every same-morning DXY comparison published, the challenger is below the engine: ${frames.map((f) => `${signedPp(f.diff)} on ${f.name.split(" · ")[1]}`).join("; ")}.</li>
      <li>One traded market favours the cohort arm on the 88 union — XAU/USD ${signedPp(head.XAUUSD.difference_llm_minus_engine_pct)} (${pct(head.XAUUSD.llm.accuracy_pct)} vs ${pct(head.XAUUSD.engine.accuracy_pct)}); the other three are below: EUR/USD ${signedPp(head.EURUSD.difference_llm_minus_engine_pct)}, NAS100 ${signedPp(head.NAS100.difference_llm_minus_engine_pct)}, BTC/USD ${signedPp(head.BTCUSD.difference_llm_minus_engine_pct)}.</li>
      <li>The higher approved-day hit rate (${pct(A.cohort.trades.challenger.benchmarks.DXY.hit_pct)} vs ${pct(A.cohort.trades.engine.benchmarks.DXY.hit_pct)}) is a hit rate on 24 and 12 scored mornings, not P&amp;L and not an L2L result; no challenger has a trade, R multiple or curve.</li>
      <li>80 of the 88 mornings were already seen by an Astra challenger; only 8 are new. No edge is claimed either way.</li>
    </ul></div>`;

  const content = `<div class="stack">
    <figure class="chart">${chart}<figcaption>Each row is one published same-morning frame; the engine is re-read on exactly those mornings. All four intervals overlap and every sample is small.</figcaption></figure>
    <div class="cards" style="grid-template-columns:1.15fr 1fr 1.2fr">${verified}${incomplete}${verdict}</div>
  </div>`;

  return page({
    id: "FEC-09", n: 9,
    title: "Validation scorecard: proved, pending, replacement",
    lead: "The evidence verifies signal quality on four small samples and one 41-session mechanics simulation. It does not support replacing the frozen 25-factor engine today, and it does not settle the question either way.",
    content,
    note: { label: "Standing of this report", text: "Research only. No edge, no approval, no rule change, no position, no model change. The challenger results stay DIAGNOSTIC_ONLY; the engine's sealed record, seal and four-condition report are unchanged. Re-read this scorecard when the expanded L2L and the same-frame re-scoring are returned." },
    evidence: [SRC.four, SRC.v1, SRC.v2, SRC.v2rep, SRC.cohort, SRC.p22]
  });
}

module.exports = { page07, page08, page09 };
