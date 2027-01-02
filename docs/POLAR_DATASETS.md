# Phase 7A — Local desktop polar datasets

Kutta can now generate, verify, compress, restore, inspect and query an
immutable local SQLite dataset of predicted two-dimensional section
coefficients. This is a desktop engine feature, not a web calculation API.
It does not change the Phase 5 ranking engine or replace the live solver.
The Phase 6 experiments have not established physical accuracy.

## Format and provenance

A v1 dataset is a SQLite file (application ID `0x4B505431`, user_version 1).
The indexed `point` table has the composite primary key
`(geometry_id, mach_index, re_index, alpha_index)`, followed by a compact JSON
payload. The `manifest` table contains exactly one JSON record, ID 1.
The manifest and query JSON contracts are in
[`schemas/`](../schemas/README.md).

- Grid axes: angle of attack in degrees, chord Reynolds number, and Mach
  number. Each is strictly increasing, finite and nonempty; every Cartesian
  node is stored, including failures. Angles are relative to the chord line.
- One fixed set of Ncrit, upper and lower forced transition chord fractions
  per file. A value of 1 leaves transition free. Different settings require
  separate generated datasets; they are never silently mixed.
- Geometry IDs, names, aliases, catalog ID (if supplied), input-source
  checksums, available license/attribution information, and normalized contour
  SHA-256 are retained. Analytical NACA input includes generator version,
  designation, spacing, point count and trailing-edge convention. The dataset
  contains no original coordinate files; catalog geometry remains in the
  user's local geometry database.
- Solver name, dependency versions, model, adapter version, limits, Mach
  treatment and limitations are recorded. Coefficients Cl, Cd and Cm are
  dimensionless; moment reference is quarter chord. Exact nodes retain solver
  confidence and predicted transition locations if supplied.
- Node payloads preserve solver status, failure reason, prediction,
  warnings, and preprocessing report. Failed nodes have null outputs.
  LOW_CONFIDENCE nodes retain their diagnostic prediction but are never usable
  for lookup. All reports label the data predicted and validity NOT_ESTABLISHED.
- Coverage means count of SUCCESS divided by all requested points. It is
  reported overall, per geometry, and for each Reynolds/Mach combination.
  It is not the probability of physical accuracy.

The node SHA-256 hashes canonical JSON lines of each indexed key and payload,
sorted lexically by geometry ID then Mach, Re and alpha indices. Canonical
JSON uses sorted keys, compact separators, UTF-8 and finite numbers.
`dataset_id` is the SHA-256 of the entire canonical manifest excluding the
ID itself, which also binds the node checksum. No timestamps are inserted.
The reader validates version, manifest ID, every node key/payload, node hash,
and recomputed coverage in a read transaction before serving queries.
A checksum detects changes, not authorship or authenticity; only trust
datasets from sources you have reviewed.

One dataset is limited to 200,000 grid nodes and a 256 MiB SQLite file
(the same maximum applies to decompression). These are engineering
resource bounds, not solver accuracy bounds. Build runs in 512-point batches,
then verifies a temporary file before publishing. It refuses to overwrite
an existing file; publication uses a same-directory hard link. Filesystem
and packaging behavior on Windows remain to be tested. SQLite layout and
gzip bytes may depend on runtime versions; content identity is defined by
the logical manifest and rows, not SQLite page layout.

## Interpolation policy

Queries require a geometry ID that exists in the file and the exact fixed
transition settings. On-grid axes use their exact node. For off-grid axes,
choose the two adjacent stored values; use linear interpolation in alpha and
Mach and linear interpolation in the natural logarithm of Reynolds number.
For a positive Re bracket, the upper weight is
ln(Re/Re_low) / ln(Re_high/Re_low). Multiply the independent axis weights
for at most eight corners and form a weighted sum separately for Cl, Cd,
and Cm. Derive L/D from the resulting Cl/Cd, not from interpolated L/D.
Every positively weighted corner must have SUCCESS status; no missing or
low-confidence corner may be bypassed. No extrapolation, gap bridging,
smoothing, stall inference, or silent live-solver fallback is done.

A query on a single-node axis must match that node exactly. The exact node
preserves its own confidence and transitions. An interpolated query provides
neither interpolated confidence nor transition locations; it reports
minimum corner confidence as diagnostic evidence (not uncertainty).
The report retains corner weights, conditions, statuses, output values,
warnings, preprocessing evidence and solver metadata.

| Query status | Meaning |
| --- | --- |
| EXACT | Exact SUCCESS grid node |
| INTERPOLATED | All required corners SUCCESS; interpolated coefficients |
| INVALID_INPUT | Malformed or nonphysical conditions |
| GEOMETRY_NOT_FOUND | Geometry ID absent |
| CONDITION_MISMATCH | Fixed transition settings differ |
| OUTSIDE_ENVELOPE | Outside stored axes, including singleton axis |
| UNUSABLE_NODE | A required grid node is not SUCCESS; outputs null |

Solver numerical input limits still apply during dataset generation.
A stored sample or successful interpolated value is not proof of model
accuracy, attached flow, or adequate grid resolution. Low Reynolds,
high-angle, and Mach-specific limitations from the original solver remain
visible. For engineering decisions, assess grid density, model limitations,
and independent physical evidence.

## Local CLI

Install optional NeuralFoil only on the machine generating predictions.
Inspection, lookup, compression and restore require no solver or network.

```sh
python -m pip install -e "./engine[aero]"
mkdir -p data/polars
kutta dataset build --output data/polars/example.sqlite3 \
    --naca 0012 2412 4412 --reynolds 100000 200000 500000 1000000 \
    --mach 0 0.1 0.2 --alpha-min -4 --alpha-max 12 --alpha-step 1
kutta dataset inspect data/polars/example.sqlite3
# Use a full geometry_id returned in the manifest above.
kutta dataset lookup data/polars/example.sqlite3 --geometry-id <geometry_id> \
    --alpha 3.5 --reynolds 300000 --mach 0.05
```

