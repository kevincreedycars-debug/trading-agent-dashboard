# Which of the 35 outcome sessions can be scored, per market

window 2026-10-13 to 2026-11-30 · research only · `FOR_REVIEW` · rebuilt from the cached H1 tapes and the fetch record

A session is scorable when both of its boundary prices exist. The start price is the **open** of the bar
timestamped at the start boundary. The endpoint price is the **close** of the bar timestamped one hour before the
end boundary, because that is the bar that closes into the boundary. Both instants sit at or before the boundary,
so neither reads a price printed after the cutoff it is used at.

Nothing is substituted for an absent price: no carry, no interpolation, no nearest print. The nearest print is
disclosed for every absent endpoint so the alternative can be ruled on deliberately, and it is not used here.

## Per market

| Market | Declared | Scorable | Not scorable | Reasons | Bars per session (min / median / max) |
| --- | --- | --- | --- | --- | --- |
| `XAU_USD` | 35 | 28 | 7 | SCORABLE 28, ENDPOINT_OUTSIDE_TRADING_WEEK 7 | 15 / 23 / 23 |
| `NAS100_USD` | 35 | 28 | 7 | SCORABLE 28, ENDPOINT_OUTSIDE_TRADING_WEEK 7 | 14 / 23 / 23 |
| `EUR_USD` | 35 | 28 | 7 | SCORABLE 28, ENDPOINT_OUTSIDE_TRADING_WEEK 7 | 16 / 24 / 24 |

All three markets agree: 28 sessions are scorable in every market and
7 in none. The cross-market set is the intersection, because a date on
which any leg is unpriced cannot carry a cross-market row.

## The sessions that cannot be scored, and why

| Session | Weekday | Reason | Bars in session | XAU/USD nearest print before the endpoint | NAS100 nearest print | EUR/USD nearest print |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-16 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 17 | 4165.42 at 2026-10-16T20:00:00.000Z, 8h earlier | 29213.4 at 2026-10-16T20:00:00.000Z, 8h earlier | 1.12387 at 2026-10-16T20:00:00.000Z, 8h earlier |
| 2026-10-23 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 17 | 3995.81 at 2026-10-23T20:00:00.000Z, 8h earlier | 29019.9 at 2026-10-23T20:00:00.000Z, 8h earlier | 1.12032 at 2026-10-23T20:00:00.000Z, 8h earlier |
| 2026-10-30 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 16 | 3875.645 at 2026-10-30T20:00:00.000Z, 9h earlier | 28409.6 at 2026-10-30T20:00:00.000Z, 9h earlier | 1.11584 at 2026-10-30T20:00:00.000Z, 9h earlier |
| 2026-11-06 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 17 | 4070.59 at 2026-11-06T21:00:00.000Z, 8h earlier | 27012.4 at 2026-11-06T21:00:00.000Z, 8h earlier | 1.11406 at 2026-11-06T21:00:00.000Z, 8h earlier |
| 2026-11-13 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 17 | 3884.685 at 2026-11-13T21:00:00.000Z, 8h earlier | 27848.8 at 2026-11-13T21:00:00.000Z, 8h earlier | 1.10216 at 2026-11-13T21:00:00.000Z, 8h earlier |
| 2026-11-20 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 17 | 3538.185 at 2026-11-20T21:00:00.000Z, 8h earlier | 25237.5 at 2026-11-20T21:00:00.000Z, 8h earlier | 1.09679 at 2026-11-20T21:00:00.000Z, 8h earlier |
| 2026-11-27 | Fri | `ENDPOINT_OUTSIDE_TRADING_WEEK` | 15 | 3652.325 at 2026-11-27T19:00:00.000Z, 10h earlier | 26721.4 at 2026-11-27T18:00:00.000Z, 11h earlier | 1.0935 at 2026-11-27T21:00:00.000Z, 8h earlier |

Every one of the 7 is a Friday: the market trades to about 21:00Z on Friday and reopens on Sunday, so
a Saturday 05:00 boundary has no print at all. This is a property of the declared session, not a defect in the
tape, and it will repeat for every Friday in any window with a London 05:00 to 05:00 definition.

## Reconcile with the fetch record

The fetch record reports 35 start candles, 27 end candles and
27 sessions with both. This audit finds **28**
scorable, a difference of 1.

The record counts a session as having an endpoint when a bar OPENS at the end boundary; this audit counts it when a bar CLOSES into that boundary. The rules agree on every session except the last, whose end boundary is 2026-12-01T05:00Z: the bar opening there is the first bar of the next session and lies outside the requested window, while the bar closing into it (2026-12-01T04:00Z) is inside the tape.

| Session | Record: end candle | Audit: scorable | Reason |
| --- | --- | --- | --- |
| 2026-11-30 | false | true | `SCORABLE` |

## What this changes, and what it does not

Usable sessions: 28. Unusable: 7.
- the six-signal and four-family floor stays provisional at this sample size: 28 sessions cannot separate a real edge from noise, and nothing here changes that
- confidence stays "Not calibrated": a count of scorable sessions is a data-sufficiency statement, not a calibration

## What this does not establish

- that the 28 scorable sessions arrived at their boundary prices correctly: the tapes are the OANDA H1 cache, and this audit reads their timestamps and completeness flags rather than re-fetching
- that the seven absent endpoints could not be reconstructed another way: the nearest print is disclosed for each, hours before the boundary, and is deliberately not used without a decision that changes the session definition
- that any market was tradable at these boundaries: a scorable session says a price printed, not that it could have been dealt on

Rebuild and check: `node scripts/build_usd_l1_outcome_scorability.js [--check]`. The record it reads is
`data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json`; the tapes are the OANDA H1 caches under `backtester/tmp/`. This file audits which sessions
have prices. It does not score any of them and publishes no accuracy figure.
