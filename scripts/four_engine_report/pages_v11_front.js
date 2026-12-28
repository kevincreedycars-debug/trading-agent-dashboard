"use strict";
// Pages FEC-R01 to FEC-R03 of the v1.1 rebuild: the answer, the cross-market view, the strength labels.
const { esc, pct, num, signed, ratio, NB } = require("./format");
const K = require("./pagekit_v11");
const { page, sw, COL, SRC, cellAcc, answerRow } = K;
const { groupedBars } = require("./charts");
const { ENGINES, MARKETS, TRADED, FRAME, VENUE, RULE, COND } = require("./view_v11");

const DXY = "DXY";

function page01(V) {
  const { S, dir, dirSummary, pooled, derive, root } = V;
  const d = (f, e) => dir(f, e, DXY).overall;
  const sum = (f, e) => dirSummary(f, e);
  const ex = (e, rule) => pooled(FRAME.union, e, VENUE.ftmo, rule, COND.max);
  const sep521 = derive.separation521, sep88 = derive.separation88;

  const cards = ENGINES.map((e) => {
    const o = d(FRAME.union, e);
    const s = sum(FRAME.union, e);
    return `<div class="card" style="border-left-color:${COL[e]}">
<div class="en">${sw(e)}${e} · ${esc(S.engines[e].short)}</div>
<div class="es">88-session union · ${s.called_sessions} calls · ${s.trade_approved_days} approved days</div>
<div class="em"><b>DXY ${pct(o.accuracy_pct)}</b> · ${ratio(o.correct, o.scored_denominator)} scored · Wilson ≥ ${num(o.wilson_lower_95_pct, 2)}${NB}%</div>
<div class="em">5R / 3R net R: <b>${signed(ex(e, RULE.full).net_r)}</b> / <b>${signed(ex(e, RULE.half).net_r)}</b></div>
</div>`;
  }).join("\n");

  const row = (f, e) => {
    const o = d(f, e);
    return `<tr><td class="k">${sw(e)}${e}</td><td>${f === FRAME.window ? "521 sessions" : "88 union"}</td><td class="r">${o.calls}</td>
<td>${cellAcc({ value: o.accuracy_pct, hit: o.correct, scored: o.scored_denominator, wilson: null, colour: COL[e], compact: true })}</td>
<td class="r">${num(o.wilson_lower_95_pct, 2)}${NB}%</td><td class="r">${sum(f, e).trade_approved_days}</td><td class="r">${pct(o.trade_approved_accuracy_pct)}</td></tr>`;
  };
  const table = `<table class="t small">
<colgroup><col style="width:8%"><col style="width:13%"><col style="width:9%"><col style="width:24%"><col style="width:13%"><col style="width:15%"><col style="width:18%"></colgroup>
<thead><tr><th>Engine</th><th>Frame</th><th class="r">Calls</th><th>DXY accuracy (hit / scored)</th><th class="r">Wilson ≥ 95&nbsp;%</th><th class="r">Approved days</th><th class="r">Approved DXY accuracy</th></tr></thead>
<tbody>
${ENGINES.slice(0, 3).map((e) => row(FRAME.window, e)).join("\n")}
${ENGINES.map((e) => row(FRAME.union, e)).join("\n")}
</tbody></table>
<p class="sub">A, B and C answer all 521 sessions; D the 88-morning union only, the identical frame. Approved days are each engine's own gate, never like-for-like.</p>`;
  // Which engine leads on each market in the identical 88-session frame.
  const leaders = MARKETS.map((m) => `${m} ${ENGINES.reduce((a, e) => (d(FRAME.union, e) && dir(FRAME.union, e, m).overall.accuracy_pct > dir(FRAME.union, a, m).overall.accuracy_pct ? e : a), ENGINES[0])}`);
  const bandA = V.exec(FRAME.union, "A", VENUE.ftmo, RULE.full, COND.max).by_band;
  const bandNote = `A's VERY_STRONG band turns ${bandA.VERY_STRONG.orders} of its ${ex("A", RULE.full).orders} orders for ${signed(bandA.VERY_STRONG.net_r)} R, its worst band, while its WEAK band turns ${bandA.WEAK.orders} orders for ${signed(bandA.WEAK.net_r)} R`;
  const thisLeader = sep88.leader;
  const leadTraded = TRADED.map((m) => dir(FRAME.union, thisLeader, m).overall.accuracy_pct);
  const unionAcc = ENGINES.map((e) => d(FRAME.union, e).accuracy_pct);
  const armsPositive = ENGINES.filter((e) => ex(e, RULE.full).net_r > 0).length + ENGINES.filter((e) => ex(e, RULE.half).net_r > 0).length;

  const answers = [
    answerRow("Which engine called DXY best?",
      `${sw(thisLeader)}<b>${thisLeader}</b> leads on both frames — ${pct(d(FRAME.window, thisLeader).accuracy_pct)} on 521 sessions, ${pct(sep88.maxAccuracy)} on the 88 union — but on neither frame does its Wilson 95&nbsp;% lower bound (${num(sep521.leaderWilson, 2)}${NB}% and ${num(sep88.leaderWilson, 2)}${NB}%) clear the best point accuracy of another engine (${num(sep521.bestOther, 2)}${NB}% and ${num(sep88.bestOther, 2)}${NB}%). The four are not separable on this evidence.`,
      "1"),
    answerRow("Does the DXY order carry to the traded markets?",
      `No. The leader changes by market: ${esc(leaders.join(", "))} on the 88 union. ${thisLeader}'s own four traded-market accuracies run from ${pct(Math.min(...leadTraded))} to ${pct(Math.max(...leadTraded))}.`,
      "2"),
    answerRow("Do the higher bands call or trade better?",
      `No. In every engine that labels strength the top band is not the most accurate on DXY (A's WEAK band is its best at ${pct(dir(FRAME.window, "A", DXY).by_band.WEAK.accuracy_pct)}). In execution ${esc(bandNote)}.`,
      "3"),
    answerRow("What did the frozen rule return?",
      `On the identical 88 sessions at FTMO MT5 ticks, max-opportunity gate, 5R net R: ${ENGINES.map((e) => `${e} ${signed(ex(e, RULE.full).net_r)}`).join(", ")}. On the 3R rule: ${ENGINES.map((e) => `${e} ${signed(ex(e, RULE.half).net_r)}`).join(", ")}. ${ENGINES.filter((e) => ex(e, RULE.full).net_r > 0).length + ENGINES.filter((e) => ex(e, RULE.half).net_r > 0).length} of the eight arms ends above zero.`,
      "4–5")
  ].join("\n");

  const content = `<div class="stack">
<div class="cards">${cards}</div>
<h2 class="sec"><span class="num">01</span>DXY directional accuracy on both frames, with its denominator</h2>
${table}
<h2 class="sec"><span class="num">02</span>The four owner questions, answered on the sealed package</h2>
<table class="t small xs"><colgroup><col style="width:22%"><col style="width:65%"><col style="width:13%"></colgroup>
<thead><tr><th>Question</th><th>What the sealed package shows</th><th class="r">See page</th></tr></thead>
<tbody>${answers}</tbody></table>
</div>`;

  return page({
    id: "FEC-R01", n: 1,
    title: "The answer: four engines on one sealed package, and no separable winner",
    lead: `The Data Gatherer's sealed 28 December package scores four USD engines on one frozen contract. On the identical 88-session frame the four DXY accuracies run from ${pct(Math.min(...unionAcc))} to ${pct(Math.max(...unionAcc))}, no engine's Wilson lower bound clears another's point accuracy, and ${armsPositive === 1 ? "of the eight execution arms only one ends above zero" : `${armsPositive} of the eight execution arms end above zero`}.`,
    content,
    note: {
      label: "The verdict",
      text: "Descriptive comparison on sealed evidence, not a validated replacement. No engine is shown to be the better caller, no rule or model is approved, no position or order follows, and no figure here is an edge claim. The v1.0 files are untouched; the owner chooses which engine, if any, becomes the reference for the next phase."
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }, { file: SRC.execution.file, text: SRC.execution.text }],
    root
  });
}

