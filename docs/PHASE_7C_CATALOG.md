# Phase 7C — Local geometry catalog population and audit

This is an offline geometry-data step after the Phase 7A local polar dataset
foundation and the planned Phase 7B grid assessment. It is independent of
cached ranking and does not change the solver, scoring policy or website.
No generated database or third-party coordinates are distributed.

## Reproducible analytical library

The two profile definitions are version 1. They generate the same four-digit
NACA geometry as the single-section generator (version 2), with 201 stations
per surface, cosine spacing and a closed trailing edge. The combinations are
deterministic and sorted by designation.

| Profile | Maximum nominal camber | Nominal camber position | Nominal thickness | Count |
| --- | --- | --- | --- | ---: |
| starter | 0%, 1–6% | 40% chord for cambered sections | 6, 9, 12, 15, 18, 21% chord | 42 |
| expanded | 0%, 1–6% | 20–70% chord in 10% increments for cambered sections | 6–24% chord in 1% increments | 703 |

Symmetric sections use only the 00xx designation, regardless of camber
position. These are sampled analytical design-space combinations, not
necessarily historical manufactured or tested NACA airfoils. They are not
airworthiness recommendations, solver-envelope qualifications or evidence of
performance. The geometric metrics in the database are calculated from the
normalized sampled contours, not simply the nominal digits.

Run from the repository root with the core installed, with no network or
optional aerodynamic solver required:

```sh
python -m pip install -e ./engine
mkdir -p data/local
kutta airfoil --db data/local/airfoils.sqlite3 generate-naca-family \
  --profile expanded --dry-run > data/local/dry-run.json
kutta airfoil --db data/local/airfoils.sqlite3 generate-naca-family \
  --profile expanded > data/local/import.json
kutta airfoil --db data/local/airfoils.sqlite3 audit > data/local/audit.json
kutta airfoil --db data/local/airfoils.sqlite3 stats
```

The bulk provider uses the same record/checksum/source identity as
`generate-naca`; changing from starter to expanded adds missing combinations
without duplicating shared sources. Rerunning the same family adds a durable
import session but no new geometries or source records. A rejected geometry
retains its reason and raw data in the ordinary ingestion report. The new
family CLI returns 2 if any members are rejected, even if a partial import
succeeds. The dry run does not create or alter the database.

## Import existing local coordinate libraries

The previous [Phase 2C](PHASE_2C_VALIDATION.md) isolated official UIUC archive
test processed 1,739 files (1,666 unique geometries, 67 rejected files).
It was a different execution and is not counted in this phase's 703.
Do not automate remote acquisition or redistribute the archive without a
separate permission review. If the owner obtains the publicly offered ZIP
from the official UIUC catalog for permitted local use:

```sh
kutta airfoil --db data/local/airfoils.sqlite3 import-uiuc \
  /path/to/coord_seligFmt.zip --dry-run
kutta airfoil --db data/local/airfoils.sqlite3 import-uiuc \
  /path/to/coord_seligFmt.zip
kutta airfoil --db data/local/airfoils.sqlite3 audit > data/local/audit.json
```

The archive version/checksum, individual provenance and rejection histories
remain local. Use `import-directory` or `import-archive` for other appropriately
obtained user inputs with source attribution/licensing when known. A repeated
designation is **not** proof of equal geometry: differently sampled,
open/closed-edge or distinct profiles can remain separate canonical records.

## Audit behavior and report

The audit uses a read-only SQLite connection and one read transaction. It
refuses a missing database, incompatible schema, failed SQLite quick check, or
foreign-key violations; it never initializes or migrates the catalog. Back up
and migrate explicitly through the existing importer before auditing an old
schema. It returns [catalog-audit-v1](../schemas/catalog-audit-v1.schema.json)
JSON:

- Counts unique geometries, geometries ready for local solver input, source
  checks by status/provider, and historical import session statuses/rejection
  attempts (not unique rejected files).
- Rechecks the stored solver-facing contour, including order, datum, normal
  chord and winding. Recalculates the ordered SHA-256 used by the Phase 7A
  polar dataset manifest. Records stored geometry metrics in chord fractions.
