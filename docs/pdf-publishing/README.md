# Trading PDF Publisher

The publisher maintains the editable sources and review PDFs for the wider trading project. Its Git home is the dashboard repository, branch `agent/pdf-publishing`, under `docs/pdf-publishing/`. Open `Trading-PDF-Publisher.code-workspace` in an isolated worktree. The existing Cline rules are loaded from the worktree root.

## Access record · 13 December 2026

| Surface | Verification |
| --- | --- |
| Trading GitHub | Repository read verified through GitHub and a checkout of `kevincreedycars-debug/trading-agent-dashboard` at `21ea0c9665d6d99ae2d55a1bfcd66ed169a739c3`. Verified editable manuals, archived screenshot and capture metadata, workflow receipts, loader data and the dataset board lane. |
| Published Pages | The v2.0 manual PDF and dataset lane JSON fetched over HTTPS matched the checked repository copies byte for byte. The pilot uses the manual's earlier dashboard capture, dated in the PDF and source. |
| Related saved PDFs | Read the data-flow blueprint, dummy-run guide and two adjudication review PDFs. The register links them. |
| DeepC | Project history identifies DeepSeek through Cline in Windows VS Code. The Windows checkout is recorded as `D:\trading-agent-dashboard-codex`, with dedicated sibling worktrees for other lanes. This Linux workspace cannot reach that Windows filesystem or inspect or start the Cline profile. The profile's own file scope, credentials and ability to open the new worktree remain unverified. GitHub access here is separate. |
| n8n and Supabase | Read committed evidence only. No authorised live connector or session was available here. The v6 store count is a dated report. The export and controller read-back are open in BT-301 and BT-303. |

The matching Windows worktree location is **proposed** as `D:\trading-agent-pdf-publishing`. From the established Windows checkout, first inspect `git worktree list` and `git status --short`. If the path and branch are free locally, fetch the publishing branch and attach it with these commands. Reuse any existing matching worktree.

```powershell
git -C D:\trading-agent-dashboard-codex fetch origin agent/pdf-publishing
git -C D:\trading-agent-dashboard-codex worktree add -b agent/pdf-publishing D:\trading-agent-pdf-publishing FETCH_HEAD
```

Open the workspace file in that worktree with the existing Cline profile. Have Cline report the repo, branch, HEAD and whether it can read this README, the pilot source and the document register. Have it name any inaccessible sources. This completes the separate DeepC read check without exposing its keys or requesting additional runtime permissions.

## Build a named manual

Use Python 3.11 or newer. Install the pinned dependencies once with `python -m pip install -r docs/pdf-publishing/requirements.txt` from the repo root. The VS Code task runs the same build. On Windows, `py -3` can replace `python`.

```bash
python docs/pdf-publishing/build.py dataset-handoff --previews docs/pdf-publishing/build/previews
```

This produces `build/dataset-handoff-v0.2.pdf` and renders each page by stable ID. The build validates page count, IDs, titles, link targets as embedded in the PDF, print margins and the text regions it draws. It refuses to overwrite an existing version in the output folder. To repeat a build, choose a fresh folder with `--out`.

## Create or revise a manual

Use one `documents/<name>/manual.json` with ordered pages, a source list and editable local assets. The pilot shows all five layouts. Copy the relevant page structure from the pilot when adding one.

| Layout | What to supply |
| --- | --- |
| `walkthrough` | Ordered steps, accountable role and the action carried out. |
| `wiring` | Real component nodes, explicit connection points and what each line carries. |
| `decision` | Check, separate outcomes, where the failure is recorded and who acts. |
| `screenshot` | Original capture or a traceable crop, timestamp, location, numbered annotations and an evidence link. Use a dated capture when available. Label a mock-up as illustrative. |
| `example` | A worked example with a comparable scope and denominator. Say whether it is recorded or illustrative. |

Keep claims and linked evidence together. Use the relevant source revision or capture date. Record disagreements using both sources, the exact difference and the role that can resolve it. Use `observed` for direct verification, `recorded` for dated records, `agreed` for agreed design, `blocked` for known blockers and `open` for decisions or unverified behaviour. Explain the status on the page in plain language. Confirm the full runtime before describing behaviour as operating today.

For a voice-note change, look up the named page:

```bash
python docs/pdf-publishing/build.py dataset-handoff --page DG-03
```

This returns the source file, JSON pointer and title. For an ID range, resolve each ID against the document's current page list. Keep a page ID when reordering or rewriting that page. Record retired, split or replaced IDs in `PAGE-ID-CHANGES.md` before building. Bump the version, rebuild to a fresh output, inspect the revised pages and check the entire PDF for legibility, clipping, annotation placement and source links. Return the revision and page-specific changes. Keep the previous reviewed PDF and corresponding Git source snapshot so it can be reproduced. See `REVIEW.md` for the first run.

## Review and approval

The publisher maintains the source, checks and register. The technical owner verifies behaviour. The project owner approves a particular version before it is used as the reference for the next phase. Record the decision and its evidence in the register. Preserve the exact approved PDF, its source revision and hash. Derived review copies retain their own status and version. The pilot is a review copy.
