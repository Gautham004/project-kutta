# Local airfoil database (Phase 2A)

Phase 2A provides a local-only coordinate foundation. It does not acquire or
bundle third-party datasets, calculate aerodynamic performance, rank airfoils,
or integrate with a frontend or desktop shell. Users supply DAT files they are
allowed to use.

## Database layout

The database is an ordinary SQLite file. The CLI creates tables on first use:

- `airfoils` stores the display name, format, stable geometry identifier,
  thickness/camber metrics, source/provenance fields, and import timestamp.
- `raw_coordinates` stores every parsed input point in original row order and
  original coordinate units. It is not replaced by normalized coordinates.
- `normalized_coordinates` stores separate upper/lower surfaces, ordered from
  leading edge to trailing edge, with `x_over_c` and `y_over_c`.

All coordinate tables reference the airfoil record and are deleted with it.
`geometry_id` is unique; importing a duplicate returns the existing record and
does not overwrite its original name or provenance.

## Formats, normalization, and validation

The parser accepts:

- **Selig:** a title followed by one contour, normally trailing edge around the
  upper surface to leading edge and back along the lower surface.
- **Lednicer:** a title, two integer surface point counts, then the upper and
  lower coordinate blocks.

`--format auto` detects a Lednicer count header; otherwise it treats the file as
Selig. Blank lines and lines beginning with `#`, `;`, or `!` are ignored.

For input chord extrema `x_min` and `x_max`, chord `c = x_max - x_min`, and
leading-edge ordinate `y_LE` (the mean of the two surface ordinates there), the
stored coordinates are:

```text
x/c = (x - x_min) / c
y/c = (y - y_LE) / c
```

Coordinates must be finite. The parser requires at least three distinct
chordwise positions on each surface, a positive chord, matching leading and
trailing edge x positions, and no upper/lower surface crossing. Repeated
coincident points at the same x on an individual surface are collapsed for
normalized geometry, but every input row remains in `raw_coordinates`.
Surface interpolation is piecewise linear.

## Geometry equations

At the union of the upper and lower surface x/c sample positions, surfaces are
linearly interpolated and:

```text
thickness(x/c) = y_upper/c - y_lower/c
camber(x/c)    = (y_upper/c + y_lower/c) / 2
maximum thickness = max(thickness)
maximum camber    = max(abs(camber))
```

The database stores each maximum and its x/c location. Metrics are based on the
piecewise-linear input geometry, not an aerodynamic solver or a fitted analytic
airfoil model. Maximum camber is reported as a nonnegative magnitude, so a
negatively cambered section has a meaningful maximum and chordwise location too.

The geometry identifier is SHA-256 over canonical, leading-edge-to-trailing-edge
normalized surface coordinates, rounded to 8 decimal places. It is stable
across Selig/Lednicer representation when their coordinate point sets match.
It is not a resampling-based shape equivalence test: differently sampled
representations of the same mathematical curve can receive different IDs.

## CLI usage

The `kutta-airfoil` entry point is also available as `python -m kutta_airfoils`.
The default database is `airfoils.sqlite3` in the current directory; use the
global `--db` option before the command to select another path.

```console
python -m kutta_airfoils --db local.sqlite3 import section.dat \
  --source "User supplied" --source-reference "catalog entry" \
  --attribution "Attribution text" --license "License identifier"
python -m kutta_airfoils --db local.sqlite3 list --query NACA \
  --min-thickness 0.08 --max-thickness 0.18
python -m kutta_airfoils --db local.sqlite3 inspect 1
```

Import output is JSON and reports duplicate detection. Listing supports a
case-insensitive name substring, exact source-name match, and inclusive
normalized thickness bounds. Inspect returns metadata, raw coordinates, and
normalized upper/lower coordinates. Provenance values are supplied by the
caller; this phase does not verify them or fetch source material.

## Known limitations and next phase

Identifiers match rounded sampled coordinates, not arbitrary geometric
equivalence. The current validator does not repair malformed files or infer
missing trailing-edge/leading-edge points. Source acquisition, permission
checks, larger production fixture coverage, aerodynamic predictions, ranking,
frontend integration, and packaging remain later work. Phase 2B will implement
source acquisition separately.
