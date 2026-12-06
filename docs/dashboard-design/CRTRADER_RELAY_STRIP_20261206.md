# The cTrader relay strip: fourth lamp in the trader rack (2026-12-06)

## What was served before the change

- `/index.html` over HTTPS: HTTP 200, **37,817 bytes**, 562 lines, sha256 `c43cd2a2fbed1533…`, identical to
  `origin/main`.
- The corner rack `.trader-status-strips` held **three** strips - Live L2L Directional (243x30 at 1440px), Live
  0.5L2L Directional, Live L2L Blind - from 52px to 152px, 5px gaps, one right edge at 1424px. The rack is fixed; a
  probe of the live page found no page error and the three lamps reading Active, Active, Stale.
- The copier had a view of its own (`#live-ctrader-copier`) but no lamp: the only way to learn that the relay had
  stopped was to open a tab and read a panel.

## What was added

- One strip, `#liveTraderStatusCtraderRelay`, fourth in the same rack, same box (243x30 at 1440px, one right edge),
  labelled `cTrader Relay` with one state word beside it. It is an `<a href="#live-ctrader-copier">`, the only strip
  that opens a view, because the copier's numbers live in that view; it carries no button, input or form, so it stays
  a route to a read and never an order path.
- `lib/ctrader_relay_status_widget.js` reads `data/live-ctrader-copier.json` and nothing else. It never borrows a
  trader's heartbeat: a green trader cannot make a silent relay look busy, and a running relay cannot hide behind a
  stale one. Five words, most severe fact first - Unavailable, Error, Paused, Stale, Active. Both ages (the copy and
  the poll the copy carries) are measured against the reader's clock at paint time, then again every 60s and on the
  way back into a background tab, so a published OK nobody republishes stops being green.
- A card of the facts behind the word (what is copied, the last poll, the last publication, the reason) that opens on
  hover **and** on keyboard focus - a native title never opens for a keyboard. `pointer-events: none`, so it cannot
  swallow the click that opens the copier. Tones reuse the rack's existing palette: `live` for Active, `waiting` for
  Paused, `stale`, `error`, `unknown` for Unavailable.

## Design decisions

- **Idle is not a fault.** A fresh poll that found nothing to copy reads Active, and the card says so in words
  ("nothing to copy rather than a stopped one") rather than leaving a reader to guess at a green light.
- **Below 1280px the rack is anchored to the bottom right** and grows upward, where it would have reached the
  workflow's refresh control at four rows. The rows tighten there instead - 22px rows and a 4px gap, so four strips
  keep the 100px footprint the three had - and the card opens upward. Measured at 1024x768: rack 100px tall, no
  overlap with `#runWorkflowButton`. At 390x844 the rack keeps its own 26px rows (116px tall), no sideways scroll.
- **The live region cannot nag.** The state word is written only when it changes, so a reader listening to the page
  is not told "Stale" again every 60 seconds.
- The label is the user's own wording (`cTrader Relay`), not the nav's `Live cTrader Copier`, because the strip
  speaks for the relay - the downstream copier of Live L2L Directional (FTMO 1) - and not for the copier tab.

## Guards added

`tests/ctrader_relay_status_bar.browser.test.js`, 7 tests, all green: Active for a healthy idle relay; the five words
with their tones and reasons; the strip in the rack's own box at 1440; the 22px footprint clear of the refresh
control at 1024; the card opening for mouse and keyboard inside the window; the press landing on
`#live-ctrader-copier` without changing the strip's word; the phone rack at the bottom with the card opening upward.
Neighbouring suites stayed green: `tests/live_trading_status_bar.browser.test.js` (8),
`tests/system_factory.browser.test.js` (15), and the three together under parallel load (30/30).

Full suite, `node scripts/test-local.js browser`: **178 tests, 173 passed, 5 failed** - and none of the five is this
change. The globe pair (canvas box 135px where the test expects 290px, and a 2.15 bitmap ratio) and the M5
chart-zoom test fail identically with `index.html` and `styles.css` restored from `origin/main`, so they were already
failing on the live tip; the research-library file fails on its private store having moved to version 2 (its own
assertion prints the new ids and hashes). The hover check in this file is load-tolerant - three attempts at 9s - after
it timed out once while the suite was running eight browsers at a time.

## Publication

- Commit `9c1c0417` — "dashboard-design: a fourth strip in the trader rack, the cTrader relay's own lamp, page and
  test only" — rebased onto live tip `029c15ed` and pushed to `main`. Four files: `index.html`, `styles.css`,
  `lib/ctrader_relay_status_widget.js`, `tests/ctrader_relay_status_bar.browser.test.js`, plus this note. No data file,
  no other lane, no engine page.
- Commit `c29bf42b` — this note's "Served after the change" record, docs only.
- Focused results at the time of the push: `tests/ctrader_relay_status_bar.browser.test.js` 7/7;
  `tests/live_trading_status_bar.browser.test.js` 8/8; `tests/system_factory.browser.test.js` 15/15; the three
  together under parallel load 30/30; full suite 178 tests, 173 passed, 5 failed, all five pre-existing (see above).

## Served after the change

Read over HTTPS on 2026-12-06 at 17:41Z, with `HEAD` at `9c1c0417` on `origin/main`:

- `/index.html`: HTTP 200, **39,018 bytes**, 581 lines, sha256 `c546d05fbdcb6525…` - 1,201 bytes and 19 lines more
  than the 37,817-byte page read before the change, all of it the strip, its card and the one script tag.
  `/styles.css`: 314,951 bytes, sha256 `54f1cd45d54b8650…`, and it carries both new rules
  (`.trader-status-strips a.live-trader-status` and the 22px rack rows).
- The rack on the live page holds **four** strips: Live L2L Directional, Live 0.5L2L Directional, Live L2L Blind and
  cTrader Relay, each 243x30 CSS px with one right edge at 1424px, rows at y 52, 87, 122, 157 - so the fourth sits in
  the box the three already used rather than below them.
- The relay strip read **Active** (`class="live-trader-status live"`), its card carried four lines beginning
  "Copies Live L2L Directional (FTMO 1) to cTrader demo", and its target was `#live-ctrader-copier`. No page error.
  The one console 404 was `https://kevincreedycars-debug.github.io/api/l2l-levels`, which the level store asks for on
  the live host and which this change does not touch.
- The drift guard is the first two tests in `tests/ctrader_relay_status_bar.browser.test.js`. The first says the
  rack's fourth strip must be an `<a>` at `#live-ctrader-copier`, labelled `cTrader Relay`, reading as its name and
  one word, wearing the rack's live tone, with nothing inside it that could act on an order. The second says it must
  sit as the fourth row of the rack - one width, one right edge, the 5px gap under the third, still at the top right.
  Remove the strip, rename it, unlink it, move it out of the rack or let it grow past its 30px row and the suite fails.

## Held: the requirements-page identity work

`backtesting.html#datasources` identity reconciliation is still blocked on the coordinator's shared registration
contract; nothing in this change touches it, and no hardcoded heading, alias or fallback was introduced.
