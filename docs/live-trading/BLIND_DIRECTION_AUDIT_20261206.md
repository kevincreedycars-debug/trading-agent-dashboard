# The blind lane's direction: what the wording said, and what the lane does

2026-12-06. Asked after the v1.5 PDF was published: does "buys the lower line and sells the upper line" describe how a
candidate is chosen, or a restriction the lane enforces? And the rule to hold it to, in the owner's own words:

- **bullish:** above the line → a close below it → a close back above it → **buy**;
- **bearish:** below the line → a close above it → a close back below it → **sell**.

The answer is that the sentence was neither: it was a **mistake in the document**. The lane asks all four readings and
the side comes from the closes. Nothing in the code gives a line a permanent side.

## 1. What the code does

`blindPlan` (`lib/l2l_strategy.js`) takes the two watched rungs and asks `buildPlan` **both directions on each of
them** — four probes per instrument per run:

```js
rungs.forEach(rung => {
  ["BULLISH", "BEARISH"].forEach(direction => {
    probes.push(buildPlan({ symbol, direction, levels, bars, ..., watch: [rung.price] }));
  });
});
```

`buildPlan` is the same function the two called lanes price their tickets with, and it is direction-agnostic about a
level: a bullish reading needs the level **held above**, **left below** and **reclaimed above**; a bearish one needs it
**held below**, **left above** and **reclaimed below** (`levelWasLeft`, same file). The only restriction the blind lane
adds is `watch: [rung.price]` — *which lines may state a ticket*, not which way a line faces. A completed three-leg
deviation at any third marked line states nothing.

So the sentence "buys the lower line and sells the upper" was **candidate selection described as if it were the whole
rule**. Four candidates are computed every run and whichever confirms first wins, with the nearer line taking the
tie-break when one close clears both in the same direction. The pair is an enforced restriction only on *where* a
ticket may be stated — and the two combinations the old sentence omitted are live ones, as the examples below show.

### Proved, not read off the page

The four readings run against a pair of 1.10 (below) and 1.12 (above), selected at 1.11, on a ladder carrying 1.08,
1.10, 1.12 and 1.14 (`blindPlan`, 2026-12-06):

| closes (held → left → reclaimed) | reading | ticket |
| --- | --- | --- |
| 1.125 → 1.115 → 1.122 | bullish at **1.12**, the *upper* line | **buy limit 1.12**, target 1.14, stop 1.116 |
| 1.095 → 1.105 → 1.098 | bearish at **1.10**, the *lower* line | **sell limit 1.10**, target 1.08, stop 1.104 |
| 1.104 → 1.098 → 1.102 | bullish at **1.10**, the lower line | buy limit 1.10, target 1.12, stop 1.096 |
| 1.114 → 1.126 → 1.117 | bearish at **1.12**, the upper line | sell limit 1.12, target 1.10, stop 1.124 |

The last two are the pair the ruleset's step-by-step page described; the first two are the ones it said could not
happen. All four are `stage: confirmed`, `blind: true`, with the other three probes stated as `waiting` on the same
row. `tests/live_trading_blind_lane.test.js`, "either watched line can be bought or sold: the upper line bought, the
lower line sold", now holds the first two to that arithmetic.

### And a live ticket already showed it

On 2026-11-19 lane 3 placed **EURUSD short at 1.09782**, recorded in `BLIND_STOP_OUT_DEPLOY_20261119.md` as "the pair's
current lower line". A sell at the lower line is exactly what the old sentence ruled out, and the lane did it with the
deployed build, without anyone noticing the contradiction.

## 2. Where the wrong sentence was

