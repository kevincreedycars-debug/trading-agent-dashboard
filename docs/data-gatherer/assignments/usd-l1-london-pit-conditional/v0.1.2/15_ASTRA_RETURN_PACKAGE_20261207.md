# Return package to Astra - USD 25-factor source access, 2026-12-07

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2 - **Asset:** USD - **Model:** `usd-layer1-challenger-v1`
**Window:** 2024-12-01 to 2026-11-30, first session 2024-12-02, 521 weekday starts, final endpoint 2026-12-01 05:00 Europe/London
**From:** data gatherer lane - **To:** Astra (via the owner; there is no direct connection)
**Evidence:** `acquisition/samples/provider-subscription-audit-20261207.json` and the sources it names
**Status of every item below:** evidence, not approval. No factor is approved, no gate moves, and no collection beyond
the bounded samples was performed.

This package answers one question per issue: what is established, what is missing, what we recommend, and what
happens next. It deliberately does not ask you to "confirm everything".

---

## 1. Publication clocks - the questions that remain

### 1.1 H.15 release clock for `DGS2` (CH-F2, CH-F18, CH-F21)

- **Established:** FRED and ALFRED both answer for this key; `DGS2` maps to H.15 release 18; each stored package
  carries the observation date, a release instant and `clock_verified: false`. The 05:00 Europe/London cutoff is read
  from the shared contract (`sessionInputCutoffAtUtc`), and ALFRED stamps the first vintage of an observation at
  00:00 America/New_York on the next business day.
- **Missing:** an authoritative statement of the *intraday* H.15 publication instant (commonly cited as 16:15 ET) and
  the release's own effective-date policy. Until that is recorded the field stays `clock_verified: false`, even though
  the ALFRED first-public stamp is known.
- **Recommended answer:** treat the ALFRED first-public stamp as the conservative availability bound (it is later than
  the same-day H.15 print) and record the 16:15 ET citation separately as an unverified secondary clock. No stored
  value changes; only the verification label would move.
- **Consequences / next action:** if you confirm the 16:15 ET clock with a citation, future packages can carry
  `clock_verified: true` and be re-exported without recomputing a stored level. Version 6 is already correct under the
  conservative rule.

### 1.2 Vendor calendar `lastUpdated` (CH-F7, CH-F25, CH-F23, CH-F24)

- **Established:** the subscribed RapidAPI calendar returns, for a 2024-12-06 event, a `lastUpdated` epoch in 2026.
  That proves a row was edited long after the event; it is not a publication clock and not a frozen first print.
- **Missing:** a field stating the consensus value *as of* a pre-release instant, and any schedule-vintage record.
- **Recommended answer:** treat `lastUpdated` as a row-version stamp only. If a calendar route is used at all, pair it
  with dated captures taken before each release and have the model declare that a vendor calendar defines the event
  universe.
- **Consequences / next action:** CH-F7/CH-F25 stay amber on the vintage question, not on access.

### 1.3 OANDA daily candle boundary (CH-F6)

- **Established:** a daily `XAU_USD` candle is labelled 22:00 UTC (17:00 New York), so the daily series is a New York
  trading day, not a London 05:00 value. H1 and M5 candles reach the first session, so the cutoff instant is observable
  intraday.
- **Missing:** nothing technical. The open question is the model's - see section 6.
- **Recommended answer:** if a broker quote were ever accepted, use the last *complete* M5 or H1 candle closing at or
  before 05:00 Europe/London, never the daily close.
- **Consequences / next action:** recorded so nobody later "fixes" a London cutoff by taking a New York close.

---

## 2. FRED findings and the permission question

- **Established:** `FRED_API_KEY` retrieves values (`/fred/series/observations`) and vintage identity
  (`/fred/series/vintagedates`). `BAMLH0A0HYM2` observations begin 2023-12-01, covering the window plus warm-up.
- **Established, and this is the part that matters:** a working key is not a storage right and not a redistribution
  right. The FRED terms finding recorded in `12_APPROVAL_RECONCILIATION.md` is unchanged today.
- **Still open:** which of the four lanes is permitted - retrieval/private research, private raw storage, engine use,
  public redistribution. Private research and engine use do not require public redistribution.
- **Recommended answer:** proceed on the private lanes only and keep every published artefact value-free, which is what
  the status export already does (presence, release state and observation date; never the reading).
- **Exact permission still needed:** written confirmation of storage and derived-publication terms for the H.15 and
  ICE BofA series. Workaround needing no approval: keep the engine export private and unpublished, as done below.
- **Consequences / next action:** nothing blocks the private engine handoff; only public artefacts stay value-free.

---

## 3. Existing RapidAPI products, tested

| Product (host) | Verdict today | What it can serve | What it cannot |
|---|---|---|---|
| `economic-calendar-api.p.rapidapi.com` | **`ACCESS_ACTIVE`**, HTTP 200, 1000-request allowance, **910 remaining** | event instants, importance, US HIGH history at both window edges, `consensus`, `actual`, `previous`, a separate `revised`, `hasHistorical`, `periodDateUtc` | no consensus-as-of, no schedule vintage, no stated storage terms; units are not uniform per event |
| `forex-factory-scraper1.p.rapidapi.com` | `NOT_ENTITLED`, HTTP 403 "You are not subscribed to this API." | nothing | everything - and the verdict is scoped to this host only |

