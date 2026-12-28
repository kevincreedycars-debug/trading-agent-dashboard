"use strict";
// FEC-04 Conviction performance, FEC-05 Full L2L 5R, FEC-06 Half L2L 3R.
const { esc, pct, signed, signedPp, num, ratio, bar, mark } = require("./format");
const charts = require("./charts");
const { C, COL, SRC, sw, page, cellAcc } = require("./pagekit");

function page04(A) {
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const v1 = A.v1.diagnostic;
  const v2c = A.v2rep.conviction;
  const coh = A.cohort.conviction;
  const v1Band = Object.fromEntries(v1.bands_dxy.astra_v1.map((b) => [b.band, b]));
  const v2Band = Object.fromEntries(v2c.bands.map((b) => [b.conviction, b]));
  const cohBand = Object.fromEntries(coh.bands.map((b) => [b.band, b]));

  const rows = [1, 2, 3, 4, 5].map((b, i) => {
    const eb = c1.by_band[String(b)];
    const vb = v1Band[b];
    const wb = v2Band[b];
    const cb = cohBand[b];
    return `<tr${i % 2 ? ' class="alt"' : ""}><td class="k">Band ${b}<div class="mini">${b === 5 ? "never observed in either Astra arm" : b === 4 ? "smallest cells: 4 · 3 · 7 mornings" : ""}</div></td>
      <td>${eb ? `<span class="mid">${pct(eb.accuracy * 100)}</span><div class="mini">${eb.hit}/${eb.scored} scored · ${eb.calls} calls</div>` : `<span class="st na">no call</span>`}</td>
      <td>${vb ? `<span class="mid">${pct(vb.accuracy_pct)}</span><div class="mini">${vb.hit}/${vb.scored} scored · ${v1.astra_answers.bands[b] || 0} answered</div>` : `<span class="st na">not answered</span>`}</td>
      <td>${wb && wb.scored > 0 ? `<span class="mid">${pct(wb.accuracy_pct)}</span><div class="mini">${wb.hit}/${wb.scored} scored · ${wb.sessions} mornings</div>` : `<span class="st na">not observed</span>`}</td>
      <td>${cb && cb.dxy.scored > 0 ? `<span class="mid">${pct(cb.dxy.accuracy_pct)}</span><div class="mini">${cb.dxy.hit}/${cb.dxy.scored} scored · ${cb.sessions} mornings</div>` : `<span class="st na">not observed</span>`}</td></tr>`;
  }).join("");

  const bandTable = `<table class="t tight">
<thead><tr><th style="width:15%">Band</th><th>${sw("engine")}Engine · rulebook band</th><th>${sw("astra_v1")}Astra V1 · band it answered</th><th>${sw("astra_v2")}Astra V2 · own conviction (64)</th><th>${sw("astra_v2_cohort")}Astra V2 cohort · own conviction (88)</th></tr></thead>
<tbody>${rows}</tbody></table>`;
  const chartA = charts.groupedBars({
    title: "Rulebook band · DXY accuracy",
    rows: [1, 2, 3, 4].map((b) => {
      const eb = c1.by_band[String(b)];
      const vb = v1Band[b];
      return {
        label: `Band ${b}`,
        sub: `${eb ? `${eb.hit}/${eb.scored}` : "—"} vs ${vb ? `${vb.hit}/${vb.scored}` : "—"}`,
        series: [
          { value: eb ? eb.accuracy * 100 : 0, colour: COL.engine, text: `${pct(eb ? eb.accuracy * 100 : null, 1)}  ${eb ? `${eb.hit}/${eb.scored}` : ""}` },
          { value: vb ? vb.accuracy_pct : 0, colour: COL.astra_v1, text: `${pct(vb ? vb.accuracy_pct : null, 1)}  ${vb ? `${vb.hit}/${vb.scored}` : ""}` }
        ]
      };
    }),
    labelW: 56, rightW: 66, rowH: 24, max: 100, width: 248
  });
  const chartB = charts.groupedBars({
    title: "Analyst conviction 1–5 · DXY accuracy",
    rows: [1, 2, 3, 4].map((b) => {
      const wb = v2Band[b];
      const cb = cohBand[b];
      return {
        label: `Conv. ${b}`,
        sub: `${wb ? `${wb.hit}/${wb.scored}` : "—"} vs ${cb ? `${cb.dxy.hit}/${cb.dxy.scored}` : "—"}`,
        series: [
          { value: wb && wb.accuracy_pct != null ? wb.accuracy_pct : 0, colour: COL.astra_v2, text: `${pct(wb ? wb.accuracy_pct : null, 1)}  ${wb ? `${wb.hit}/${wb.scored}` : ""}` },
          { value: cb && cb.dxy.accuracy_pct != null ? cb.dxy.accuracy_pct : 0, colour: COL.astra_v2_cohort, text: `${pct(cb ? cb.dxy.accuracy_pct : null, 1)}  ${cb ? `${cb.dxy.hit}/${cb.dxy.scored}` : ""}` }
        ]
      };
    }),
    labelW: 56, rightW: 66, rowH: 24, max: 100, width: 248
  });

  const tr = A.cohort.trades;
  const cohortTrade = tr.challenger.benchmarks.DXY;
  const engineTrade = tr.engine.benchmarks.DXY;

  const approvalTable = `<table class="t tight">
<thead><tr><th style="width:21%">Approved days</th><th>${sw("engine")}Engine</th><th>${sw("astra_v1")}Astra V1</th><th>${sw("astra_v2")}Astra V2</th><th>${sw("astra_v2_cohort")}Astra V2 cohort</th></tr></thead>
<tbody>
<tr><td class="k">Trade answers</td><td><b>17</b> <span class="mini">of 521 allowed</span></td><td><b>4</b> <span class="mini">of 20</span></td><td><b>13</b> <span class="mini">of 64 (11 of 54)</span></td><td><b>26</b> <span class="mini">of 88</span></td></tr>
<tr><td class="k">DXY accuracy on approved days</td>
  <td><span class="st wait">awaiting</span> <span class="mini">88 union ${pct(engineTrade.hit_pct)} (${engineTrade.hit}/${engineTrade.scored})</span></td>
  <td><span class="st wait">awaiting</span> <span class="mini">trade agreement 16 of 20</span></td>
  <td><b>${pct(A.v2rep.trades.challenger.hit_pct)}</b> <span class="mini">${A.v2rep.trades.challenger.hit}/${A.v2rep.trades.challenger.scored} · 64 sample</span></td>
  <td><b>${pct(cohortTrade.hit_pct)}</b> <span class="mini">${cohortTrade.hit}/${cohortTrade.scored} · Wilson ≥ ${num(cohortTrade.wilson_lower_95_pct, 1)}%</span></td></tr>
<tr><td class="k">Trade performance on approved days</td>
  <td><span class="st wait">awaiting</span> <span class="mini">native-approval L2L, 41 sessions</span></td>
  <td><span class="st na">not applicable</span> <span class="mini">no entry, stop, target or R</span></td>
  <td><span class="st wait">awaiting</span> <span class="mini">expanded L2L, trade gate</span></td>
  <td><span class="st wait">awaiting</span> <span class="mini">expanded L2L, trade gate</span></td></tr>
</tbody></table>`;

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>Native conviction bands — accuracy with the sample beside every percentage</h2>
      ${bandTable}
      <p class="tiny">Engine and Astra V1: the <b>rulebook band</b> (a lookup on the vote, not a probability). Astra V2 and the cohort arm: the analyst's <b>own conviction 1–5</b>, null on NO_CALL — a different scale, never compared band-for-band. Mean conviction on directional calls ${num(v2c.mean_on_directional_calls, 2)} (V2) and ${num(coh.mean_on_directional_calls, 2)} (cohort); NO_CALL ${v2c.null_count} and ${coh.null_count}.</p>
    </div>
    <div class="grid2">
      <figure class="chart">${chartA}<figcaption>Engine (ink) vs Astra V1 (purple): rulebook band, DXY, scored per band; band 5 never used.</figcaption></figure>
      <figure class="chart">${chartB}<figcaption>Astra V2 (blue, 47 calls) vs the cohort arm (teal, 69 calls): own conviction; band 5 never answered.</figcaption></figure>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>Approved days, and what the bands do not carry</h2>
      ${approvalTable}
      <p class="tiny"><b>Uncalibrated:</b> conviction is not calibrated against outcomes and no monotonic rise is claimed — the cohort arm scores ${pct(cohBand[1].dxy.accuracy_pct)} on band 1 (${cohBand[1].dxy.hit}/${cohBand[1].dxy.scored}) and ${pct(cohBand[4].dxy.accuracy_pct)} on band 4 (${cohBand[4].dxy.hit}/${cohBand[4].dxy.scored}). <b>Unavailable:</b> trade performance by band; engine approved-day accuracy on the full window.</p>
    </div>
  </div>`;

  return page({
    id: "FEC-04", n: 4,
    title: "Conviction performance: two scales, kept apart",
    lead: "The engine's band is a rulebook lookup; the challengers' conviction is the analyst's own 1 to 5. Neither is calibrated, and the report does not treat a higher number as a stronger signal.",
    content,
    note: { label: "What conviction is not", text: "A band is not a probability and an accuracy on a band is not a calibration curve. With 3 to 14 mornings in most bands and none in band 5, these cells describe the sample only; no band is claimed to rank the others." },
    evidence: [SRC.four, SRC.v1, SRC.v2rep, SRC.cohort]
  });
}
function poolArm(arm, ruleKey) {
  const markets = arm.rules[ruleKey].markets;
  const t = { orders: 0, filled: 0, target: 0, stop: 0, open: 0, no_fill: 0, r_net: 0 };
  for (const k of Object.keys(markets)) {
    const m = markets[k];
    t.orders += m.orders; t.filled += m.filled; t.target += m.target; t.stop += m.stop;
    t.open += m.open; t.no_fill += m.no_fill; t.r_net += m.r_net_total;
  }
  t.win_rate = t.target + t.stop > 0 ? (100 * t.target) / (t.target + t.stop) : null;
  t.mean_r = t.filled > 0 ? t.r_net / t.filled : null;
  return t;
}

function l2lPage(A, cfg) {
  const { ruleKey, id, n, ruleName, title, lead, expectationNote } = cfg;
  const src = A.p22.l2l_simulation.sources.find((s) => s.key === "ftmo_mt5_ticks");
  const alt = A.p22.l2l_simulation.sources.find((s) => s.key === "oanda_m5_ba");
  const r = src.rules[ruleKey];
  const altR = alt.rules[ruleKey];
  const arms = A.v2l2l.comparison;

  const numCell = (m) => `<td class="r">${m.orders}</td><td class="r">${m.filled}</td><td class="r">${m.target}</td><td class="r">${m.stop}</td><td class="r">${m.open}</td><td class="r">${m.no_fill}</td>`;
  const row = (name, m, sub) => `<tr><td class="k">${name}${sub ? `<div class="mini">${sub}</div>` : ""}</td><td class="r">${m.sessions_tested}</td>${numCell(m)}<td class="r"><b>${pct(m.win_rate_pct)}</b></td><td class="r"><b>${signed(m.r_net_total, 3)}</b></td><td class="r">${signed(m.mean_r, 4)}</td><td class="r">${num(m.max_drawdown_r, 2)} R<div class="mini">${pct(m.max_drawdown_pct)}</div></td></tr>`;

  const marketRows = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].map((k) => row(k === "BTCUSD" ? "BTC/USD" : k, r.markets[k], "")).join("");
  const pooledRow = `<tr style="background:#F4F6F9"><td class="k">Pooled — four markets<div class="mini">EURUSD → XAUUSD → NAS100 → BTCUSD</div></td><td class="r">${r.pooled.sessions_tested}</td>${numCell(r.pooled)}<td class="r"><b>${pct(r.pooled.win_rate_pct)}</b></td><td class="r"><b>${signed(r.pooled.r_net_total, 3)}</b></td><td class="r">${signed(r.pooled.mean_r, 4)}</td><td class="r">${num(r.pooled.max_drawdown_r, 2)} R<div class="mini">${pct(r.pooled.max_drawdown_pct)}</div></td></tr>`;

  const mainTable = `<table class="t tight">
<thead><tr><th style="width:22%">${ruleName}</th><th class="r">Sess.</th><th class="r">Orders</th><th class="r">Fills</th><th class="r">Win</th><th class="r">Loss</th><th class="r">Open</th><th class="r">No fill</th><th class="r">Win %</th><th class="r">Net R</th><th class="r">Exp.</th><th class="r">Max DD</th></tr></thead>
<tbody>${pooledRow}${marketRows}</tbody></table>`;

  const mech = (m) => `<span class="st wait">awaiting</span> <span class="mini">2-session test: ${m.orders} ord · ${m.filled} fill · ${m.target}W/${m.stop}L/${m.open}O · ${pct(m.win_rate)} · ${signed(m.r_net, 2)} R</span>`;
  const naCell = `<span class="st na">not applicable</span> <span class="mini">no entry, stop, target or R</span>`;
  const awaitCoh = `<span class="st wait">awaiting</span> <span class="mini">expanded L2L over the 88 predictions · 5 overlap mornings</span>`;
  const dash = `<td class="r muted">—</td>`;
  const dashes = dash.repeat(7);
  const eng2 = poolArm(arms.challenger_directional, ruleKey);
  const eng2t = poolArm(arms.challenger_trade, ruleKey);

  const gateTable = `<table class="t tight">
<thead><tr><th style="width:17%">Engine</th><th style="width:12%">Gate</th><th style="width:29%">State on the common frame</th><th class="r">Ord.</th><th class="r">Fill</th><th class="r">W/L/O</th><th class="r">Win%</th><th class="r">Net R</th><th class="r">Exp.</th><th class="r">Max DD</th></tr></thead>
<tbody>
<tr><td class="k">${sw("engine")}25-factor engine</td><td>max opp.</td><td><span class="st ok">verified</span> <span class="mini">Phase 22 standalone · 41 sessions</span></td><td class="r">${r.pooled.orders}</td><td class="r">${r.pooled.filled}</td><td class="r">${r.pooled.target}/${r.pooled.stop}/${r.pooled.open}</td><td class="r"><b>${pct(r.pooled.win_rate_pct)}</b></td><td class="r"><b>${signed(r.pooled.r_net_total, 2)}</b></td><td class="r">${signed(r.pooled.mean_r, 3)}</td><td class="r">${num(r.pooled.max_drawdown_r, 2)} R</td></tr>
<tr><td class="k">${sw("engine")}25-factor engine</td><td>native approval</td><td><span class="st wait">awaiting</span> <span class="mini">trade on ${A.v2rep.ladder.sample.engine_trade_answers} of 41 (called on ${A.v2rep.ladder.sample.engine_called})</span></td>${dashes}</tr>
<tr><td class="k">${sw("astra_v1")}Astra V1</td><td>both gates</td><td>${naCell}</td>${dashes}</tr>
<tr><td class="k">${sw("astra_v2")}Astra V2 · 64</td><td>max opp.</td><td>${mech(eng2)}</td>${dashes}</tr>
<tr><td class="k">${sw("astra_v2")}Astra V2 · 64</td><td>native approval</td><td>${mech(eng2t)}</td>${dashes}</tr>
<tr><td class="k">${sw("astra_v2_cohort")}Astra V2 cohort · 88</td><td>both gates</td><td>${awaitCoh}</td>${dashes}</tr>
</tbody></table>`;
  const altTable = `<table class="t tight">
<thead><tr><th style="width:24%">Second source · OANDA price=BA</th><th class="r">Sess.</th><th class="r">Ord.</th><th class="r">Fill</th><th class="r">Win</th><th class="r">Loss</th><th class="r">Open</th><th class="r">No fill</th><th class="r">Win %</th><th class="r">Net R</th><th class="r">Exp.</th><th class="r">Max DD</th></tr></thead>
<tbody>${row("Pooled — filed apart, never blended", altR.pooled, "")}</tbody></table>`;

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>Engine · the standalone simulation on the one archived ladder</h2>
      ${mainTable}
      <p class="tiny">41 sessions 2026-10-05 → 2026-11-30, four markets, primary basis FTMO tick-rebuilt bid/ask tapes. Orders = taken setups with valid geometry; fills reached the dealing side; <b>wins</b> reached the target, <b>losses</b> the stop; open and no-fill are never a win or a loss. Win rate = wins / (wins + losses). ${expectationNote}</p>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>All four engines · maximum opportunity versus native approval</h2>
      ${gateTable}
      <p class="tiny"><b>Maximum opportunity</b> arms the ladder on every morning a direction is given; <b>native approval</b> only on the mornings trade = yes. One side rule (USD-bullish → short the USD-quoted lanes), arming first_per_pair. The Astra V2 test is 2 overlap mornings (2026-10-05, 2026-11-06) — not a performance reading; the cohort arm's 5 ladder-eligible mornings are recorded, not scored.</p>
    </div>
    <div>
      <h2 class="sec"><span class="num">03</span>Second source, kept apart</h2>
      ${altTable}
    </div>
  </div>`;

  return page({
    id, n, title, lead, content,
    note: { label: "What this is and is not", text: "A mechanics measurement on 41 sessions and one ladder snapshot — not a strategy result, not an edge and not a forecast. The two venues disagree on the sign of the Half L2L 3R total, which is what eleven sessions of one ladder can do; the second source is never averaged into the primary." },
    evidence: [SRC.p22, SRC.v2l2l, SRC.v2rep, SRC.export]
  });
}

