# USD LLM Analysis Challenger V1 - build and registration, 2026-12-27

Status: DIAGNOSTIC_ONLY, research only, registered in n8n and inactive. No paid request has been made.
Branch: `research/usd-llm-challenger-v1-20261227`, worktree `D:/trading-agent-dashboard-codex/.local/worktrees/usd-llm-challenger-v1`.

## What this is

A standalone, manually triggered n8n workflow that asks one OpenAI model (`gpt-5-mini`) for a
05:00 Europe/London USD call on each of twenty sealed weekday mornings and then, inside the same
execution, compares those twenty calls with what the frozen USD Layer 1 intended 25-factor engine
answered on the same mornings. The comparison is a diagnostic: nothing here changes the engine, its
seal, any workflow, or any dashboard, and no verdict is published.

## The twenty mornings

- Source: series `usd-l1-london-pit-conditional` version 12, seal `h1-v12`, sealed 2026-12-27,
  set sha256 `e457c60e2a79e60af92cdc4e4503573bacfd2367e19f74d45f435ed69fdfa0af`.
- Window: `data/usd-layer1-inputs/window-v1.json`, 2024-12-01 to 2026-11-30, 521 sessions.
- Frame: 84 mornings on which the engine issued a direction, was not blocked, and the DXY outcome
  scored as a hit or a miss - 47 engine misses and 37 engine hits.
- Sample: 10 engine misses and 10 engine hits. Within each cohort the ten lowest
  `sha256(seed|cohort|date)` digests are kept; the twenty are then ordered by
  `sha256(seed|blinding|date)`, numbered S01 to S20 and carry no date, no cohort and no outcome.
- Seed: `USD-LLM-ANALYSIS-CHALLENGER-V1|h1-v12|2026-12-27`.
- Selection record: `data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json` (41,669 bytes).
- Blinded pack: `data/usd-layer1-inputs/usd-llm-challenger-v1-snapshots.json` (61,755 bytes),
  pack sha256 `1d586161e9eefaa8c219c68c60035e113530af48b533f9aca250ff34395a34db`.
- Answer key sha256 `dde496023aa7431b5eb007163ddf3c16c40f5fedeb88fb3cbbbf750f9e4b5a5a` - it is derived
  in memory at the comparison node and never enters the workflow file, the prompt or any n8n field.

The pack's `experiment` block names the two cohorts (it is the design record); no session object
carries a cohort key, a date, an engine answer or an outcome, and the prompt builder takes only
explicitly named keys from each session, so none of that reaches the model.

## The workflow

File: `automation/n8n/usd-llm-analysis-challenger-v1.workflow.json`, 121,749 bytes, ASCII only,
top keys `name, active, settings, nodes, connections, pinData`, settings `timezone Europe/London`,
`executionTimeout 300`, `pinData {}`, no schedule trigger, no webhook, no Execute Command node.

Chain, eight nodes:

1. `When clicking Execute workflow` - manual trigger, the only way in.
2. `Load blinded sample` - Code node; carries the blinded pack inline and emits it as one item.
3. `Prepare blinded prompt` - Code node; builds the system message and the user message from named
   session keys only and runs the blinding guard over both.
4. `Message a model` - `@n8n/n8n-nodes-langchain.openAi` v2.3, model `gpt-5-mini`, credential
   `openAiApi` "OpenAI account 2" (id `VY1FMMlFQNwU3Ctt`, value stored in n8n, never here),
   `retryOnFail` with 5,000 ms between tries, one request per execution.
5. `Validate assessment` - Code node; parses the reply, repairs a fenced or slightly off-spec answer
   in place and records every repair (direction read as NO_CALL, band clamped to 1..4 and dropped on
   NO_CALL, trade read from the stated rule, key factors filtered to supplied field names and trimmed
   to three), plus the request's usage and finish_reason.
6. `Compare against the engine` - Code node; re-derives the engine answer for each morning under the
   same polarity and flat band, throws unless that equals the sealed result, then prints the report.
7. `Research only` and 8. `What the model sees` - sticky notes.

Prompt boundary as built: 20 sessions, 24 supplied fields, 428 supplied cells and 52 absent cells;
system 2,341 characters, sha256 `ba7a568e37d0fb53454326cf9ddd212bdefc9cec60beac219aedb3e0bebc71fd`;
user 45,695 characters, sha256 `ec4d60156d5f9490d0f3c20676193bda9ced5c08ef96f78e7f4f88d6ca2c041a`.
The system message carries no calendar date, no cohort, no engine answer and no outcome; the
rulebook freeze dates are stripped from the adjudicator rules before the user message is built.

The comparison prints `DIAGNOSTIC_ONLY` in its heading, scores engine and model under one polarity
and flat band per benchmark, shows DXY and the other benchmarks side by side, splits by cohort, and
lists one line per session. It is a diagnostic comparison on twenty chosen mornings, one model, one
prompt, run once: not a live call, not a rule change, not a validated edge.

