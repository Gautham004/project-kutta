# Data management

Phases 2B and 2C extend the local Phase 2A SQLite geometry library with offline bulk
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
   the ordered-contour parser, normalizer, validator, and geometry-property extractor.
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

ZIP files are read without extraction. The archive byte size is capped at
256 MiB; its central directory is preflighted before `ZipFile` materializes
member objects and is capped at 16 MiB and 10,000 members. Total declared
uncompressed content is capped at 512 MiB and each member at 16 MiB. Absolute
paths, POSIX/Windows traversal paths, symbolic links, unsupported non-DAT
members, malformed archives, and unsupported compression are reported as
rejections. Directories are not traversed in ZIPs. Directory traversal is
non-recursive unless `--recursive` is supplied.

`--dry-run` and `validate` parse and check inputs without creating or changing
the database. Dry runs use the same source fingerprint function and effective
provenance metadata as storage, so expected source-record counts match an
actual import. They do not create a durable import session.

## Provenance and source permissions

Source fields may be unknown; missing license or attribution is recorded as
unknown and never interpreted as permission. A user-provided reference,
license, or attribution is preserved as supplied and is not independently
verified. Local file checksums and references identify the imported bytes and
path but do not grant rights to share them.

UIUC, AirfoilTools, and NASA NTRS are listed in
[`AIRFOIL_SOURCES.md`](AIRFOIL_SOURCES.md). Their current automated access and
redistribution terms were not verifiable in the implementation environment.
UIUC explicitly publishes a local-download ZIP. Phase 2C downloaded and
tested that archive in an isolated environment; no external records are
bundled. The local UIUC provider records a SHA-256 archive version and
per-member provenance. Automated remote acquisition and redistribution are
not enabled. See [Phase 2C validation](PHASE_2C_VALIDATION.md).

## Analytical NACA geometry

The NACA generator supports four-digit symmetric and cambered sections, cosine
or uniform chordwise spacing, a configurable number of points, and open or
closed trailing edges. It uses the standard four-digit thickness polynomial
and piecewise parabolic mean-line equations documented in
[`airfoil-database.md`](airfoil-database.md). To preserve the Phase 2A
x-aligned chord convention while preserving the standard NACA profile, the
generator computes local slope `dyc/dx` and `theta = atan(dyc/dx)`, then uses:

```text
x_upper = x - yt sin(theta)    y_upper = yc + yt cos(theta)
x_lower = x + yt sin(theta)    y_lower = yc - yt cos(theta)
```

Normal offsets can put the upper/lower leading-edge-near samples just outside
the nominal x/c interval. A finite-gap open trailing edge can also have
different upper and lower endpoint x coordinates. The parser normalizes from
the shared leading-edge point to mean trailing-edge x and preserves these
sample coordinates instead of snapping them to chord limits. Geometry metrics
are evaluated over `[0, 1]`. References: NACA Report 460 (1933) and Abbott and
von Doenhoff, *Theory of Wing Sections*, Chapter 4. Generated coordinates are
labeled analytical, not measured. Generator provenance version is
`naca-four-digit-generator-2`.

Nominal NACA parameters describe the continuous equations. Database maximum
thickness and camber are computed from the finite sampled coordinates with
piecewise-linear interpolation over the union of sample x positions in
`[0, 1]`, including interval endpoints; those reported values and locations can
differ slightly from nominal parameters.
No aerodynamic coefficients or predictions are generated.

## Database schema and recovery

Schema version 4 preserves the Phase 2A canonical `airfoils`,
`normalized_coordinates`, `airfoil_aliases`, `airfoil_sources`, and
`raw_coordinates` model. A migration from schema 2 adds provider, filename,
raw text, URL, acquisition timestamp, file checksum, dataset version, and
session linkage columns to source records, plus `import_sessions` and
`import_session_items`. The existing migration from the unversioned schema
continues through schemas 2 and 3 to schema 4. The last migration
reparses source records and recovers valid ordered contours whose point-set
identity matches. Existing IDs and provenance are preserved. Unrecoverable
records remain marked `legacy_unverified`; exclude them from solver inputs. Legacy records whose original text was not retained keep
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


## Local catalog population and audit (Phase 7C)

Use `generate-naca-family --profile starter` for the 42-section demonstration
family or `--profile expanded` for 703 analytical geometries. Both support
`--dry-run` and preserve individual records, generation settings, and the
single-section generator's source identity in one import session.
`kutta airfoil --db PATH audit` checks an existing database read-only and
reports local geometry readiness, provenance checks, ambiguous aliases and
historical rejection attempts. It does not certify solver accuracy or
redistribution rights. See [Phase 7C](PHASE_7C_CATALOG.md).
