# Decision Log

Each new decision should include the date, decision, reasoning, and alternatives considered.

## 2026-12-03 (evening) — A Sealed Dataset Version Names One Manifest, and a Version Number Is Only an Identity Through That Seal

**Decision.** A dataset version is sealed to one manifest: the exact session dates, package ids and content digests of the stored packages, plus the ingestion run that wrote them (`manifest_sha256`, `identity_sha256`, recorded in `datasets/front.v3.seal.json`). The seal is written once and never changed; a rebuild that only moves the retrieval receipt is refused as a replacement and recorded as an attempt; a change in what the source says needs a new dataset version and a new seal. The published status names the sealed identity and publishes no raw source value.

**Reasoning.** Two sets of package ids were published under version 3. Stored evidence separates the explanations that a version number hides: the table's version-3 rows were created once (six inserts by execution 7536), the run's execution evidence shows a second execution (7537) that built six documents and inserted none, and the attempt's ids were never stored; the stored observation receipts show identical value bytes across all three runs, so the source did not change; and versions 1 and 3 carry the same content identity while version 2 differs. So the published ambiguity was a status export naming an unstored rebuild, produced by a real defect - `retrieval.retrieved_at_utc` is inside the hashed document, so unchanged data re-retrieved gets new ids. Sealing is the smallest rule that makes the number mean something: it fixes what the version holds, and it makes the two remaining cases (same content, new receipt; different content) refusals instead of silent replacements.

**Alternatives considered.** (a) Renumber the version-3 rows to remove the discrepancy - rejected: it destroys evidence and makes the record say the past was tidy. (b) Write version 4 immediately and let the status follow - rejected: nothing needs version 4 until collection is approved, and writing one would have repeated the same defect without a seal. (c) Trust the published status and treat storage as the outlier - rejected: storage is what the engine reads, and the status was the artefact that was wrong. (d) Keep a producer-side identity digest of its own - rejected after checking: the producer and the consumer must publish the same numbers, so both compute `manifest_sha256` and `identity_sha256` over the same canonical entries, and `--compare-seal` verifies it.

**Consequences.** `scripts/seal_dataset_version.js --write|--check` seals and verifies; `scripts/record_dataset_retrieval_attempts.js` keeps every attempt beside the seal, including the six ids that were never stored; `scripts/export_engine_input_dataset.js` refuses an unsealed version and embeds the identity it verified; `automation/n8n/data-gatherer-dgs2-status-export.v1.json` is the corrected status, with the value redaction recorded in the document. Version 3 remains what it was, versions 1 and 2 stay readable beside it, and the next changed package set is version 4. D1 is unchanged and still the owner's decision.


## 2026-12-03 (later) — A Dataset Version Is Not an Identity, and an Authenticated On-Demand Deployment Is Not Disabled

**Decision.** The engine reads the gatherer's six stored packages through the engine's own input loader (`input_preparation.prepareInputs` with a `datasets` selection), not through an adapter. A gatherer dataset is addressed as `<input>.v<version>.json` inside `data/usd-layer1-backtester/gatherer/`, and the version is read from the stored rows, never assigned by the exporter. The deployment is recorded as `ACTIVE_ON_DEMAND`, not `DISABLED_MANUAL`.

**Reasoning.** The owner asked for the connection to be proved on the real loader and for the deployment status to be accurate. Both questions had been answered with a description: the adapter described what a consumer would read, and the manifest asserted a disabled state the deployment no longer had. Running both produced evidence a description could not: the loader selected version 3 and read six packages with their digests, and the n8n API answered `active: true` with zero schedule nodes. It also produced a finding that changes the next write: the six packages under version 3 today are not the six the published status names, and the difference is a `retrieval.retrieved_at_utc` inside the content hash, so **version 3 has held two different package sets**. A version number that can hold two contents cannot be an identity, and any consumer that recorded "version 3" recorded an ambiguous fact.

**Alternatives considered.** (a) Treat the published status as authoritative and refuse to load when it disagrees — rejected: it hides the identities the run exists to record, and storage is what the engine reads. (b) Let the loader select a dataset by directory alone, as today's `h1-v1` does — rejected: it cannot express two versions or refuse a mislabelled file. (c) Deactivate the workflow because the test finished — rejected at the owner's instruction, and the verification showed the deployment is authenticated and on demand. (d) Rename the live workflow so its name matches its state — deferred: that is a write to a live workflow and no live workflow change is authorised; the conflict is published instead.