function page02(V) {
  const { S, dir, cohort, derive, root } = V;
  const o = (f, e, m) => dir(f, e, m).overall;
  const topOf = (m) => ENGINES.reduce((a, e) => (o(FRAME.union, e, m).accuracy_pct > o(FRAME.union, a, m).accuracy_pct ? e : a), ENGINES[0]);

  const rows = MARKETS.map((m) => ({
    label: m,
    sub: `${Math.min(...ENGINES.map((e) => o(FRAME.union, e, m).scored_denominator))}–${Math.max(...ENGINES.map((e) => o(FRAME.union, e, m).scored_denominator))} scored`,
    series: ENGINES.map((e) => ({
      value: o(FRAME.union, e, m).accuracy_pct, colour: COL[e], text: `${e} ${pct(o(FRAME.union, e, m).accuracy_pct, 1)}`
    }))
  }));
  const chart = groupedBars({
    rows, labelW: 62, rightW: 80, rowH: 24, max: 100, ticks: [0, 25, 50, 75, 100], suffix: "%",
    title: "Directional accuracy on the identical 88 sessions: four engines, five markets"
  });

  const legend = `<div class="legend">${ENGINES.map((e) => `<span><span class="keyswatch" style="background:${COL[e]}"></span><b>${e}</b> ${esc(S.engines[e].short)}</span>`).join("")}</div>`;

  const cell = (f, e, m) => {
    const x = o(f, e, m);
    return cellAcc({ value: x.accuracy_pct, hit: x.correct, scored: x.scored_denominator, wilson: x.wilson_lower_95_pct, colour: COL[e], compact: true });
  };
  const long = `<table class="t small xs">
<colgroup><col style="width:9%">${MARKETS.map(() => `<col style="width:18.2%">`).join("")}</colgroup>
<thead><tr><th>Engine</th>${MARKETS.map((m) => `<th>${m}</th>`).join("")}</tr></thead>
<tbody>${ENGINES.slice(0, 3).map((e) => `<tr><td class="k">${sw(e)}${e}</td>${MARKETS.map((m) => `<td>${cell(FRAME.window, e, m)}</td>`).join("")}</tr>`).join("\n")}</tbody></table>
<p class="sub">521-session window, calls A ${o(FRAME.window, "A", DXY).calls} / B ${o(FRAME.window, "B", DXY).calls} / C ${o(FRAME.window, "C", DXY).calls}. Cell: accuracy, hit / scored, Wilson bound; D does not answer this window.</p>`;

  const c64 = S.directional.cohorts_balanced_64;
  const commonBest = ENGINES.reduce((a, e) => (cohort("DXY", e).common_scored.overall.accuracy_pct > cohort("DXY", a).common_scored.overall.accuracy_pct ? e : a), ENGINES[0]);
  const comm = `<table class="t small xs">
<colgroup><col style="width:15%"><col style="width:11%">${ENGINES.map(() => `<col style="width:18.5%">`).join("")}</colgroup>
<thead><tr><th>Market</th><th class="r">Common scored</th>${ENGINES.map((e) => `<th class="r">${e}</th>`).join("")}</tr></thead>
<tbody>${MARKETS.map((m) => {
    const c = c64[m];
    return `<tr><td class="k">${m}</td><td class="r">${c.common_scored_sessions} of ${c.dates}</td>${ENGINES.map((e) => {
      const x = cohort(m, e).common_scored.overall;
      return `<td class="r"><b>${pct(x.accuracy_pct)}</b><div class="mini">${ratio(x.correct, x.scored_denominator)} · ≥ ${num(x.wilson_lower_95_pct, 2)}${NB}%</div></td>`;
    }).join("")}</tr>`;
  }).join("\n")}</tbody></table>
<p class="sub">Five balanced 32/32 cohorts (${c64.DXY.dates} dates each), restricted to the dates every engine scored on that market. On DXY only ${c64.DXY.common_scored_sessions} of ${c64.DXY.dates} dates are common (${Object.entries(c64.DXY.common_scored_exclusions).filter(([, n]) => n).map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`).join(", ")}). On the common dates the order moves: ${commonBest} leads DXY at ${pct(cohort("DXY", commonBest).common_scored.overall.accuracy_pct)}, ${topOf("DXY")} is ${pct(cohort("DXY", topOf("DXY")).common_scored.overall.accuracy_pct)}.</p>`;

  const content = `<div class="stack">
