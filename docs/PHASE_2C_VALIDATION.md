# Phase 2C catalog verification

Date: 2026-12-29. These are geometry ingestion tests, not measured or
predicted aerodynamic performance.

## Source snapshot

- Official catalog: https://m-selig.ae.illinois.edu/ads/coord_database.html
- Official ZIP: https://m-selig.ae.illinois.edu/ads/archives/coord_seligFmt.zip
- Catalog archive date: 2026-12-28.
- Downloaded archive: 1,112,311 bytes, 1,739 DAT members.
- SHA-256:
  `41715aa5161beb1e21519ad343e63edbc6b9a10364ce81a970a3b2b8d719c8ed`

The source website publicly offers this archive for download. The coordinate
archive's redistribution and automated access terms were not verified.
The archive and SQLite database were used only in an isolated development
environment and are not included in this repository.

## Results

Python 3.12.16, Linux execution environment, clean SQLite file, schema 4.

| Metric | Result |
| --- | ---: |
| Files processed | 1,739 |
| Accepted coordinate records | 1,672 |
| Rejected coordinate records | 67 |
| Unique geometries | 1,666 |
| Duplicate geometry records | 6 |
| Source records | 1,672 |
| Initial database size | 18,083,840 bytes |
| Initial ingestion time | 2.101 s |
| Foreign-key violations | 0 |

The initial dry run predicted the same counts. After the first import, a
second dry run predicted 1,672 duplicate geometries and no new source
records without modifying the file; a second real import matched those
counts. Repeat ingestion took 1.365 s. These timings describe this execution,
not a performance guarantee.

Rejection categories: 32 ambiguous duplicate-x cases, 30 detected surface
crossing cases, 3 invalid order cases, 2 chord angles beyond the supported
5-degree limit. The failures are retained as rejection records; this is
not evidence that all rejected airfoils are physically invalid. The current
geometry assumptions are deliberately conservative.

Representative accepted records include Clark Y, SD7037, S1223, Eppler
387, and NACA 2412. Acceptance establishes only the implemented geometric
checks, not accuracy of published source coordinates or aerodynamic results.

## Reproduce

1. Obtain the local ZIP from the official catalog and compare its SHA-256
   with the snapshot above (a newer archive may differ).
2. Create a fresh database:
   `kutta airfoil --db local.sqlite3 import-uiuc coord_seligFmt.zip --dry-run`.
3. Run `kutta airfoil --db local.sqlite3 import-uiuc coord_seligFmt.zip`.
4. Inspect the returned session ID with
   `kutta airfoil --db local.sqlite3 import-report SESSION_ID` and count
   geometries with `kutta airfoil --db local.sqlite3 stats`.
5. Repeat the import to verify source idempotence. Keep the full generated
   catalog and manifest local unless redistribution rights are verified.

## Automated regression checks

The local test suite passed with **83 tests** on Python 3.12.16. Tests cover
preserved NACA normal-offset contour order, reversed Selig and Lednicer
representations, small-angle rigid rotation, incorrect aft chord crossing
selection, legacy migration, and archive checksums, provenance and repeat
imports. CI remains the separate Python 3.11 gate.