## Registration

- Workflow id `eq30UyF6VaISpVur`, name "USD LLM Analysis Challenger V1 (disabled, manual, research
  only)", `active: false`, eight nodes, connections intact, `pinData {}`.
- Posted through `scripts/n8n_api_call.ps1 -Action CreateWorkflow` from this worktree. The public
  API rejects the `active` key as read-only on create, so the posted body was the committed file
  minus that one key; n8n created the workflow inactive and keeps it that way. The committed file
  still records `active: false`, matching the other workflow files in `automation/n8n`.
- The id is recorded in the manifest (`automation/n8n/usd-llm-analysis-challenger-v1.manifest.json`,
  `deployment_status: REGISTERED_INACTIVE`) through `USD_LLM_CHALLENGER_WORKFLOW_ID` at rebuild.
- `GetWorkflow -Full` afterwards confirmed model `gpt-5-mini`, credential "OpenAI account 2",
  `retryOnFail` and `waitBetweenTries` 5000, and no pinned data.

## Build and check

- `node scripts/select_usd_llm_challenger_v1_sample.js` (and `--check`) draws the sample and writes
  the selection record and the blinded pack.
- `node scripts/build_usd_llm_challenger_v1_workflow.js` (and `--check`) assembles the workflow file
  from the library, the Code-node templates and the pack, and writes the manifest.
- `node --test tests/usd_llm_challenger_v1.test.js` - seven tests: the sample is twenty mornings,
  ten per cohort, drawn deterministically from the seed; no morning carries a date, a cohort, an
  engine answer or an outcome; the prompt is blind to all four and free of calendar dates; the
  validator repairs and records; the comparator re-derives the engine answer and throws on drift.
- Both scripts confirm with `--check` that the committed files are the build, not a hand edit, and
  the model node carries only the credential's id and name, never its value.
- Five failures elsewhere in `tests/` (`data_gatherer_n8n_workflow.test.js`,
  `usd_25f_collection_feed.test.js`, `usd_l1_fresh_call.test.js`) were present at this checkout's
  live tip before this lane's files were added: the dgs2 workflow file and the fresh-call proof are
  stale against the current builders and one manifest expects dataset version 11 where the tip
  seals 12. They are not touched here - other lanes own them.

## What is waiting

One paid `gpt-5-mini` request over the twenty mornings, sent by pressing Execute in n8n on the
inactive workflow. Nothing has been sent. The request is roughly 48,000 input characters plus a
short JSON reply. After the run the report names the model, the sample, the engine's answers on
these mornings (trade 2, abstained with a direction held 18) and the diagnostic comparison; that
report goes in these notes, never on the dashboard.

The whole chain can be exercised without spending anything: the unit test walks the four Code nodes
over a synthetic reply and reaches the same report lines.

## Pre-execution payload audit, 2026-12-27, before the one paid request

Read the registered workflow back from n8n (`eq30UyF6VaISpVur`, version id
`9f317bb0-bf4b-4058-b7cf-6d4f203b9865`, updated 2026-12-27T14:59:42.512Z), ran its own
`Load blinded sample` and `Prepare blinded prompt` code locally with the same runner the tests use,
and scanned what `Message a model` would send.

- The three digests of the live run equal the committed manifest: pack
  `1d586161e9eefaa8c219c68c60035e113530af48b533f9aca250ff34395a34db`, system
  `ba7a568e37d0fb53454326cf9ddd212bdefc9cec60beac219aedb3e0bebc71fd`, user
  `ec4d60156d5f9490d0f3c20676193bda9ced5c08ef96f78e7f4f88d6ca2c041a`. The workflow that will run is
  the workflow that was audited and tested.
- Size: system 2,341 characters, user 45,695 characters; 20 sessions, 24 fields, 428 supplied cells,
  52 absent cells.
- Withheld and checked absent from both messages: any calendar date (no `YYYY-MM-DD` pattern at
  all), none of the twenty real dates, no month or day name, no `hit`/`miss` word, no `engine_miss`,
  `engine_hit`, `cohort`, `baseline`, `direction_held`, `engine_answer`, `answer_key` or `h1-v12`.
  `engine` occurs five times only in the withheld list and in the sentence that explains how the
  frozen book reads the rules; `outcome` occurs only in statements saying outcomes are withheld.
- What does go out: the frozen adjudicator rulebook (8,381 characters of rules, no freeze date), the
  field definitions, the band scale, the answer contract, and per morning the 24 observation values
  or null, their ages in business days, the absent field names, whether a release calendar was
  staged, and the FOMC statement label with its shift, bias, score and age. Session labels are S01
  to S20 only. No real date, no engine direction, band, trade or check result, and no outcome or
  benchmark level for any morning.
