# Dataset handoff · review record

**v0.2 ready for review.** Technical sign-off and owner approval are pending.

Sample voice note: “On DG-03, show where the failed handoff is recorded and who picks it up.”

| Page | Result |
| --- | --- |
| DG-03 · Where does a failed handoff go? | Added that both refusals are recorded in the delivery note, that the consumer stops before reading values, and that data collection fixes the handoff before the controller checks it again. |
| DG-01, DG-02, DG-04, DG-05 | Checked against the original. Page content, links and page IDs match. All footers show v0.2. |

The build rendered and checked all five pages. The archived v0.1 source can be rendered with the same harness:

```bash
python docs/pdf-publishing/build.py dataset-handoff --source docs/pdf-publishing/review/dataset-handoff-v0.1.json --out docs/pdf-publishing/build/baseline
```

DG-04 uses the committed live dashboard capture from 11 December 2026 at 11:37:59 UTC, cropped to 2052×925 pixels from its upper left. The manifest keeps the crop file, callout coordinates and original capture record editable. The source capture and the live dashboard are linked on the page.

Technical verification still pending: the version 6 store count is sourced from the gatherer's dated delivery summary. The engine's committed loader evidence names version 3, while the project board calls for the missing v6 export and the new read-back. Data collection owns BT-301. The Backtest controller owns BT-303 after that export. The pilot makes no fresh backend observation.