**Consequences.** The next DGS2 write is version 4; the published gatherer status must be re-exported from storage so one version names one set of packages; the loader records `status_agreement` and reports a disagreement as closed rather than refusing; coverage is stated as "DGS2: six sessions packaged out of 521 requested" with complete-model coverage "0 of 521 sessions ready"; and `09_COLLECTION_EXPANSION_DECISIONS.md` keeps the DGS2 approval separable from every other source decision.

## 2026-12-03 — Gatherer Evidence Records Decisions Rather Than Source Values, and a Stored Package Is Not a Consumer

Decision: Committed and published gatherer evidence records a session's decision-bearing fields — session date, cutoff, source status, observation date, release instant, staleness, the four independent status fields, package version, package id and `content_sha256` — plus `value_present`, and never the numeric source value, for as long as the public raw redistribution lane for that source is unconfirmed. The twelve DGS2 values that had already reached `automation/n8n/data-gatherer-dgs2-first-slice.executions.json` were replaced and the removal is recorded in that file's own `redactions` block with its count, reason and forward fix, rather than applied silently. The delivery keeps three claims separate and states each on its own evidence: n8n ingestion (proven by eight recorded attempts), storage and read-back (proven by the read-back and execution verifiers for six sessions of one component), and consumption by the selected engine (not proven; the engine reads none of the stored dataset versions).

Reason: The evidence file is committed and published, so a numeric series in it is a redistribution, and the source's public raw rights are unresolved while this repository's own read-back path refuses to print a value for the same reason — the two paths contradicting each other is how the value reached the file. A `value_present` flag keeps every check that needs to know whether a value existed (coverage, completeness, verification) working without publishing the number, and recording the redaction keeps the file's history readable instead of making the earlier state look like it never happened. Separating ingestion, read-back and consumption matters because each is proven by a different artefact: an execution id proves ingestion, a re-read of the stored document proves storage, and only a run whose provenance names the dataset proves consumption. A stored package that the model never reads is a dataset, not an input.

Alternatives considered: leaving the values in place because the file is small and the series is public (rejected: the committed file is published, the redistribution lane is unsettled, and the plan promised no value leaves the database by this path); deleting the evidence file and re-recording it (rejected: it would falsify the attempt history, including the six refusals that are the useful part); silently dropping the field in the trigger without touching the committed file (rejected: it would leave twelve published numbers behind while the code pretended otherwise); and describing the delivery as the engine consuming the data because `toEngineSnapshot` accepts a projection (rejected: acceptance by a builder is not consumption by a run).


## 2026-12-01 — Two-Year Scope Is Configuration, and the DGS2 First Slice Is Component-Only

Decision: The owner fixed a two-year scope for `usd-l1-london-pit-conditional`, superseding the earlier three-year request. v0.1.2 records `FIXED_RANGE` **2024-12-01 to 2026-11-30**, first eligible session **2024-12-02**, last completed session **2026-11-30**, 730 calendar days and **521 weekday session starts**. The requested window is separate from achieved coverage and is never shortened to match source availability. The first build is one independent DGS2 component from FRED/ALFRED, with a versioned session package and a fixture-only test path; it is not the 25-factor dataset, not a deployment, not DXY access, not consensus access and not model readiness. Direct ICE BofA history is not recommended for coverage because FRED observations from 2023-12-01 cover the window plus warm-up. The German 2Y spread proposal pairs US DGS2 with the Bundesbank `ZAR` 2.0-year derived yield, not the `ZST` zero-coupon spot. Gold futures are a separately specified alternative, not a replacement for the IBA auction benchmark. The 2013 BLS case is a method proof only.

