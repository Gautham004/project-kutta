# Local airfoil database (Phase 2A and 2B)

The existing `kutta_core.airfoils` engine provides coordinate validation,
offline bulk ingestion, source provenance, analytical NACA generation, and
local SQLite storage. It does not automatically acquire external datasets,
calculate aerodynamic performance, rank airfoils, or integrate with a
frontend or desktop shell. No external airfoil dataset was acquired for Phase
2B; source permission status is documented in
[`AIRFOIL_SOURCES.md`](AIRFOIL_SOURCES.md).

## Database layout and migrations

The database is an ordinary SQLite file. The CLI creates/migrates tables when
first accessed. `schema_metadata.schema_version` records the current schema
version (3); unversioned Phase 2A databases migrate through schema 2 to schema
3 while preserving their geometry and provenance.

- `airfoils` stores one canonical record per geometry ID and its geometric
  metrics.
- `normalized_coordinates` stores the canonical upper/lower surfaces once per
  geometry, ordered by increasing normalized x in chord units.
- `airfoil_aliases` stores every associated display/source name.
- `airfoil_sources` stores one source-specific record, format, provenance,
  license, attribution, provider, original filename, exact decoded raw text,
  acquisition date, source reference/URL, dataset version, checksums, and
  stable source fingerprint.
- `raw_coordinates` stores each source's original coordinate rows, sequence,
  and original units.
- `import_sessions` stores provider, dataset version, counts, configuration,
  date, and status; `import_session_items` records per-file acceptance or a
  specific rejection reason.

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

The parser locates the shared leading-edge point `(x_LE, y_LE)` and uses the
mean of the two trailing-edge x coordinates, `x_TE`, to define the chord
`c = x_TE - x_LE`. For a normal-offset analytical profile, the upper/lower
surface endpoint x coordinates can differ at an open trailing edge, and
leading-edge-adjacent points can lie slightly ahead of the shared leading
edge. The parser preserves these real coordinates; it does not clamp the
surfaces to `x/c = 0` or `1`. Coordinates are:

```text
x/c = (x - x_LE) / c
y/c = (y - y_LE) / c
```

Coordinates must be finite. Each surface must contain at least three distinct
chordwise positions; the chord must be positive; both surfaces must pass
through the same leading-edge point; and the surfaces must not cross or have
zero thickness. Selig sides may be monotonic in x or have one negative-to-
positive x reversal at the leading edge, which is required by some valid
normal-offset coordinates. Lednicer surface blocks may likewise have one
negative-to-positive leading-edge reversal; multiple reversals remain invalid.
Repeated coincident points at the same x on an individual surface are
collapsed for normalized geometry, but every input row remains in its source's
raw coordinates.

The supported chord axis is parallel to the input x axis. Coordinates whose
mean trailing-edge ordinate differs from the mean leading-edge ordinate beyond
`1e-5 * c` are rejected as rotated chord geometry; rotate such input into
x-aligned chord coordinates before import. This check also means sections with
an intentionally offset trailing-edge mean are unsupported. Matching edge x
coordinates use the same `1e-5 * c` tolerance, surface crossing allows only
`1e-8` normalized numerical tolerance, and maximum thickness at or below
`1e-10` is rejected as zero thickness.

Surface interpolation is piecewise linear. Thickness and camber metrics are
evaluated over the normalized chord interval `[0, 1]`; surface points outside
that interval are retained in the canonical sampled geometry and checksum but
are not used as extra metric stations.

## Geometry equations

At the union of upper/lower surface x/c sample positions within `[0, 1]`
(including both interval endpoints), surfaces are linearly interpolated:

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
Surfaces are canonicalized in increasing normalized x order; normal-offset
coordinates may include leading-edge-near samples with `x/c < 0` or
trailing-edge samples with `x/c > 1`.

## Bulk providers and recovery

The local DAT, directory, and ZIP providers all feed the same Phase 2A parser,
normalizer, validator, metrics, and storage. Directory traversal is
non-recursive unless requested. ZIP members are read in memory and never
extracted; unsafe absolute/traversal paths and symlinks are rejected, with
16 MiB per-member, 512 MiB aggregate uncompressed, 256 MiB archive-byte,
16 MiB central-directory, and 10,000-member limits. The central directory is
preflighted before member objects are materialized. Unsupported file types,
compression methods, and damaged members are rejected with reasons. Mixed
valid and invalid files produce per-file results without discarding valid
neighbors.

Every stored import has a session ID and per-file outcomes. Each source file
commits independently. If a process stops unexpectedly, previously committed
records remain; a session left `running` is not reported as complete. Rerun
the same import to recover: canonical geometry and identical source records
are idempotent. A `--dry-run` validates and estimates outcomes without writing
database files or sessions. It invokes the same source-fingerprint function
and resolves the same display/provenance overrides as the actual importer. A
dry-run report is not retrievable later by session ID.

