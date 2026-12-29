# Local airfoil database (Phase 2A)

Phase 2A provides local coordinate processing in `engine/src/kutta_core`.
It does not acquire or bundle third-party datasets, calculate aerodynamic
performance, rank airfoils, or integrate with a frontend or desktop shell.
Users supply DAT files they are permitted to use.

## Database layout and migrations

The database is an ordinary SQLite file. The CLI creates/migrates tables when
first accessed. `schema_metadata.schema_version` records the current schema
version (2); databases using the earlier unversioned Phase 2A schema are
migrated while preserving their records and provenance.

- `airfoils` stores one canonical record per geometry ID and its geometric
  metrics.
- `normalized_coordinates` stores the canonical upper/lower surfaces once per
  geometry, ordered leading edge to trailing edge in chord units.
- `airfoil_aliases` stores every associated display/source name.
- `airfoil_sources` stores one source-specific record, format, provenance,
  license, attribution, stable source fingerprint, and original-data hash.
- `raw_coordinates` stores each source's original coordinate rows, sequence,
  and original units.

Repeated imports of the same geometry retain all distinct names and source
records without creating another canonical geometry. Repeating an identical
source import is idempotent. Raw input is never replaced with normalized data.
Source/provenance values are caller-provided and are not independently verified.

## Formats, normalization, and validation

The parser accepts:

- **Selig:** a title followed by one contour passing from trailing edge along
  one side to leading edge and back along the other side to trailing edge.
- **Lednicer:** a title, two integer surface point counts, then the two surface
  coordinate blocks. Count tokens may be integers or integer-valued decimals,
  such as `20 20` or `20.0 20.0`.

`--format auto` detects a Lednicer count header whose point count matches the
coordinate rows; otherwise the file is interpreted as Selig. Blank lines and
lines beginning with `#`, `;`, or `!` are ignored.

For input chord extrema `x_min` and `x_max`, chord `c = x_max - x_min`, and
leading-edge ordinate `y_LE` (the mean of the two surface ordinates there), the
stored coordinates are:

```text
x/c = (x - x_min) / c
y/c = (y - y_LE) / c
```

Coordinates must be finite. Each surface must contain at least three distinct
chordwise positions; the chord must be positive; the two surfaces must share
leading and trailing edge x positions; and the surfaces must not cross or have
zero thickness. Selig contour sides and Lednicer surface blocks must have
monotonic x ordering; malformed input is rejected rather than sorted into a
valid-looking contour. Repeated coincident points at the same x on an
individual surface are collapsed for normalized geometry, but every input row
remains in its source's raw coordinates.

The supported chord axis is parallel to the input x axis. Coordinates whose
mean trailing-edge ordinate differs from the mean leading-edge ordinate beyond
`1e-5 * c` are rejected as rotated chord geometry; rotate such input into
x-aligned chord coordinates before import. This check also means sections with
an intentionally offset trailing-edge mean are unsupported. Matching edge x
coordinates use the same `1e-5 * c` tolerance, surface crossing allows only
`1e-8` normalized numerical tolerance, and maximum thickness at or below
`1e-10` is rejected as zero thickness.

Surface interpolation is piecewise linear.

## Geometry equations

At the union of upper/lower surface x/c sample positions, surfaces are linearly
interpolated:

```text
thickness(x/c) = y_upper/c - y_lower/c
camber(x/c)    = (y_upper/c + y_lower/c) / 2
maximum thickness = max(thickness)
maximum camber    = max(abs(camber))
```

The database stores each maximum and its x/c location. Metrics are based on
piecewise-linear input geometry, not an aerodynamic solver or fitted analytic
airfoil model. Maximum camber is a nonnegative magnitude, so negative camber
has a meaningful reported location too.

The geometry ID is SHA-256 over canonical leading-edge-to-trailing-edge
normalized surface coordinates, rounded to 8 decimal places. It is stable
across Selig/Lednicer representations when the normalized point sets match.
It is not a resampling-based shape-equivalence test: differently sampled
versions of the same mathematical curve can receive different IDs.

## CLI usage

Install the engine package following [`DEVELOPMENT.md`](DEVELOPMENT.md). The
diagnostic command remains `kutta` or `python -m kutta_core`; geometry
operations are subcommands. The default database is `airfoils.sqlite3` in the
current directory; specify `--db` immediately after `airfoil` to choose another
path.

```console
kutta airfoil --db local.sqlite3 import section.dat \
  --source "User supplied" --source-reference "catalog entry" \
  --attribution "Attribution text" --license "License identifier"
kutta airfoil --db local.sqlite3 list --query NACA \
  --min-thickness 0.08 --max-thickness 0.18
kutta airfoil --db local.sqlite3 inspect 1
```

Import output is JSON and reports duplicate detection. Listing supports a
case-insensitive substring match over aliases, exact source-name match, and
inclusive normalized thickness bounds. Inspect returns canonical metrics,
aliases, normalized geometry, and each associated source record with its raw
coordinates.

## Remaining limitations

Identifiers match rounded sampled coordinates, not arbitrary geometric
equivalence. The current validator does not repair malformed files or infer
missing edge points. The x-aligned chord assumption excludes rotated geometry
and intentional offset trailing-edge mean lines. Source acquisition,
permission verification, aerodynamic predictions, ranking, frontend
integration, and packaging remain later work. Phase 2B will implement source
acquisition separately.