Reason: A fixed two-year window must be recorded before collection so that a later source shortfall cannot silently move it. The DGS2 component is accessible, has vintage evidence, covers the period and warm-up, and is independent of the unresolved DXY and consensus sources, so it can exercise the real as-of, missing-data, versioning and consumer rules without waiting for them. Keeping the target, the source access, the component, the dataset and model readiness as separate claims prevents a green component test from being presented as a complete or deployed dataset. Pairing ZST spot with DGS2 would mix zero-coupon and constant-maturity conventions; treating CME futures or a terminal display as the gold auction or ICE cash index would substitute an instrument rather than verify a source.

Alternatives considered: keeping the three-year period or making it availability-driven (rejected because the owner fixed the scope and source availability must not move it); waiting for DXY and consensus access before any build (rejected because the DGS2 component is independent and can be tested with fixtures); using the `ZST` spot against DGS2 (rejected because the conventions differ); treating CME gold futures as the spot/auction source (rejected because it is a separate instrument); using the 2013 calendar example as coverage evidence for 2024-2026 (rejected because it is only a method proof); recommending direct ICE BofA history on coverage grounds (rejected because FRED covers this two-year window plus warm-up).

## 2026-12-01 — Source Evidence Separates Access Routes, Historical Availability and Four Rights Lanes

Decision: A source-access record may identify a publisher route without approving it. Trading Economics is recorded as a candidate point-in-time calendar route only after its public documentation is read; a documented `Forecast` field is not treated as a pre-release consensus until the vendor confirms the original publication value and supplies a sample with an as-of timestamp. ICE DXY acquisition is recorded as direct, platform, historical-delivery and unnamed-redistributor routes, with a draft product enquiry that has not been sent. Calendar evidence separates proof that an event occurred (official release archive) from proof of the schedule known before the cutoff (a dated capture of the official schedule). Rights are split into retrieval/private research, Supabase storage, public raw redistribution and public derived results/status; public raw redistribution is not a blanket prerequisite for private collection.

Reason: A publisher’s public page can establish identity, a clock or a route without granting a licence. A point-in-time marketing sentence is not a data dictionary, and a current historical calendar page can be re-rendered after the event. Conflating retrieval, storage, raw redistribution and derived publication either blocks private research unnecessarily or assumes a redistribution right that does not exist. Separating the lanes lets a source be useful for private research while its public-output rights remain open.

Alternatives considered: treating the Trading Economics point-in-time sentence as sufficient evidence (rejected because no as-of field or sample exists); treating a current BLS/BEA/Fed calendar page as proof of the historical schedule (rejected because it is post-hoc); making public raw redistribution a prerequisite for any collection (rejected because it would block private research without a legal basis); and relying on a terminal display such as Bloomberg or LSEG as an ICE cash export (rejected because display is not a bulk redistribution right).


## 2026-12-01 — Session Status Is Four Independent Fields, and Source Evidence Is Separate from Review Acceptance

Decision: A session records `input_completeness`, `input_verification`, `decision_status` and `label_availability` independently. All 36 value combinations are valid. Incomplete inputs may coexist with a directional call and a scorable label; complete inputs may coexist with no call and an unscorable label. Review outcome `ACCEPT_WITH_CORRECTIONS` is recorded with `source_approval: false` and a confirmation scope that excludes source access, open questions and proposed operational rules. Source-access evidence is a separate read-only record (`06_SOURCE_ACCESS_EVIDENCE.md`).

Reason: A single status enum conflates a data-quality state, a model output and a target state, so a retrieval failure can look like a no-call, or an unscorable label can look like a model abstention. Separating review acceptance from source approval keeps the review from silently approving an unmentioned source, question or proposed rule. Bounded source reads establish publisher identity, clocks and access without purchasing data or starting collection.

Alternatives considered: one combined session status (rejected because it loses valid combinations); treating review acceptance as source approval (rejected because it would authorise collection before any licence, sample or clock is confirmed); waiting for model coefficients before writing adapters (rejected because source adapters are independent of coefficients and can be tested with fixtures).


## 2026-12-01 — Data Gatherer Review Corrections Are Versioned, Attributed and Source-Gated

