# Collection and import status — ten lanes, 2026-12-10

Written by the data-gatherer lane after the integration merge. Scope: what is stored, what is staged,
what is authorised, and the **exact** operation and decision each remaining write waits on. Nothing in
this file was executed: no import, no storage write, no dataset version and no engine load.

## 1. This environment cannot write, and that is the first blocker

The repository's guarded importer needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Checked, in this
order, without printing any value:

- `process.env` holds **no** `SUPABASE*`, `FRED*`, `ALFRED*`, `RAPID*` or `OANDA*` entry.
- `scripts/local-credentials/credential-common.ps1` refuses to run: *"Credential manifest not found:
  D:\trading-agent-data-gatherer\scripts\config\credential-manifest.json"*. The CLIXML store and its
  manifest are not present in this worktree, and they are not present at
  `D:/trading-agent-dashboard-codex/scripts/...` either.

So the credential-bearing execution environment is elsewhere, and no storage read or write was attempted
here. Nothing was requested in chat and no secret was printed. The operations in §3 are therefore named
rather than run.

## 2. Status, route by route

`stored` is what a read-back has previously confirmed, not what a capture contains. `staged` means the raw
bytes exist locally and have been hashed; it does not mean they may be written.

| Route | Series / factors | Evidence accepted | Permission recorded | Stored | Staged | Next exact operation | Decision needed |
|---|---|---|---|---|---|---|---|
| S1 FRED/ALFRED | `DGS2`; F2, F3, F4, F5, F18, F20, F21, F22 | yes | key works in the authorised environment; **storage and derived-reuse terms not recorded** | `DGS2` packaged for 521 sessions in dataset version 6 | - | none until terms are answered; importing any other FRED series is the same operation under the same missing right | **D5-a** |
| S2 Treasury direct | nominal and real yield keys; F2, F4, F18, F20, F21 | yes | US Treasury data recorded as public government data | 5 keys × 498 stored dates, 0 value differences on 458 shared dates | 3 yield-curve CSVs, 3 real-curve CSVs and one bill CSV per year, 2024-2026 | re-import only to extend coverage; the dry plan previously printed "Nothing to write" | none for what is already stored |
| S2 Board H.10 | broad dollar; F5 | yes | **not recorded** for retention or derived reuse | nothing — the capture was deliberately not stored | the full-history package (546 weekdays, 522 valued, 105 distinct readable dates) | write the broad-dollar package to a new input key, then read it back | **D5-a** and **D2** (label) |
| S3 Treasury bill | 3M leg; F18 | yes | public government data | nothing | `daily_treasury_bill_rates-2024/2025/2026.csv`, three conventions kept apart | import the chosen column (`DGS3MO` par, `DTB3` bank discount, or the coupon equivalent) as a bill key | **D5-b**: which convention |
| S4 Cboe | `VIXCLS`; F1, F14 | yes | **terms permit internal retention** (recorded) | 472 in-window observations under `vix_level`; the stored series stops at 2026-10-12 | dated `VIX_History.csv` capture in the request log (HTTP 200, 475,675 bytes) | import the **35 dated closes** for 2026-10-13..2026-11-27 into `vix_level`, then read back | none — the permission is recorded; this is a credential-environment job |
| S5 Bundesbank | German 2Y; F3, F19 | yes | **not recorded** | legacy `de_2y_yield` key predating D6 | German identity and coverage artefacts committed | none: the clock question is Astra's and the storage terms are unrecorded | D5-a (terms); F3-CLOCK (Astra) |
| S6 OANDA | gold; F6 | yes, as a broker quote | account terms do not grant the benchmark | `xauusd_spot` substitute only | nothing for the benchmark: it needs a licence | none until D7 | **D7** |
| S8 NY Fed | ACM term premium; F21 | yes | **not recorded** | nothing | 521 weekday observations, full 2024-10-28..2026-11-30 | store the 521 observations, then read back | terms (Astra) and the F21 clock question |
| S9 ICE BofA via FRED | credit OAS; F22 | identity only | **no entitlement**; ICE terms are internal-use with written permission required for storage | nothing | nothing: four zero-byte GETs | none until F22-ROUTE returns a working route | **F22-ROUTE** (Astra), **D5-a** |
| S10/S11 calendar | F7, F23, F24, F25 | calendar yes, consensus no | product subscription; storage terms not recorded | nothing | dated capture, 605 rows, 596 before their own cutoff | none: no consensus-as-of field exists in the product | **D3**, **D4** |
| S12 Board documents | F8 | yes | publisher pages readable | nothing; no document bodies fetched | index of 300 catalogue rows, two release instants | fetch the 17 in-window statement bodies inside a new budget | **D9** (scoring rule) |
| S13 CFTC | F16 | no | free; clock unrecorded | nothing | nothing | access check plus the publication clock | **D10** |


## 3. What is genuinely import-ready, and what is not

**Import-ready once a credential-bearing environment runs it — one operation.**

1. **Cboe, 35 closes.** The only route where the right is recorded ("the publisher's terms permit internal
   retention") and only the environment is missing. Operation: read the 35 dated closes for
   2026-10-13..2026-11-27 out of the dated capture, write them to `vix_level` under the same keys as the
   existing 472 observations, then read back the 35 rows and compare date and value against the capture. No
   substitution, no interpolation and no carry-forward: every one of the 35 dates carries a publisher print,
   and the gap is a stale tail rather than a publisher non-print.

**Import-ready once a decision is recorded — two operations, each with its own decision.**

2. **3M bill leg (F18).** Staged and unblocked on data; blocked on **D5-b**, which is a model decision and
   not a rights question. Importing before the convention is chosen would store a number the book has not
   decided the meaning of.
3. **Broad dollar (F5).** Staged; blocked on **D5-a** (retention and derived-reuse terms for a Board series
   are not recorded) and, separately, on **D2** (what the series may be called). Storing it now would fix a
   label the owner has not chosen.

**Not importable at any decision: F22** (no working route), **F6** (no licence), **F7/F25** (no
consensus-as-of product identified), **F8** (bodies not fetched and the rule not frozen), **F16** (access
never checked).

## 4. Dataset versions and the engine

Dataset version 6 stores the `DGS2` component for 521 sessions and is the only version that carries any of
these factors. **The next write must be a new version and must not reuse the number 6**: version 6 has
already described two different package sets, so a version number here is not an identity. Packaging a new
version is a separate guarded operation from importing rows, and it needs the coordinator's agreement on the
version id before anything is written. The engine's input loader selects a version by id and reads it; no run
has loaded any of these factors, so **0 factors are engine-ready** and this file claims none.

## 5. What was not done, stated plainly

No storage read, no storage write, no import, no dataset version, no export, no engine load, no provider
request, no purchase and no trial occurred in producing this file. The 35 Cboe closes are the closest
operation to being runnable, and they are runnable only outside this environment.

