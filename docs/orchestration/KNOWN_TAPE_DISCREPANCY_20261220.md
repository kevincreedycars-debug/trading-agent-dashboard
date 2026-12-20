# Known historic tape discrepancy — USD 25-factor H1 521 run test

**Date:** 2026-12-20. **State:** pre-existing, isolated and documented; **not fixed and not caused by this pass.**

`tests/usd_25f_h1_521_run.test.js` reproduces the committed run record `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`.
On this machine it fails because `backtester/tmp/` currently holds outcome tapes for three markets that the committed
run record lists as absent:

- `backtester/tmp/oanda_xag_usd_h1.csv`
- `backtester/tmp/oanda_wti_usd_h1.csv`
- `backtester/tmp/binance_btcusdt_1h.csv`

Those local tapes make the replay include the additional outcome markets, so the pooled hit/miss/flat/no-call/scored
figures move and `scored_share_of_called_market_mornings` reads 0.6821 against the committed 0.6627. The committed run
record itself already carried `.outcomes.markets_absent` for those markets; no outcome record was changed here.

## What this pass did and did not do

- Did **not** rerun H1, edit `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`, or delete any tape under `backtester/tmp/`.
- Kept the inventory comparison's `outcomes.g13_state` at `open` and treated outcomes as separate from factor inputs.
- Left the failing test untouched and visible rather than marking it skipped or adjusting the committed record to match
  whichever tapes happen to be cached locally.

## Decision still required (G13)

Either record per-market outcome availability in the run artefact so the committed record matches the evidence that
exists, or make the builder ignore uncached tapes while keeping the absent-market list explicit. Neither option is
taken in this read-only pass; the V2 owner holds G13 in `data/usd-layer1-inputs/usd-25f-collection-request-v1.json`.
