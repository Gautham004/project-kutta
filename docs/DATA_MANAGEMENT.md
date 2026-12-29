# Data management

Phase 2B extends the local Phase 2A SQLite geometry library with offline bulk
imports, analytical NACA geometry, traceable source records, import sessions,
and dataset manifests. Processing and database operations run through the
existing `kutta_core` Python engineering engine. The website remains a
content-only surface.

## Import pipeline

The local pipeline is:

1. A local DAT, directory, ZIP member, or analytical NACA provider yields a
   source record containing designation, provider, original filename, raw
   bytes, reference, attribution/license when known, acquisition date,
   SHA-256, dataset version, and declared coordinate format.
2. The importer detects or uses the declared Selig/Lednicer format and invokes
   the Phase 2A parser, normalizer, validator, and geometry-property extractor.
3. Canonical normalized sampled geometry is matched by its existing geometry
   ID. Equivalent sampled geometries share one canonical geometry while
   retaining aliases and distinct source records.
4. Each accepted source retains its exact decoded UTF-8 coordinate text and
   checksum; parsed numeric raw coordinates and normalized coordinates remain
   separately stored. Rejected files retain their original bytes and checksum
   in the import-session item. Non-UTF-8 inputs are rejected with a
   file-specific reason.
5. Session/item records capture outcomes. A bad input does not prevent other
   files from being processed. Each completed file commits independently, so
   after interruption earlier accepted items remain durable; rerunning is
   idempotent.

ZIP files are read without extraction. Absolute paths, traversal members,
symbolic links, files larger than 16 MiB, and archives larger than 256 MiB are
rejected. Files are limited to `.dat` entries in directory and ZIP providers.
The directory provider is non-recursive unless `--recursive` is supplied.

`--dry-run` and `validate` parse and check inputs without creating or changing
the database. Dry runs compare geometry IDs with an existing database when one
is present. They do not create a durable import session.

## Provenance and source permissions

Source fields may be unknown; missing license or attribution is recorded as
unknown and never interpreted as permission. A user-provided reference,
license, or attribution is preserved as supplied and is not independently
verified. Local file checksums and references identify the imported bytes and
path but do not grant rights to share them.

UIUC, AirfoilTools, and NASA NTRS are listed in
[`AIRFOIL_SOURCES.md`](AIRFOIL_SOURCES.md). Their current automated access and
redistribution terms were not verifiable in the implementation environment.
No remote provider is enabled and no external data were downloaded or bundled.
Only explicitly authorized future sources may be acquired or redistributed.

## Analytical NACA geometry

The NACA generator supports four-digit symmetric and cambered sections, cosine
or uniform chordwise spacing, a configurable number of points, and open or
closed trailing edges. It uses the standard four-digit thickness polynomial
and piecewise parabolic mean-line equations documented in
[`airfoil-database.md`](airfoil-database.md). To preserve the Phase 2A
x-aligned chord convention, sampled thickness is applied as a vertical
ordinate offset from the mean line; it is not offset along the local mean-line
normal. Generated coordinates are labeled as analytical, not measured.

Nominal NACA parameters describe the continuous equations. Database maximum
thickness and camber are computed from the finite sampled coordinates with
piecewise-linear interpolation over the union of sample x positions; those
reported values and locations can differ slightly from nominal parameters.
No aerodynamic coefficients or predictions are generated.

## Database schema and recovery

Schema version 3 preserves the Phase 2A canonical `airfoils`,
`normalized_coordinates`, `airfoil_aliases`, `airfoil_sources`, and
`raw_coordinates` model. A migration from schema 2 adds provider, filename,
raw text, URL, acquisition timestamp, file checksum, dataset version, and
session linkage columns to source records, plus `import_sessions` and
`import_session_items`. The existing migration from the unversioned schema
continues through schema 2 to schema 3 without deleting prior geometry or
provenance. Legacy records whose original text was not retained keep
`raw_content` unknown rather than synthesizing a false original file.

Sessions begin as `running`, update counts after each committed file, and end
as `completed`, `completed_with_errors`, or `failed`. A process terminated
without cleanup may leave a `running` session; its completed files remain in
the report, and users can safely rerun the source. The importer does not
silently claim that a terminated session completed.

## Dataset manifests and distribution

`kutta airfoil --db PATH manifest --dataset-name NAME --dataset-version VER`
prints a manifest. Add `--output FILE` to write it. The JSON manifest includes
dataset and registry versions, geometry/source counts, format counts,
source-level checksums, references, attribution/license values, compatible
schema version, generation/import configuration, and the known validation
summary and per-file outcomes/checksums.

Manifests describe the current database; they do not package it or certify
rights. Do not commit large generated SQLite databases or unverified external
data. Commit code, documentation, small permitted fixtures, and reproducible
instructions. A future release asset requires source-specific permission
review and explicit release approval.

The desktop application owns database operations. Website content may include
only curated, precomputed demonstrations, tutorials, Learn content,
documentation, and download links.