${legend}
<figure class="chart">${chart}<figcaption>Identical 88 sessions; each bar is one engine's directional accuracy on that market. Denominators differ by engine and both tables below carry them.</figcaption></figure>
<h2 class="sec"><span class="num">01</span>The long window (521 sessions): three engines across five markets</h2>
${long}
<h2 class="sec"><span class="num">02</span>Fair same-day: the balanced cohorts, restricted to dates every engine scored</h2>
${comm}
</div>`;

  return page({
    id: "FEC-R02", n: 2,
    title: "Cross-market: the DXY order does not carry into a stable ranking",
    lead: `The identical 88 sessions scored on all five markets: the leader changes by market — ${esc(MARKETS.map((m) => `${m} ${topOf(m)}`).join(", "))} — and no gap on any market clears the Wilson bound printed beside it.`,
    content,
    note: {
      label: "How to read the spreads",
      text: `Accuracy is measured on the declared benchmark at the frozen flat band, not on a tradeable price, and denominators differ by engine because abstentions differ. ${derive.marketSeparation.some((x) => x.any_clears) ? "On at least one market an engine's Wilson lower bound clears the best point accuracy of the others." : "On none of the five markets does any engine's Wilson lower bound clear the best point accuracy of the other three"}: no market ranking is established here.`
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }],
    root
  });
}

function page03(V) {
  const { S, dir, root } = V;
  const conv = (e) => S.conviction[e];
  const bandRows = [];
  const push = (frame, e) => {
    const bb = dir(frame, e, DXY).by_band || {};
    for (const k of Object.keys(bb)) {
      const v = bb[k];
      bandRows.push(`<tr><td class="k">${sw(e)}${e}</td><td>${esc(k.replace(/_/g, " "))}</td><td>${frame === FRAME.window ? "521" : "88"}</td><td class="r">${v.calls}</td>