- For each retained source, verifies original UTF-8 text bytes against the
  file SHA-256, reparses using the recorded format, checks the raw-coordinate
  rows and parsed raw digest, and matches the canonical geometry ID. Checks
  whether the parsed ordered surfaces reproduce the stored ones numerically.
  This detects unexpected alterations, not authenticity against an external
  source.
- A geometry is ready only if its contour passes, at least one verified source
  reproduces the ordered contour and stored metrics, an alias exists, and
  none of its sources has an integrity mismatch. Missing original material
  yields `UNVERIFIABLE` rather than invented provenance. A verified alternate
  source with a matching rounded geometry ID need not reproduce its full
  precision contour; at least one source must reproduce it.
- Ambiguous case-folded aliases are flagged, not merged or arbitrarily chosen.
  Refer to a record's geometry ID/ordered digest, rather than name alone.
  `candidate_airfoil_ids` is a deterministic geometry-ID-sorted list of
  ready local integer IDs. Integer IDs are database-specific, not portable.
- The audit does not delete, repair or modify a record. A failed provenance
  check excludes the geometry from the report's candidate IDs; this report is
  advisory and does not alter the existing ranking/dataset CLI's input policy.
  The command returns 2 when records require review (JSON still emitted), 0
  otherwise. A structurally invalid/missing database fails with an error and
  no successful JSON report.

Ready means only geometry and source-integrity checks, not NeuralFoil shape
fit, confidence, solver feasibility, grid adequacy, physical validity or
approval to redistribute. Every report explicitly states
`physical_validity=NOT_ESTABLISHED` and
`redistribution_permission=NOT_DETERMINED`. Source license fields remain
unverified user/source declarations.

Use a small selection of ready candidate IDs from a **current** audit to
build a polar pilot; re-audit if the database changes. Do not pass all 703
to a dense grid: Phase 7A has bounded nodes and file size, and Phase 7B
provisional same-solver interpolation tests do not establish production
accuracy. Use the supported `dataset build --db ... --airfoil-id ...`
interface; the next phase should design bounded, resumable shards and qualify
the grid before attempting large-scale polar population.

## Local execution results

2027-01-01; Linux, Python 3.12.16, schema 4. An isolated expanded analytical
database was populated; no coordinates from external libraries were acquired
in this phase.

| Check | Observed |
| --- | ---: |
| Dry-run accepted / rejected | 703 / 0 |
| First real import accepted / rejected | 703 / 0 |
| Unique geometries / source records | 703 / 703 |
| Initial database size | 38,989,824 bytes (~37.2 MiB) |
| SQLite integrity/foreign-key checks | Passed |
| Ready / review-required | 703 / 0 |
| Source integrity verified | 703 |
| Dry-run repeat duplicates / new sources | 703 / 0 |
| Real repeat duplicates / new sources | 703 / 0 |
| Geometry/source counts after repeat | 703 / 703 |

Initial dry run ~4.0 s, import ~6.9 s, audit ~5.1 s, repeat import ~5.2 s.
These are observed development timings, not performance guarantees. An
unchanged database SHA-256 across both audit and repeat dry run confirmed no
file modification in this execution. The resulting files are local,
uncommitted and reproducible from the commands above.

Automated regression cases cover profiles, source idempotence, dry-run
behavior, schema/SQLite safety, duplicate aliases, per-file rejection
history, checksum and raw-row tampering, contour and metric mismatch,
legacy/unverifiable sources, CLI exit statuses and Phase 7 contour digest
compatibility.

## Solver handoff smoke test

With NeuralFoil 0.4.12, an isolated local Phase 7A dataset was built from the
audited integer IDs corresponding to NACA 0012, 2412 and 4412. Grid: Re
200,000 and 1,000,000; Mach 0 and 0.1; alpha −2°, 0°, 2° and 4°; default
fixed solver settings (Ncrit 9, free upper/lower transition). All 48 nodes
returned SUCCESS, the dataset inspector passed, and all three ordered contour
SHA-256 values matched the audit. The dataset was 65,536 bytes. This was a
software handoff smoke test, not an accuracy screen or qualification of this
grid. No solver data is committed.

Local full suite: **427 passed** with NeuralFoil installed; Ruff lint and
format checks passed. This does not replace Python 3.11 repository CI.