- Source material: point-in-time market observations only (VIX, Treasury and German yields, EUR/USD,
  USD/JPY and USD/CHF tapes, gold and Nasdaq prints) - the same class of input pack the dashboard's
  existing model node already sends to OpenAI. No credential, no file, no account and no restricted
  fixture is in either message.
- How a run is started: n8n's public API cannot start a workflow (executions are read-only there and
  the instance's internal routes refuse the API key), so the manual trigger is the only entry, as
  designed. The operator pressed Execute once; the execution is then read back with
  `GetExecution -Full` and the diagnostic taken from the `Compare against the engine` output. The
  model node keeps `retryOnFail` for a transport error on the same request; no second request is
  sent by hand.

## The first manual run stopped on the model: diagnosis and fix, 2026-12-27

The operator pressed Execute once at 15:56:52Z. Execution `8306` walked `When clicking Execute
workflow`, `Load blinded sample` and `Prepare blinded prompt` to success and stopped at
`Message a model` at 15:57:08Z, sixteen seconds in.

- Error: `NodeApiError`, "The resource you are requesting could not be found", HTTP 404, description
  "The model `gpt-5-mini` has been deprecated, learn more here:
  https://platform.openai.com/docs/deprecations".
- Cause: the first build left the OpenAI node on its default operation, which in node version 2.3 is
  Chat Completions, with model id `gpt-5-mini`. The credential authenticated - `OpenAI account 2`,
  the same credential the live USD Layer 1 Agent uses for `gpt-4.1-mini` - and OpenAI answered the
  chat-completions request with 404: the model id has been retired. No reply was generated and no
  usage block was returned, so nothing was billed.
- The two prepared prompts were the audited ones (system `ba7a568e...`, user `ec4d6015...`), so the
  prompt path, the pack and the blinding were sound.

The fix touches only the model call and the lines that report it.

- `Message a model` is now the node's Responses operation: `resource: text`, `operation: response`
  (OpenAI Responses API, `POST /v1/responses`), model id `gpt-6.3-astra`, reasoning effort `high`
  with no reasoning summary, `builtInTools: {}` so web search, file search and code interpreter are
  all off, no tool sub-node connected, `simplify: false` so the reply item keeps its `usage` block,
  and `retryOnFail: false` with no wait between tries: a failed call is never repeated without a new
  click. `settings.executionTimeout` was raised from 300 to 900 seconds so a high-effort reply cannot
  be cut off while it is still running.
- The experiment did not move: the rebuild reproduces the same pack `1d586161...`, system prompt
  `ba7a568e...`, user prompt `ec4d6015...` and answer key `dde49602...` digests, twenty mornings, 24
  fields, 428 supplied and 52 absent cells, ten mornings per cohort, the same frozen adjudicator,
  the same validation and the same comparison.
- `Validate assessment` reads the raw Responses reply: message items first, so a reasoning item
  beside the message is never mistaken for the answer; it carries `status`, `incomplete_details`,
  the model that answered, `usage`, and a flattened `tokens` block (input, cached input, output,
  reasoning, total). `Compare against the engine` names the API and reasoning effort on the model
  line and prints a token line for the one request.
- Live definition updated with `UpdateWorkflow` (body without the read-only `active`), version id
  `09d977ea-03c9-4553-80f3-d6406f17af5c`, `active: false`, eight nodes, one manual trigger; read back
  with `GetWorkflow -Full` to confirm every field.
- Tests: the model-node test holds `operation: response`, `gpt-6.3-astra`, reasoning high, no tools,
  `simplify: false`, `retryOnFail: false`, and fails if `gpt-5-mini` reappears in the workflow file;
  the chain test feeds a Responses-shaped reply and checks the token line reaches the report. Seven
  of seven pass.

Model availability on the credential, checked without spending anything.

- The OpenAI key exists only inside n8n and the public API cannot start a workflow, so the id cannot
  be listed from here. A probe workflow was created inactive and manual-only, `ESYzXSp3cOQAzGpP`,
  "PROBE - USD LLM Challenger model check (disabled, manual, DELETE ME)": one free
  `GET https://api.openai.com/v1/models` on the same `OpenAI account 2` credential and a Code node
  that reports whether `gpt-6.3-astra` is on the list. No prompt, no tokens, no charge; one click.
  If the id is absent the paid run is not made. The probe is deleted once its answer is read.

Estimated cost before the run: about twelve thousand input tokens (2,341 + 45,695 characters plus
the request envelope) and a few thousand output tokens, the JSON answer for twenty sessions plus
reasoning tokens at high effort. One request. The exact numbers come from the usage block the run
returns; the per-million price for `gpt-6.3-astra` is not recorded in this repository.

## The one paid run: execution 8307, 2026-12-27

Read back with `GetExecution -Id 8307 -Query includeData=true -Full`. The probe workflow was never
executed and has been deleted; model availability is settled by the run itself.