<td>${cellAcc({ value: v.accuracy_pct, hit: v.correct, scored: v.scored_denominator, wilson: null, colour: COL[e], compact: true })}</td>
<td class="r">${num(v.wilson_lower_95_pct, 2)}${NB}%</td></tr>`);
    }
  };
  push(FRAME.window, "A"); push(FRAME.window, "B"); push(FRAME.union, "D");
  const cBandStatus = dir(FRAME.window, "C", DXY).band_status || S.directional.window_521.C.band_status;
  const band5 = ENGINES.filter((e) => (conv(e).band_counts || {})["5"]).length;
  const bands = `<table class="t small xs">
<colgroup><col style="width:8%"><col style="width:20%"><col style="width:8%"><col style="width:9%"><col style="width:37%"><col style="width:18%"></colgroup>
<thead><tr><th>Engine</th><th>Band as printed</th><th>Frame</th><th class="r">Calls</th><th>DXY accuracy (hit / scored)</th><th class="r">Wilson ≥ 95&nbsp;%</th></tr></thead>
<tbody>${bandRows.join("\n")}</tbody></table>
<p class="sub">A's labels are the node's verdict_strength: ${esc(S.conviction.A.band_scale.replace(/^.*edge\]\s*/, ""))}. B and D print a band 1–5${band5 ? "" : ", and band 5 is never observed in either frame"}. C emits no band: band_status ${esc(cBandStatus)} on its ${dir(FRAME.window, "C", DXY).overall.calls} DXY calls.</p>`;

  const dist = (e) => {
    const c = conv(e);
    if (!c.available) return `<span class="muted">${esc(c.band_status || "not available")} — no band, no confidence invented</span>`;
    return Object.entries(c.band_counts).map(([k, n]) => `${esc(k)} ${n}`).join(" · ");
  };
  const convTable = `<table class="t small xs">