Accepted source records retain exact decoded UTF-8 coordinate text and
SHA-256 file checksums. Rejected files retain their original bytes and
checksum in the session item, alongside the validation reason.

The engine stores unknown license/attribution fields as unknown. A local
checksum and path provide traceability, not redistribution rights. Remote
acquisition is disabled until source-specific automation and redistribution
terms are verified.

## Analytical NACA four-digit generator

The generator takes the first digit as nominal maximum camber
`m = digit/100`, the second as its chord position `p = digit/10`, and the last
two as nominal maximum thickness `t = digits/100`. For chordwise `0 <= x <= 1`,
the thickness equation is:

```text
yt = 5 t (0.2969 sqrt(x) - 0.1260 x - 0.3516 x^2
          + 0.2843 x^3 + a4 x^4)
```

`a4 = -0.1015` gives the conventional finite-gap/open trailing edge and
`a4 = -0.1036` gives a closed trailing edge. The piecewise camber line is:

```text
yc = m/p^2 * (2 p x - x^2)                         when x < p
yc = m/(1-p)^2 * (1 - 2p + 2p x - x^2)            otherwise
```

For symmetric sections `yc = 0`; otherwise the local camber-line slope is:

```text
dyc/dx = 2m/p^2 * (p - x)                      when x < p
dyc/dx = 2m/(1-p)^2 * (p - x)                  otherwise
theta = atan(dyc/dx)
x_upper = x - yt sin(theta)    y_upper = yc + yt cos(theta)
x_lower = x + yt sin(theta)    y_lower = yc - yt cos(theta)
```

Samples use either uniform spacing or `x_i = (1 - cos(pi*i/(N-1)))/2`.
Normal offsets may move points slightly outside the nominal chord interval;
the generator and parser preserve those coordinates. For the closed-edge
polynomial the two trailing endpoints coincide; for the open-edge polynomial
they have finite thickness and can have different x coordinates when the
camber-line slope is nonzero. The parser defines chord from their mean x and
does not collapse either endpoint.

The polynomial conventions follow NACA's four-digit section equations (see
Jacobs, Ward, and Pinkerton, *The Characteristics of 78 Related Airfoil
Sections from Tests in the Variable-Density Wind Tunnel*, NACA Report 460,
1933) and Abbott and von Doenhoff, *Theory of Wing Sections*, Dover reprint,
1959, Chapter 4. The generator is deterministic and stores generated DAT text
and checksum as an `analytical-naca` source, not as measured/external geometry.
Its dataset provenance version is `naca-four-digit-generator-2`.

Nominal `t`, `m`, and `p` are continuous-equation parameters. The database's
maximum thickness/camber values and locations are measured from sampled
normalized coordinates using Phase 2A piecewise-linear interpolation, so they
can differ slightly due to resolution, spacing, normalization, and rounding.
These are geometry metrics only; no aerodynamic coefficients are calculated.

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
kutta airfoil --db local.sqlite3 import-directory ./coordinates --recursive
kutta airfoil --db local.sqlite3 import-directory ./coordinates --dry-run
kutta airfoil --db local.sqlite3 import-archive ./airfoils.zip
kutta airfoil --db local.sqlite3 generate-naca 2412 --points 401 \
  --spacing cosine --trailing-edge closed
kutta airfoil --db local.sqlite3 validate ./coordinates
kutta airfoil --db local.sqlite3 sources
kutta airfoil --db local.sqlite3 stats
kutta airfoil --db local.sqlite3 import-report SESSION_ID
kutta airfoil --db local.sqlite3 manifest --output dataset-manifest.json \
  --dataset-name "Local airfoils" --dataset-version 1.0.0
```

Import output is JSON; bulk output includes session and per-file counts.
Listing supports a
case-insensitive substring match over aliases, exact source-name match, and
inclusive normalized thickness bounds. Inspect returns canonical metrics,
aliases, normalized geometry, and each associated source record with its raw
coordinates and source metadata. `stats` reports geometry, aliases, source
records, sessions, schema version, and database file size. `manifest` captures
counts, checksums, source notices, compatible schema version, and an aggregate
validation summary.

## Remaining limitations

Identifiers match rounded sampled coordinates, not arbitrary geometric
equivalence. The current validator does not repair malformed files or infer
missing edge points. The x-aligned chord assumption excludes rotated geometry
and intentional offset trailing-edge mean lines. External-source permissions
and acquisition remain unverified; no remote provider or external airfoils are
enabled. Aerodynamic predictions, ranking, frontend integration, and packaging
remain later work.
