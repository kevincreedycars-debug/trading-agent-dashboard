# Acquisition evidence

This folder holds bounded evidence for `usd-l1-london-pit-conditional` v0.1.1. It is not a dataset.

- `samples/` contains the smallest slice needed to establish identity, access, timestamps, vintages or
  release schedules. Each sample is hash-recorded in `06_SOURCE_ACCESS_EVIDENCE.md`.
- No file here is approved for use in an evaluation, and no sample date is the requested period.
- No purchase, licence acceptance, redistribution right or bulk collection is implied by a sample.
- Licensed rows must stay outside Git if the eventual licence requires it; the committed record would
  then carry the request, hash and rights note instead of the rows.

The read-only adapters that produced the FRED/ALFRED, Treasury, Forex Factory and DXY-guard results live
under `lib/data_gatherer_adapters/`. The official-page and local-broker evidence was read directly; it
is labelled as such.
