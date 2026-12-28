"use strict";
// FEC-01 Executive scorecard, FEC-02 Directional performance, FEC-03 Fair same-day comparison.
const { esc, pct, signed, signedPp, num, ratio, usd, mark, bar, mixBar, NB } = require("./format");
const charts = require("./charts");
const { C, COL, SRC, sw, page, cellAcc } = require("./pagekit");

function page01(A) {
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const v1d = A.v1.diagnostic.dxy;
  const v2d = A.v2.engines[0];
  const coh = A.cohort.engines[0];
  const p5 = A.p22.headline.l2l.primary.documented_reclaim_5r;
  const p3 = A.p22.headline.l2l.primary.documented_reclaim_3r;

  const cards = `<div class="cards">
  <div class="card" style="border-left-color:${COL.engine}">
    <div class="en">${sw("engine")}25-factor engine</div>
    <div class="es">Programmatic rulebook · sealed dataset v12</div>
    <div class="em">2024-12-02 → 2026-11-30<br><b>521 sessions</b> · 109 calls · 17 trade approvals<br>sealed run · no API cost</div>
    <span class="tag ok">directional verified</span>
  </div>
  <div class="card" style="border-left-color:${COL.astra_v1}">
    <div class="en">${sw("astra_v1")}Astra V1</div>
    <div class="es">gpt-6.3-astra · 20-morning diagnostic</div>
    <div class="em">2025-01-28 → 2026-11-02<br><b>20 mornings</b> · 1 request · ${usd(A.v1.diagnostic.cost.total_usd)}<br>execution 8307</div>
    <span class="tag ok">directional verified</span>
  </div>
  <div class="card" style="border-left-color:${COL.astra_v2}">
    <div class="en">${sw("astra_v2")}Astra V2</div>
    <div class="es">gpt-6.3-astra · 64-morning purchased arm</div>
    <div class="em">2024-12-19 → 2026-11-06<br><b>54 balanced primary</b> · 64 extended<br>1 request · ${usd(v2d.cost.total_usd)} · execution ${v2d.execution.execution_id}</div>
    <span class="tag ok">directional verified</span>
  </div>
  <div class="card" style="border-left-color:${COL.astra_v2_cohort}">
    <div class="en">${sw("astra_v2_cohort")}Astra V2 cohort</div>
    <div class="es">gpt-6.3-astra · 88-morning expansion</div>
    <div class="em">2024-12-19 → 2026-11-19<br><b>ten cohorts of 32</b> · union of 88 mornings<br>1 request · ${usd(coh.cost.total_usd)} · execution ${coh.execution.execution_id}</div>
    <span class="tag ok">directional verified</span>
  </div>
</div>`;

  const row = (label, cells) => `<tr><td class="k">${label}</td>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  const group = (label) => `<tr class="alt"><td colspan="5" class="tiny" style="letter-spacing:.1em;text-transform:uppercase;font-weight:700;color:${C.label}">${label}</td></tr>`;

  const table = `<table class="t small">
<thead><tr><th style="width:21%">Scorecard</th><th>${sw("engine")}25-factor engine</th><th>${sw("astra_v1")}Astra V1</th><th>${sw("astra_v2")}Astra V2</th><th>${sw("astra_v2_cohort")}Astra V2 cohort</th></tr></thead>
<tbody>
${group("Signal quality · DXY")}
${row("Directional accuracy", [
    cellAcc({ value: c1.accuracy_pct, hit: c1.hit, scored: c1.scored, wilson: c1.wilson_lower_95_pct, colour: COL.engine, extra: `521 sessions · ${c1.calls} calls` }),
    cellAcc({ value: v1d.astra_v1.accuracy_pct, hit: v1d.astra_v1.hit, scored: v1d.astra_v1.scored, wilson: v1d.astra_v1.wilson_lower_95_pct, colour: COL.astra_v1, extra: "20-morning diagnostic · 18 calls" }),
    cellAcc({ value: v2d.dxy.accuracy_pct, hit: v2d.dxy.hit, scored: v2d.dxy.scored, wilson: v2d.dxy.wilson_lower_95_pct, colour: COL.astra_v2, extra: "54 balanced primary · 39 calls" }),
    cellAcc({ value: coh.dxy.accuracy_pct, hit: coh.dxy.hit, scored: coh.dxy.scored, wilson: coh.dxy.wilson_lower_95_pct, colour: COL.astra_v2_cohort, extra: "88-session union · 64 calls" })
  ])}
${row("Approved-day accuracy", [
    `<span class="mid">${mark("wait")}</span><div class="mini">not published for the 521-session window (88 union: 33.33 %, 4/12)</div>`,
    `<span class="mid">${mark("wait")}</span><div class="mini">not published; 4 trade answers</div>`,
    cellAcc({ value: A.v2rep.trades.challenger.hit_pct, hit: A.v2rep.trades.challenger.hit, scored: A.v2rep.trades.challenger.scored, colour: COL.astra_v2, extra: `64-morning sample · ${A.v2rep.trades.challenger.trades} trade days` }),
    cellAcc({ value: A.cohort.trades.challenger.benchmarks.DXY.hit_pct, hit: A.cohort.trades.challenger.benchmarks.DXY.hit, scored: A.cohort.trades.challenger.benchmarks.DXY.scored, wilson: A.cohort.trades.challenger.benchmarks.DXY.wilson_lower_95_pct, colour: COL.astra_v2_cohort, extra: "26 trade days · engine 33.33 % (4/12)" })
  ])}
${row("Trade approvals", [
    `<b>17</b> <span class="mini">of 109 calls · all allowed</span>`,
    `<b>4</b> <span class="mini">of 20 · engine 2</span>`,
    `<b>13</b> <span class="mini">of 64 (11 of 54) · engine 10</span>`,
    `<b>26</b> <span class="mini">of 88 · engine 14</span>`
  ])}
${group("Trade execution · L2L simulation")}
${row("Trades filled · Full 5R / Half 3R", [
    `<span class="num" style="font-size:12.4pt">${p5.trades} <span class="mini">/</span> ${p3.trades}</span><div class="mini">41 sessions · 4 markets · FTMO ticks</div>`,
    cellAcc({ status: "na", extra: "no entry, stop, target or R" }),
    cellAcc({ status: "wait", extra: "2-session test only (FEC-05)" }),
    cellAcc({ status: "wait", extra: "expanded L2L · 5 overlap mornings" })
  ])}
${row("Actual win rate", [
    `<span class="num" style="font-size:12.4pt">${pct(p5.win_rate_pct)} <span class="mini">/</span> ${pct(p3.win_rate_pct)}</span><div class="mini">target / (target + stop)</div>`,
    `<span class="mid muted">—</span>`, `<span class="st wait">awaiting</span>`, `<span class="st wait">awaiting</span>`
  ])}
${row("Net R", [
    `<span class="num" style="font-size:12.4pt">${signed(p5.r_net_total)} <span class="mini">/</span> ${signed(p3.r_net_total)}</span><div class="mini">sum of each filled path's R</div>`,
    `<span class="mid muted">—</span>`, `<span class="st wait">awaiting</span>`, `<span class="st wait">awaiting</span>`
  ])}
${row("Max drawdown", [
    `<span class="num" style="font-size:12.4pt">${num(p5.max_drawdown_r, 2)} R <span class="mini">/</span> ${num(p3.max_drawdown_r, 2)} R</span><div class="mini">${pct(p5.max_drawdown_pct)} / ${pct(p3.max_drawdown_pct)} of peak</div>`,
    `<span class="mid muted">—</span>`, `<span class="st wait">awaiting</span>`, `<span class="st wait">awaiting</span>`
  ])}
</tbody></table>`;

  const legend = `<div class="legend">
    <span><span class="st ok">verified</span> from a committed artefact</span>
    <span><span class="st wait">awaiting</span> Data Gatherer — nothing estimated</span>
    <span><span class="st na">not applicable</span> no such figure</span>
    <span class="quiet">Engine execution: standalone Phase 22 simulation, 41 ladder-eligible sessions 2026-10-05 → 2026-11-30</span>
  </div>`;

  const content = `<div class="stack">${cards}${legend}${table}</div>`;

  return page({
    id: "FEC-01", n: 1,
    title: "Executive scorecard: four engines on one contract",
    lead: "One frozen USD-session contract scores the 25-factor engine and three Astra arms. Signal quality is verified for all four; trade execution exists only for the engine's own 41-session L2L simulation. Each column is on its own sample — FEC-03 is the like-for-like frame.",
    content,
    note: { label: "How to read this page", text: "Four engines, one polarity rule and one frozen flat band per market. A directional call is BULLISH or BEARISH for the dollar; NO_CALL leaves the denominator and is never a miss. Where the Data Gatherer has not returned a figure the cell says <b>awaiting</b> — no value is estimated, borrowed or inferred." },
    evidence: [SRC.four, SRC.v1, SRC.v2, SRC.v2rep, SRC.cohort, SRC.p22]
  });
}
function page02(A) {
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const v1 = A.v1.diagnostic;
  const v2 = A.v2;
  const coh = A.cohort;
  const v2r = A.v2rep.directional.samples;
  const cohHead = Object.fromEntries(coh.headline.map((h) => [h.market, h]));
  const p22m = Object.fromEntries(A.p22.four_market_direction.markets.map((m) => [m.key, m]));

  const frame = (name, mornings, eng, chall, diff) => {
    const engCell = `<b>${eng.calls}</b> calls${eng.split ? ` (${eng.split})` : ""} · ${ratio(eng.hit, eng.miss)} <span class="mini">(H/M)</span> · <b>${pct(eng.accuracy_pct)}</b> <span class="mini">Wilson ≥ ${num(eng.wilson, 2)}${NB}%</span>`;
    const chCell = chall
      ? `<b>${chall.calls}</b> (${chall.bull} B / ${chall.bear} S) · <b>${chall.noCall}</b> NO_CALL · ${ratio(chall.hit, chall.miss)} · <b>${pct(chall.accuracy_pct)}</b> <span class="mini">Wilson ≥ ${num(chall.wilson, 2)}${NB}%</span>`
      : `<span class="st na">no challenger on this frame</span>`;
    return `<tr><td class="k">${name}<div class="mini">${mornings}</div></td><td>${engCell}</td><td>${chCell}${chall ? mixBar(chall.bull, chall.bear, chall.noCall, chall.colour) : ""}</td><td class="r">${diff == null ? "—" : signedPp(diff)}</td></tr>`;
  };

  const dxyTable = `<table class="t small">
<thead><tr><th style="width:18%">Frame · mornings</th><th style="width:27%">Engine · calls (B/S) · hit/miss · accuracy</th><th style="width:40%">Challenger (its own colour) · calls · NO_CALL · hit/miss · accuracy</th><th class="r">Δ challenger − engine</th></tr></thead>
<tbody>
${frame("Engine full window", `${A.four.sessions.run} sessions · 2024-12-02 → 2026-11-30`, { calls: c1.calls, split: `${A.four.sessions.bullish} B / ${A.four.sessions.bearish} S`, hit: c1.hit, miss: c1.miss, accuracy_pct: c1.accuracy_pct, wilson: c1.wilson_lower_95_pct }, null, null)}
${frame("Astra V1 diagnostic", "20 mornings · 2025-01-28 → 2026-11-02", { calls: 20, hit: v1.dxy.engine.hit, miss: v1.dxy.engine.miss, accuracy_pct: v1.dxy.engine.accuracy_pct, wilson: v1.dxy.engine.wilson_lower_95_pct }, { calls: 18, bull: v1.astra_answers.direction.BULLISH, bear: v1.astra_answers.direction.BEARISH, noCall: v1.astra_answers.direction.NO_CALL, hit: v1.dxy.astra_v1.hit, miss: v1.dxy.astra_v1.miss, accuracy_pct: v1.dxy.astra_v1.accuracy_pct, wilson: v1.dxy.astra_v1.wilson_lower_95_pct, colour: COL.astra_v1 }, v1.dxy.astra_v1.accuracy_pct - v1.dxy.engine.accuracy_pct)}
${frame("Astra V2 balanced primary", "54 mornings · 27 hit / 27 miss", { calls: v2r.balanced.engine.DXY.directional, hit: v2r.balanced.engine.DXY.hit, miss: v2r.balanced.engine.DXY.miss, accuracy_pct: v2r.balanced.engine.DXY.accuracy_pct, wilson: v2r.balanced.engine.DXY.wilson_lower_95_pct }, { calls: v2.engines[0].dxy.directional, bull: v2.engines[0].answers.BULLISH, bear: v2.engines[0].answers.BEARISH, noCall: v2.engines[0].answers.NO_CALL, hit: v2.engines[0].dxy.hit, miss: v2.engines[0].dxy.miss, accuracy_pct: v2.engines[0].dxy.accuracy_pct, wilson: v2.engines[0].dxy.wilson_lower_95_pct, colour: COL.astra_v2 }, v2.headline.balanced_primary.difference_llm_minus_engine_pct)}
${frame("Astra V2 extended", "64 mornings · 27 hit / 37 miss", { calls: v2r.extended.engine.DXY.directional, hit: v2r.extended.engine.DXY.hit, miss: v2r.extended.engine.DXY.miss, accuracy_pct: v2r.extended.engine.DXY.accuracy_pct, wilson: v2r.extended.engine.DXY.wilson_lower_95_pct }, { calls: v2.engines[0].extended.dxy.directional, bull: v2.engines[0].extended.answers.BULLISH, bear: v2.engines[0].extended.answers.BEARISH, noCall: v2.engines[0].extended.answers.NO_CALL, hit: v2.engines[0].extended.dxy.hit, miss: v2.engines[0].extended.dxy.miss, accuracy_pct: v2.engines[0].extended.dxy.accuracy_pct, wilson: v2.engines[0].extended.dxy.wilson_lower_95_pct, colour: COL.astra_v2 }, v2.headline.extended.difference_llm_minus_engine_pct)}
${frame("Astra V2 cohort union", "88 mornings · ten balanced cohorts", { calls: cohHead.DXY.engine.directional, hit: cohHead.DXY.engine.hit, miss: cohHead.DXY.engine.miss, accuracy_pct: cohHead.DXY.engine.accuracy_pct, wilson: cohHead.DXY.engine.wilson_lower_95_pct }, { calls: coh.engines[0].dxy.directional, bull: coh.engines[0].answers.BULLISH, bear: coh.engines[0].answers.BEARISH, noCall: coh.engines[0].answers.NO_CALL, hit: coh.engines[0].dxy.hit, miss: coh.engines[0].dxy.miss, accuracy_pct: coh.engines[0].dxy.accuracy_pct, wilson: coh.engines[0].dxy.wilson_lower_95_pct, colour: COL.astra_v2_cohort }, cohHead.DXY.difference_llm_minus_engine_pct)}
</tbody></table>`;
  const mk = (engineO, v1O, v2O, cohO, cohEng) => {
    const cell = (o, colour, extra) => {
      if (!o) return `<span class="st na">not published</span>`;
      const hitPart = o.hit != null && o.scored != null ? `${o.hit}/${o.scored}` : `${o.scored} scored`;
      return `<span class="num" style="font-size:11.4pt">${pct(o.accuracy_pct)}</span><div class="mini">${hitPart}${extra || ""}</div>${bar(o.accuracy_pct, o.wilson_lower_95_pct, colour)}`;
    };
    return `<tr><td class="k">${esc(engineO.label.replace(/ \(.*\)$/, ""))}</td>
      <td>${cell(engineO, COL.engine, engineO.flat != null ? ` · ${engineO.flat} flat · ${engineO.no_outcome} no&nbsp;out.` : "")}</td>
      <td>${cell(v1O, COL.astra_v1, v1O && v1O.no_call != null ? ` · ${v1O.no_call} NO_CALL` : "")}</td>
      <td>${cell(v2O, COL.astra_v2, v2O ? " · 15 NO_CALL" : "")}</td>
      <td>${cell(cohO, COL.astra_v2_cohort, cohO ? " · 19 NO_CALL" : "")}</td>
      <td style="background:#F7F9FB">${cell(cohEng, "#8A98A8", "")}</td></tr>`;
  };

  const v1m = Object.fromEntries(v1.other_benchmarks.map((m) => [m.market, m]));
  const v2m = Object.fromEntries(v2.engines[0].other_benchmarks.map((m) => [m.market, m]));
  const cohm = Object.fromEntries(coh.engines[0].other_benchmarks.map((m) => [m.market, m]));
  const marketRows = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].map((k) => {
    const e = p22m[k];
    const cm = cohHead[k];
    return mk(
      { label: e.label, accuracy_pct: e.accuracy_pct, hit: e.hit, scored: e.scored, wilson_lower_95_pct: e.wilson_lower_95_pct, flat: e.flat, no_outcome: e.no_outcome },
      v1m[k] ? { accuracy_pct: v1m[k].astra_v1.accuracy_pct, scored: v1m[k].astra_v1.scored, wilson_lower_95_pct: null, no_call: v1m[k].astra_v1.no_call } : null,
      v2m[k] ? { accuracy_pct: v2m[k].accuracy_pct, scored: v2m[k].scored, wilson_lower_95_pct: v2m[k].wilson_lower_95_pct } : null,
      { accuracy_pct: cohm[k].accuracy_pct, hit: cohm[k].hit, scored: cohm[k].scored, wilson_lower_95_pct: cohm[k].wilson_lower_95_pct },
      { accuracy_pct: cm.engine.accuracy_pct, hit: cm.engine.hit, scored: cm.engine.scored, wilson_lower_95_pct: cm.engine.wilson_lower_95_pct }
    );
  }).join("");

  const marketsTable = `<table class="t small">
<thead><tr><th style="width:13%">Market</th><th>${sw("engine")}Engine · own window</th><th>${sw("astra_v1")}Astra V1 · 20</th><th>${sw("astra_v2")}Astra V2 · 54</th><th>${sw("astra_v2_cohort")}Astra V2 cohort · 88</th><th style="background:#EEF1F5">Engine · on the 88 union</th></tr></thead>
<tbody>${marketRows}</tbody></table>`;

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>DXY.cash — the primary benchmark, paired on the same mornings</h2>
      ${dxyTable}
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>The four traded markets — accuracy beside its denominator</h2>
      ${marketsTable}
      <p class="tiny">Market labels follow the artefacts: XAU/USD is an OANDA broker spot quote, NAS100 an OANDA broker CFD quote and BTC/USD the FTMO broker crypto CFD (hourly mid). The engine's BTC/USD direction is the Phase 22 addition (510 of 521 sessions); sealed scoring covers the other three. Astra V1 published three benchmarks only — BTC/USD is not published for it.</p>
    </div>
  </div>`;

  return page({
    id: "FEC-02", n: 2,
    title: "Directional performance: DXY and four traded markets",
    lead: "Calls, hits, misses, abstentions and accuracy, each beside its own denominator. Bullish and bearish are dollar directions: USD-bullish predicts DXY up and the three USD-quoted markets down.",
    content,
    note: { label: "Denominators", text: "A morning scores only when a direction was issued, the outcome was readable and the move left the frozen flat band (DXY 0.086 %, EUR/USD 0.100 %, XAU/USD 0.152 %, NAS100 0.210 %, BTC/USD 0.553 %). NO_CALL is an abstention and is neither a hit nor a miss; a flat or unreadable outcome leaves the denominator too." },
    evidence: [SRC.four, SRC.v1, SRC.v2, SRC.v2rep, SRC.cohort, SRC.p22]
  });
}
function page03(A) {
  const coh = A.cohort;
  const head = Object.fromEntries(coh.headline.map((h) => [h.market, h]));
  const MK = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

  const cohortRows = coh.cohorts.map((k, i) => {
    const m = k.matched_date;
    const e = k.own_market.engine;
    const l = k.own_market.llm;
    return `<tr${i % 2 ? ' class="alt"' : ""}><td class="k">${esc(k.bucket.replace("|", " "))} <span class="mini">· ${k.sessions}</span></td>
      <td class="c mini">${k.exposure_mix.V2}/${k.exposure_mix.V1}/${k.exposure_mix.NEW}</td>
      <td><b>${pct(e.accuracy_pct, 0)}</b> <span class="mini">${e.hit}/${e.scored}</span></td>
      <td><b>${pct(l.accuracy_pct)}</b> <span class="mini">${l.hit}/${l.scored} · ${k.llm_no_calls} NC</span></td>
      <td class="c"><b>${m.paired_scored}</b> <span class="mini">of ${m.dates}</span></td>
      <td class="c">${m.pairs.both_hit} / ${m.pairs.engine_only_hit} / ${m.pairs.llm_only_hit} / ${m.pairs.both_miss}</td>
      <td class="r"><b>${pct(m.engine_accuracy_pct, 0)}</b> <span class="mini">vs</span> <b>${pct(m.llm_accuracy_pct, 0)}</b> <span class="mini">(${signedPp(m.difference_llm_minus_engine_pct, 0)})</span></td></tr>`;
  }).join("");

  const cohortTable = `<table class="t tight">
<thead><tr><th style="width:15%">Cohort · 32</th><th class="c" style="width:8%">V2/V1/new</th><th style="width:12%">${sw("engine")}Engine</th><th style="width:19%">${sw("astra_v2_cohort")}Astra V2 cohort</th><th class="c" style="width:11%">Both scored</th><th class="c" style="width:15%">Paired hit outcome</th><th class="r">Paired accuracy</th></tr></thead>
<tbody>${cohortRows}</tbody></table>`;

  const unionRows = MK.map((k, i) => {
    const h = head[k];
    const eng = h.engine;
    const llm = h.llm;
    const skipped = coh.abstention.engine_on_no_call_mornings[k];
    return `<tr${i % 2 ? ' class="alt"' : ""}><td class="k">${k === "DXY" ? "DXY.cash" : k}</td>
      <td><b>${pct(eng.accuracy_pct)}</b> <span class="mini">${eng.hit}/${eng.scored} · ${eng.flat} flat · ${eng.no_outcome} no out.</span></td>
      <td><b>${pct(llm.accuracy_pct)}</b> <span class="mini">${llm.hit}/${llm.scored} · ${llm.flat} flat · ${llm.no_outcome} no out. · ${llm.no_call} NC</span></td>
      <td class="r"><b>${signedPp(h.difference_llm_minus_engine_pct)}</b></td>
      <td class="r"><b>${pct(skipped.accuracy_pct, 1)}</b> <span class="mini">${skipped.hit}/${skipped.scored}</span></td></tr>`;
  }).join("");

  const unionTable = `<table class="t tight">
<thead><tr><th style="width:13%">88-session union</th><th style="width:28%">${sw("engine")}Engine · accuracy, hit/scored, outcome</th><th style="width:32%">${sw("astra_v2_cohort")}Astra V2 cohort · accuracy, hit/scored, outcome</th><th class="r">Δ arm − engine</th><th class="r" style="width:13%">Engine on the 19 NO_CALL</th></tr></thead>
<tbody>${unionRows}</tbody></table>`;

  const chart = charts.groupedBars({
    title: "Accuracy on the 88-session union (hit / scored)",
    rows: MK.map((k) => ({
      label: k === "DXY" ? "DXY.cash" : k,
      sub: "",
      series: [
        { value: head[k].engine.accuracy_pct, colour: COL.engine, text: `${pct(head[k].engine.accuracy_pct, 1)}  ${head[k].engine.hit}/${head[k].engine.scored}` },
        { value: head[k].llm.accuracy_pct, colour: COL.astra_v2_cohort, text: `${pct(head[k].llm.accuracy_pct, 1)}  ${head[k].llm.hit}/${head[k].llm.scored}` }
      ]
    })),
    labelW: 70, rightW: 92, rowH: 21, width: 500
  });

  const content = `<div class="stack">
    <div>
      <h2 class="sec"><span class="num">01</span>Ten balanced 32/32 cohorts — own market, both scored on the same dates</h2>
      ${cohortTable}
      <p class="tiny">Paired hit outcome is <b>both hit / engine only / llm only / both miss</b> on the dates both arms scored; the paired accuracy is on those dates only. Engine 32/32 on a hit cohort is the cohort design, not a measurement.</p>
    </div>
    <div>
      <h2 class="sec"><span class="num">02</span>The 88-session union — five markets, one denominator each</h2>
      ${unionTable}
    </div>
    <figure class="chart">${chart}<figcaption>88-session union: engine (ink) and Astra V2 cohort arm (teal); each bar prints its accuracy and its own hit/scored denominator.</figcaption></figure>
  </div>`;

  return page({
    id: "FEC-03", n: 3,
    title: "Fair same-day comparison: ten cohorts, 88 union",
    lead: "The Data Gatherer drew ten cohorts of 32 mornings — five markets by 32 engine hits and 32 engine misses — date-deduplicated into one union of 88 mornings. Verified here: the engine against the 88-morning Astra V2 cohort arm, with paired scored sessions shown apart from the full denominators.",
    content,
    note: { label: "Pairing rule · awaiting", text: "A paired accuracy uses only the dates both arms scored on that cohort's own market; unpaired dates are counted beside it. <b>Awaiting the Data Gatherer:</b> same-frame re-scoring of the Astra V1 (20) and Astra V2 (64) answers on these cohorts and the union (16 V1-exposed, 64 V2-exposed, 8 new)." },
    evidence: [SRC.cohort, SRC.export]
  });
}
module.exports = { page01, page02, page03 };