<colgroup><col style="width:6%"><col style="width:38%"><col style="width:8%"><col style="width:9%"><col style="width:39%"></colgroup>
<thead><tr><th>Engine</th><th>Scale the engine uses</th><th class="r">Calls</th><th class="r">Mean</th><th>Distribution over its calls</th></tr></thead>
<tbody>${ENGINES.map((e) => {
    const c = conv(e);
    return `<tr><td class="k">${sw(e)}${e}</td><td>${esc(c.scale || "none")}</td><td class="r">${c.calls}</td><td class="r">${c.mean != null ? num(c.mean, 2) : "—"}</td><td>${dist(e)}</td></tr>`;
  }).join("\n")}</tbody></table>`;

  const rs = S.raw_score_strength;
  const rsTable = `<table class="t small xs">
<colgroup><col style="width:22%"><col style="width:10%"><col style="width:12%"><col style="width:12%"><col style="width:24%"><col style="width:20%"></colgroup>
<thead><tr><th>|score| / deadband</th><th class="r">Calls</th><th class="r">Share of calls</th><th>DXY hit / scored</th><th>DXY accuracy</th><th class="r">Wilson ≥ 95&nbsp;%</th></tr></thead>
<tbody>${Object.entries(rs.bands).map(([k, b]) => {
    const m = b.by_market[DXY];
    return `<tr><td class="k">${esc(k.replace(/_/g, " "))}</td><td class="r">${b.calls}</td><td class="r">${pct(b.share_of_calls_pct)}</td><td>${ratio(m.correct, m.scored_denominator)}</td>
<td>${cellAcc({ value: m.directional_accuracy_pct, hit: m.correct, scored: m.scored_denominator, wilson: null, colour: COL.C, compact: true })}</td>
<td class="r">${num(m.wilson_lower_95_pct, 2)}${NB}%</td></tr>`;
  }).join("\n")}</tbody></table>
<p class="sub">τ = ${rs.tau}, declared in the model's own thresholds; ${rs.calls_in_window} calls in the window. ${esc((rs.declaration || "").replace(/^.*?confidence:\s*/, ""))}</p>`;

  const content = `<div class="stack">
<h2 class="sec"><span class="num">01</span>DXY accuracy by each engine's own strength label</h2>
${bands}
<h2 class="sec"><span class="num">02</span>What the strength label actually is, engine by engine</h2>
${convTable}
<h2 class="sec"><span class="num">03</span>C: raw-score strength, separately labelled</h2>
${rsTable}
</div>`;

  return page({
    id: "FEC-R03", n: 3,
    title: "Strength labels: three scales, none harmonised, and the top band is not the best",
    lead: "A labels WEAK to VERY_STRONG, B and D print a band 1–5, C emits no band at all (NOT_CALIBRATED). Printed as the engines hold them — never averaged, never read as a probability — the highest band is not the most accurate in any engine that has one, and in execution it is A's worst.",
    content,
    note: {
      label: "Not a probability, not comparable",
      text: "No scale is converted into another. A's 0–100 conviction is the node's winning-side argument, B's band the frozen rulebook's and uncalibrated, D's the analyst's own, C's null (NOT_CALIBRATED), its raw-score bins a magnitude, not a confidence. No band figure is read as a probability."
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }],
    root
  });
}

module.exports = { page01, page02, page03 };