| where | what it said |
| --- | --- |
| PDF page 14 (FTMO 3, step by step), step 2 | "**The lower line is a buy, the upper line is a sell.** Nothing else decides direction" |
| PDF page 14, lead | "…then buys the lower one or sells the upper one" |
| PDF page 3 (model table) | "it buys the lower line and sells the upper one" |
| PDF page 32 (checklist) | "buy the lower, sell the upper" |
| PDF chart labels (pages 14, 24) | "Lower line 100.00: buy here", "Upper line 101.00: sell here" |
| `LIVE_L2L_BLIND_RULESET.md` §1 and §4 | "a bullish reclaim can only be stated at the lower watched rung … a buy limit at the lower line, a sell limit at the upper line" |
| `TRADE_MODEL_SOP.md` §1 and §2.2 | "none: long at the lower line, short at the upper line" |

The same ruleset contradicted itself in the two places that record what was built and approved — §10 ("`blindPlan`
asks it for both sides of each watched line") and §11.3 ("either watched line may arm either side") — and the module's
own comment says it too. The sentence was never true of the build; it was a drafting error carried from the first
proposal into every summary written from it.

`TRADE_MODEL_SOP.md` §2.3 had a smaller version of the same fault: it said a bullish reading needs the level "held
from below" and a bearish one "held from above", which names the far side, not the held one. Both now say held
**above** (bullish) and held **below** (bearish), matching the code's `heldSide`/`farSide`.
## 3. The rule, stated plainly

One pair of lines per instrument; the pair fixes **where** a ticket may be placed and nothing else.

- Price holds **above** a line, closes **below** it, closes back **above** it → **buy limit at that line**. The target
  is the next marked line above; the stop is one fifth of that distance below the entry.
- Price holds **below** a line, closes **above** it, closes back **below** it → **sell limit at that line**. The target
  is the next marked line below; the stop is one fifth of that distance above the entry.

Either line of the pair can do either, on the same day or on another, because the direction belongs to the pattern and
not to the price. What the pair removes is the rest of the ladder: a pattern completed at a third line states nothing.

Worked, in the owner's three legs (the same four closes as §1, priced):

- **Bullish, at the upper line (1.12).** Pair selected at 1.11 → 1.10 below, 1.12 above. Closes 1.125 (held above),
  1.115 (left below), 1.122 (back above). Ticket: **buy limit 1.12**, target 1.14, stop 1.116, risk 0.004.
- **Bearish, at the lower line (1.10).** Same pair. Closes 1.095 (held below), 1.105 (left above), 1.098 (back below).
  Ticket: **sell limit 1.10**, target 1.08, stop 1.104, risk 0.004.

## 4. What changed, and what did not

- **Trading code: nothing.** `lib/l2l_strategy.js` and `scripts/run-live-trading-trader.js` are untouched; no lane was
  deployed, restarted or re-armed, and no order, position or stop was touched.
- **Tests:** one test added for the two combinations the documents omitted, and one fixture restored to
  `sessionExpiry: true` — that suite's long-standing failure was a caller that stated the instant but not the switch
  the expiry hangs on, not a rule question. `tests/live_trading_blind_lane.test.js` is 17/17.
- **Documents:** `LIVE_L2L_BLIND_RULESET.md` §1, §4 and §9; `TRADE_MODEL_SOP.md` §1, §2.2 and §2.3; the SOP page's
  pages 3, 4, 14, 24 and 32 and two charts' labels, with the sign-off table's stale 1.4 corrected to the version the
  cover and footers carry. That ruleset still says "Prague" in its older session sentences (§1, §4's re-selection
  paragraph, §7, §8 and §9's worked example); §4 carries the *superseded on 2026-12-06* note pointing at the London
  05:00 window, and the sweep of those sentences is a separate edit, not done here.
- **The illustrated copy is 1.6** (`docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.6_20261206.pdf`),
  34 pages, 33 charts, `problems: []`. Version 1.5 stays committed as the record of what was published before this
  correction, including its wrong page 14.

## 5. What this does not claim

The four readings are arithmetic and tests, not a live result: no target has been touched inside a 05:00 session yet,
and no broker acceptance of a stop amendment has been observed. FTMO 2's trailing distance is still owed one line from
the owner — `0.00063` in force, `0.00075` set aside — and nothing here touches it.