- **Correction to the earlier record:** the Forex Factory 403 does **not** mean our RapidAPI access is unavailable. A
  second, subscribed product answers on the same account. Two products, two verdicts.
- **Missing:** a subscription record for either product (plan name, allowance period, overage rule, storage terms). The
  1000-request header states no period; we treated it as the subscription's own allowance and stopped after five
  requests.
- **Recommended answer:** keep the calendar as a *candidate* for the event universe (CH-F23/CH-F24) and as a
  revision-separated candidate for CH-F25; do not treat `consensus` as a pre-release archive without a capture.
- **Consequences / next action:** CH-F23/CH-F24 move to `checking access` - amber, with the vintage blocker named.

---

## 4. Historical-consensus routes and their limitations

| Route | Access | The limitation that decides it |
|---|---|---|
| RapidAPI `economic-calendar-api` | active | `consensus` and `revised` exist, but no as-of stamp; `lastUpdated` proves post-hoc edits |
| Trading Economics point-in-time | no account, no trial created | `Forecast` is not documented as the pre-release value; capped trial; no `forecast_as_of` |
| Bloomberg / LSEG / Dow Jones / Econoday / Haver | no access | licensed only; no public price; no enquiry sent |
| `D-01`, `D-02` reconstructions in storage | present | reconstructions, not archives - they cannot yield a pre-release consensus |
| `D-05` event rows (107) | present, ends 2024-01-31 | sparse and short of the window |

**Recommended answer:** if a historical pre-release consensus archive is required, it must be licensed or captured
forward from now; nothing free and archived has been found. If the model can accept a documented approximation, say so
explicitly and it will be recorded as an approximation rather than as an archive.

---

## 5. The ICE entitlement decision still needed

- **Established:** the ICE U.S. Dollar Index (DXY) cash index is the label and no route in this repository reaches it.
  `D-04` is a broker `DXY.cash` CFD, `D-03` "ice" is 455/725 with `received_at_utc: null`, `D-09` is a scaffold. The
  ICE product page confirms the provider and the proprietary rights; the `NYICDX` record is identified.
- **Missing:** the entitlement decision - a licence or an authorised redistributor - plus the exact cash identifier,
  history depth, 05:00 London stamp, methodology version, correction record and rights by lane.
- **What is needed from the owner (not from a provider yet):** one decision - is a written ICE enquiry authorised? If
  yes, one enquiry naming exactly those fields will be sent. If no, F11/F12/F13 and the label stay unstarted and no
  substitute is used.
- **Consequences / next action:** no purchase, trial or enquiry has been made. Nothing else is blocked by this.

---

## 6. Model-definition questions that actually prevent a source choice

1. **CH-F6 gold instrument** - the register names an LBMA/IBA auction; the reachable instrument is a broker `XAU_USD`
   METAL quote with full history and an observable 05:00 London instant. **Question:** may the model read a broker
   quote, or must the auction be licensed? Until answered, access is verified and identity is not.
2. **CH-F10 equity instrument** - QQQ ETF, Nasdaq-100 index and NQ futures are not interchangeable. The Alpha Vantage
   route is excluded on evidence (100 raw sessions only; full history and adjusted close are premium). **Question:**
   which instrument, and is an official history export available?
3. **CH-F7 / CH-F25 consensus definition** - is a vendor consensus acceptable, and is it the mean, the median or a
   named panel?
4. **CH-F23 event universe** - does a vendor calendar define "known release", or must it be the official schedules of
   BLS/BEA/Census/ISM/Fed/ECB?
5. **CH-F21 term premium** - a named model and its parameter vintage; the ACM output is not on the FRED API.

---

## 7. What the gatherer has actually delivered

- **Collected:** `us_2y_yield` / `DGS2` only - dataset version **6**, 521 of 521 sessions, seal
  `SEALED_IDENTITY_REPRODUCED`, identity `a0ec8618...`, calculation `dgs2-change-5-interval-bp/v2`. One of 25 chains,
  one of 62 requirements.
- **Reused, not recollected:** version 6 was verified today and reused; nothing was re-fetched to refresh a report.
- **Engine handoff:** the private bundle is exported and reproduces the seal (521 records, sha256 `cf64b4c4...`), and the
  status export already names version 6 and the same identity. Stored and sealed: yes. Export delivered: yes, privately.
  Selected engine loaded it: not yet. Model ready to generate calls: no.
- **Not delivered, and not blocked by access:** the other eight declared inputs, the label, and every factor outside
  the DGS2 chain.

---

## 8. Credential hygiene item raised by this audit

The RapidAPI key embedded in the committed workflow export `exports/eco_events_collector.json` was the same value as
the live `RAPIDAPI_KEY` in the local store. The literal has been removed from that tracked file (14 occurrences) and the
comparison was done in memory, with only a digest recorded. **Rotation is the owner's action** - removing the literal
does not remove it from the repository's history, and rotation is the only remediation for that.

---

## 9. What is not in this package

- No request to "confirm everything": each item above names one decision and one owner.
- No new source plan, registry or model definition. The selected backtest, its 62 requirements and 25 chains, and the
  nine declared inputs are unchanged.
- No claim that the task is complete. One component is collected and engine-input ready; 24 chains are not.