Decision: When a data-gatherer review returns `ACCEPT_WITH_CORRECTIONS`, issue a new package version that preserves the prior version, records one disposition and one attribution for every requirement, question and ambiguity, and keeps the source plan proposed until access and sample evidence exist. The corrected v0.1.1 package uses `RETROSPECTIVE_RECONSTRUCTION` as the historical cohort, `REQUESTED_RANGE_PENDING_CONFIRMATION` for the period, retains every requested session, separates verified/unverified/combined and no-call/unscorable reasons, and forbids pooling authentic replay or prospective shadow into the retrospective combined results.

Reason: "Accepted with corrections" confirms the requirements extraction, not the sources. A resolution log with explicit attribution makes every correction auditable, prevents an unmentioned item from being treated as approved, and stops a source candidate or an availability-driven window from becoming a silent decision. Session retention and reason separation prevent a failed retrieval or an unscorable label from deleting evidence or being misreported as a model outcome. Source adapters can be prepared without waiting for model coefficients, which keeps data work moving without inventing a source or a value.

Alternatives considered: editing v0.1.0 in place, or treating the review acceptance as full source approval. Both were rejected because they would destroy the audit trail and authorise collection before any publisher, licence, timestamp convention or sample was confirmed. Recording the corrections only in prose was also rejected because the register and checker can enforce complete coverage.


## 2026-06-19 — GitHub as Source of Truth

Decision: GitHub is the canonical source of truth for project memory, architecture, logic documents, workflow exports, and development state.

Reason: The platform is too large to rely on chat history. Future ChatGPT/Codex sessions need durable state.

## 2026-06-19 — n8n as Execution Engine

Decision: n8n remains the execution engine for collectors, agents, orchestration, and dashboard writing.

Reason: Existing workflows are already operational and should not be replaced unless required.

## 2026-06-19 — n8n API First, MCP Second

Decision: Use the n8n API first for direct workflow inspection/editing/execution. Add MCP later if it improves AI workflow navigation.

Reason: The API is the cleaner production interface. MCP may be valuable for AI-native browsing but should not be the first dependency.

## 2026-06-19 — Preserve Layer 1 Isolation

Decision: Layer 1 agents must remain independent raw directional agents.

Reason: Layer 1 must provide uncontaminated raw calls before Layer 2 economic-event adjustment or cross-asset synthesis.

## 2026-06-20 — Dashboard Trigger Uses Webhook And Status File

Decision: The public dashboard triggers the Master Orchestrator through an n8n webhook and reads run state from `data/workflow-status.json`.

Reason: The static dashboard must never expose the n8n API key. A webhook plus GitHub-published status file keeps credentials out of browser code while still allowing the dashboard to show success and failure reports.

## 2026-06-20 - Codex Startup Uses Permanent Working Memory

Decision: Codex must read `CODEX_STARTUP.md` first, then the project memory and architecture documents, before editing files.

Reason: Project context must survive between sessions without relying on chat history. A fixed startup sequence makes the repository memory authoritative and reduces accidental work from stale context.

Alternatives considered: relying on chat history, keeping memory only in `CODEX.md`, or duplicating memory files at the repository root. These were rejected because they are easier to miss, less explicit as a session procedure, or create duplicate sources of truth.

## 2026-06-20 - Canonical Memory Documents Live Under `docs/`

Decision: Keep project memory documents under `docs/`, with only `CODEX_STARTUP.md` at the repository root as the first-read entry point.

Reason: Existing memory files already live in `docs/`, and preserving that structure avoids duplicate root-level files with the same purpose.

Alternatives considered: moving all memory files to the repository root or creating root-level duplicates. Both were rejected because they would churn existing documentation and risk conflicting sources of truth.

## 2026-06-20 - Continuous Project Memory Maintenance

Decision: Meaningful completed work must update the relevant project memory documents immediately and be committed as a logical milestone before continuing.

Reason: Long Codex sessions can end unexpectedly. Updating memory and committing at each milestone keeps GitHub recoverable as the project source of truth without relying on chat history.

Alternatives considered: updating documentation only at session end or making very large combined commits. These were rejected because they increase the amount of project state that can be lost or become hard to review.

## 2026-06-20 - Active Milestone Checkpoint

Decision: Add `docs/ACTIVE_MILESTONE.md` as the live checkpoint for the current feature, read it during startup immediately after `docs/CURRENT_TASK.md`, and keep it current whenever work pauses or the active task changes.