- Execution `8307`, status `success`, mode manual, started 16:18:37.286Z, stopped 16:19:09.958Z (32.7
  seconds), `workflowVersionId 09d977ea-03c9-4553-80f3-d6406f17af5c`. Every node succeeded: load
  1,517 ms, prepare 25 ms, model 29,502 ms, validate 1,535 ms, compare 22 ms. The model node ran once.
- Model node: response `resp_0dd1cf24fc61c165006b313a5f4e6087d294a3fc08ad7c74e1`, `model:
  gpt-6.3-astra`, `status: completed`, `incomplete_details: null`, `reasoning {effort: high, mode:
  standard, summary: null}`, `tools: []`, `service_tier: default`, `store: true`. Output items:
  one `reasoning` item then one `message` item, 6,822 characters of JSON. Usage: input 16,605
  (16,602 of them 30-minute cache writes, 0 cached reads), output 2,074 (359 reasoning), total
  18,679.
- Validation: twenty assessments S01 to S20, nothing reordered, no fence stripped, `repairs: []`.
  Directions BEARISH 7, BULLISH 11, NO_CALL 2 (S08, S16); bands 1: 3, 2: 11, 3: 2, 4: 2, none: 2;
  trades 4. All twenty were generated and validated on the first reply.

Primary benchmark, DXY, the same polarity and flat band on both sides:

| | engine | Astra |
| --- | --- | --- |
| hit | 10 | 8 |
| miss | 10 | 10 |
| NO_CALL | 0 (direction held all 20; trade abstained on 18) | 2 |
| scored | 20 | 18 |
| accuracy | 50.00% (Wilson lower 95% 29.93%) | 44.44% (Wilson lower 95% 24.56%) |

- Of the engine's ten DXY misses the Astra corrected none: nine stayed a miss and one (S16) became
  NO_CALL. Of the engine's ten DXY hits it retained eight; S07 flipped to a miss and S08 became
  NO_CALL.
- The engine's 10 hit and 10 miss on these mornings is the stratification design (ten engine misses
  and ten engine hits drawn by the seed), not a measurement of the engine. Both intervals are wide
  and overlap.
- Other benchmarks, engine against Astra, accuracy on scored calls: EURUSD 41.67% (12 scored)
  against 33.33% (12 scored, 3 flat, 3 no outcome, 2 NO_CALL); XAUUSD 56.25% (16) against 64.29%
  (14); NAS100 61.11% (18) against 70.59% (17).
- Direction agreement 17 of 20; band identical on 7 of the 18 mornings where both gave one, mean
  absolute band difference 0.72; trade answers agree on 16 of 20 (both 1, LLM only 3, engine only 1,
  neither 15).

Conviction bands, DXY, hit of scored:

| band | engine | Astra |
| --- | --- | --- |
| 1 | 2 of 3, 66.67% | 0 of 3, 0.00% |
| 2 | 4 of 11, 36.36% | 6 of 11, 54.55% |
| 3 | 4 of 6, 66.67% | 0 of 2, 0.00% |
| 4 | not used | 2 of 2, 100.00% |

- Astra band 3 or 4: 2 of 4, 50.00%; band 1 or 2: 6 of 14, 42.86%. The top bands rest on two
  mornings each and say nothing on their own.
- Pooled over the four benchmarks by band (hit of scored): engine band 1 7 of 10 (70.00%), band 2
  13 of 34 (38.24%), band 3 15 of 22 (68.18%); Astra band 1 2 of 10 (20.00%), band 2 23 of 39
  (58.97%), band 3 3 of 6 (50.00%), band 4 5 of 6 (83.33%).

Total cost of the run, one request. Published OpenAI rates read on 2026-12-27 from
`platform.openai.com/docs/pricing` (Standard speed, short context - under 272,000 input tokens):
`gpt-6.3-astra` $8.00 input, $0.40 cached input, $10.00 30-minute cache write, $40.00 output per
1M tokens. No tool fee (tools disabled), no background-completion discount (synchronous, default
tier), no regional uplift.

| tokens | rate | cost |
| --- | --- | --- |
| 16,602 30-minute cache write | $10.00 / 1M | $0.166020 |
| 3 remaining input | $8.00 / 1M | $0.000024 |
| 2,074 output (359 of them reasoning) | $40.00 / 1M | $0.082960 |
| total | | $0.249004, about 25 cents |

- If the cache-write tokens had been billed at the plain input rate instead the total would be
  $0.2158; the figure above follows the published 30-minute write column. Nothing was read from
  cache, so no cached-input charge arose; a second identical request would read the cache at $0.40
  per 1M input.
- `store: true` is the Responses default: the response object, carrying only the blinded prompt and
  the model's reply, is retained on the OpenAI side under the account's normal retention.