function page05(A) {
  const r = A.p22.l2l_simulation.sources.find((s) => s.key === "ftmo_mt5_ticks").rules.documented_reclaim_5r.pooled;
  return l2lPage(A, {
    ruleKey: "documented_reclaim_5r", id: "FEC-05", n: 5,
    ruleName: "Full L2L 5R",
    title: "Full L2L 5R: mechanics on one archived ladder",
    lead: `The original 22-rung ladder, entry on a touch, a stop at reward ÷ 5 and a 5R target, on the 41 sessions the archived snapshot can price. Pooled: ${r.orders} orders, ${r.filled} fills, ${pct(r.win_rate_pct)} win rate, ${signed(r.r_net_total, 3)} R.`,
    expectationNote: `Expectancy is the mean R per filled trade (${signed(r.mean_r, 4)} R pooled).`
  });
}

function page06(A) {
  const r = A.p22.l2l_simulation.sources.find((s) => s.key === "ftmo_mt5_ticks").rules.documented_reclaim_3r.pooled;
  return l2lPage(A, {
    ruleKey: "documented_reclaim_3r", id: "FEC-06", n: 6,
    ruleName: "Half L2L 3R",
    title: "Half L2L 3R: midpoints and a 3R target",
    lead: `The archived 22 rungs plus every midpoint (43 rungs), a stop at reward ÷ 3 and a 3R target, on the same 41 sessions. Pooled: ${r.orders} orders, ${r.filled} fills, ${pct(r.win_rate_pct)} win rate, ${signed(r.r_net_total, 3)} R.`,
    expectationNote: `Expectancy is the mean R per filled trade (${signed(r.mean_r, 4)} R pooled). The midpoint grid is a derived grid — archived rungs plus midpoints, never hand-marked.`
  });
}

module.exports = { page04, page05, page06 };