Use `--airfoil-id 1 2 --db path/to/airfoils.sqlite3` instead of `--naca`
to use imported, validated local catalog geometries. `--trailing-edge open`
is available for analytical NACA generation only (default closed); no
automatic choice is made based on experimental comparison results.
`--model`, `--n-crit`, `--xtr-upper`, and `--xtr-lower` set explicit
generation conditions. Lookup defaults are 9/1/1, so specify matching
nondefault settings when querying a different dataset.

```sh
kutta dataset compress data/polars/example.sqlite3 \
    --output data/polars/example.sqlite3.gz
# Copy compressed_sha256 from the compress result.
kutta dataset unpack data/polars/example.sqlite3.gz \
    --sha256 <compressed_sha256> --output data/polars/restored.sqlite3
```

Gzip uses a fixed header (no filename or timestamp), level 9; the unpacker
requires the compressed SHA-256, bounds expansion, and verifies the
restored logical dataset before publishing. No network acquisition or
automatic distribution. A complete build may contain failed records;
the manifest reports exact coverage. CLI returns 2 for invalid requests,
unusable lookup, integrity failures, or a build with no successful nodes.

For the future desktop bridge, `PolarDataset(path)` can be held in a
context manager; it verifies once, then answers queries using indexed
primary-key lookups. It performs no live calls to NeuralFoil. Do not use
it as an `AeroSolver` adapter or feed results to ranking until the
separate ranking integration has been verified.

## Actual pilot benchmark

Run locally (empty output directory):

```sh
python verification/benchmarks/dataset_benchmark.py --directory data/polars/pilot
```

The pilot uses 42 analytical four-digit sections: camber 0–6% at 40%
chord (symmetric sections at zero camber), thickness 6–21% in 3% steps,
closed trailing edge, 201 cosine points per surface; alpha -4 to 12 degrees
in 1-degree increments; Re 100k, 200k, 500k, 1M, 3M, 6M; Mach 0, 0.1, 0.2;
Ncrit=9 and free transition. NeuralFoil 0.4.10 large, adapter v1,
NumPy 2.6.0, Python 3.12.16. The fixed grid and nine midpoint queries were
defined before running the benchmark.

| Metric | Recorded value |
| --- | ---: |
| Sections | 42 |
| Requested predictions | 12,852 |
| SUCCESS | 10,983 |
| LOW_CONFIDENCE | 1,869 |
| Coverage | 85.46% |
| SQLite file bytes | 13,824,000 |
| Compressed bytes | 1,111,643 |
| Size reduction | 91.96% |
| Build and verification | 12.71 s |
| Compress + restore + verification | 1.15 s |
| Verified read-only open | 1.09 s |
| Mean repeated indexed lookup (1,000 accesses, after opening) | 0.119 ms |

Timings are illustrative on the development environment, not a desktop
performance guarantee. By Re, success counts (out of 2,142 each, pooling
all Mach numbers, angles and geometries) are:

| Re | SUCCESS |
| ---: | ---: |
| 100,000 | 1,680 |
| 200,000 | 1,946 |
| 500,000 | 1,979 |
| 1,000,000 | 2,003 |
| 3,000,000 | 1,752 |
| 6,000,000 | 1,623 |

Dataset ID `66339fc50fad868d666a7383d3e01ce2f40a0a70d5d1c61557c5d8b068d64fde`.
Node SHA-256 `bc7f8517760259597e8e5b930191ec95d206be0cf7422d6fd046e4c82c5b2807`.
Compressed SHA-256 `7582ebccc5896e83b715caf8e12179a3487c6ba52bf35c974116e76e3c6f531c`.
The byte-level bundle hash identifies this particular generated artifact.
A second full generation in the same development environment reproduced the
dataset ID, coverage, compressed SHA-256 and interpolated coefficient comparisons.

Interpolation evaluation compared the dataset with **direct calls to the
same solver**, not with experiments. Eight of nine predefined midpoint
queries were usable; one NACA 4412 query was correctly rejected because
of low-confidence corners and the direct solver also reported low confidence.

| Absolute difference, eligible queries | Mean | Maximum |
| --- | ---: | ---: |
| Cl | 0.01347 | 0.02633 |
| Cd | 0.0002454 | 0.0009761 |
| Cm | 0.002517 | 0.005995 |

The pilot is a small software demonstration, not an interpolation accuracy
guarantee. Larger grid convergence and error analysis remain necessary
before treating cached results as production ranking inputs. [Phase 7B](PHASE_7B_VERIFICATION.md) subsequently adds an explicitly experimental ranking interface and a larger grid screen. Phase 6A/B physical discrepancies
are not corrected by precomputation.

## Distribution and next work

Large generated artifacts are ignored under `data/polars/` and remain
local. Do not commit catalog-derived data or publish bundles unless the
underlying geometry source rights and solver distribution terms have been
reviewed. No generated SQLite files, gzip bundles or third-party geometry
are included in this change. The website remains a separate static companion;
its precomputed demonstration work is independent. UI integration, automatic dataset selection, production ranking use, desktop packaging and large catalog generation remain separate tasks. See the [Phase 7B report](PHASE_7B_VERIFICATION.md) for the new grid-resolution screen and experimental cache-only ranking.

Phase 7D adds [audit-backed deterministic shard plans, bounded resume and single-shard lookup](PHASE_7D_SHARDS.md). Shards retain the v1 SQLite and query contracts; no production grid or automatic multi-shard ranking is implied.