Reason: `docs/CHANGELOG.md` records completed history, but new Codex sessions need one concise file that states what is being worked on right now and the exact next action.

Alternatives considered: using only `docs/SESSION_NOTES.md` or adding milestone history to `docs/CHANGELOG.md`. These were rejected because session notes can be broader handoff text, and changelog should remain completed-work history rather than a live checkpoint.

## 2026-06-20 - Smart Startup Uses Staged Context Loading

Decision: `CODEX_STARTUP.md` remains the single startup entry point, but startup should always load only the core memory files first and load additional documentation only when it is relevant to the current task.

Reason: Reading every memory document on every session adds unnecessary context load and makes startup less efficient. A staged startup keeps the repository as the source of truth while still allowing Codex to recover task-relevant state safely.

Alternatives considered: always reading the full memory set on every session or relying on ad hoc file selection with no fixed core set. These were rejected because they either waste context or make startup recovery inconsistent.

## 2026-06-22 - Research Measures Production Before Optimization

Decision: The historical research platform exists first to measure the current production Layer 1 agents exactly as they are. `/logic` remains the production source of truth, research remains downstream-only, and no live Layer 1 changes should be made without historical justification and explicit human approval.

Reason: Optimization before measurement creates an untrustworthy feedback loop. The platform needs a defensible baseline before any Layer 1 Version 2 work can be evaluated or approved.

Alternatives considered: optimizing live Layer 1 logic early, replaying a research-only variant instead of production logic, or allowing research outputs to influence production automatically. These were rejected because they contaminate the benchmark and weaken production/research separation.

## 2026-06-29 - Live USD Workflow Is The Production Source Of Truth

Decision: The live USD workflow remains the production source of truth. Replay and checker code must be adjusted to reproduce live USD 24H behavior, and the live workflow should not be changed during the first alignment pass.

Reason: The current production benchmark is the live USD workflow behavior already used by the platform. Aligning replay to live preserves production truth while allowing historical research and determinism checks to measure the same logic safely downstream.

Alternatives considered: making `usd_replay_core.js` the canonical source immediately and changing live USD to match it, or treating replay-vs-replay checker success as sufficient proof of parity. These were rejected because they would either alter production behavior prematurely or overstate what the current checker has actually validated.

## 2026-06-29 - Checker Validates Determinism After Replay Alignment

Decision: The current January 2024 USD checker result should be treated as proof of replay-vs-replay reproducibility only. Live-vs-replay parity must be proven separately with a one-snapshot USD 24H fixture before expanding checker coverage to the full 2024 dataset.

Reason: The checker currently re-runs replay logic against stored replay outputs. That is useful for determinism, but it does not prove replay already matches the live USD production workflow. A one-snapshot live-vs-replay fixture is the smallest reliable gate before widening scope.

Alternatives considered: expanding directly to full-year 2024 before live-vs-replay parity or changing live workflow and replay together in one step. These were rejected because they would blur the source of truth and make validation harder to trust.

## 2026-11-30 - Data Gatherer Is Document-Driven And Configuration-First

Decision: Historical data acquisition is a document-driven workflow. A supplied source document is read in full, its data requirements are extracted with section references, and the extraction is returned to the owner for Astra review before any source plan is finalised or bulk collection starts. The asset, model, backtest period, factor count, release names and source list are configuration for each assignment, not built-in defaults. The reusable instructions live in `docs/data-gatherer/DATA_GATHERER_AGENT.md`, assignments live under `docs/data-gatherer/assignments/`, and `npm run data-gatherer:check` validates the package.

Reason: The current source document deliberately supplies no target source, no source plan, no coefficients, no sample dates and no event archives. Hard-coding any of those into the reusable system would convert unresolved research choices into hidden assumptions, and starting collection before review would spend effort on an unconfirmed reading. Separating configuration from code also lets the same pipeline serve future assets and documents without inheritance of USD-specific values.

Alternatives considered: building a USD-specific collector pipeline from the document's candidate sources; hard-coding a three-year window, a 25-factor list and the eight named releases; or inferring missing values from the existing `run-v1.json` reconstruction. These were rejected because they fabricate an assignment, import a retired sample, or bypass the review gate that the source document itself requires.

