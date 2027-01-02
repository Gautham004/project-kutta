# Phase 7D — Bounded, resumable local polar shards

## Decision and scope

Phase 7C's geometry catalog and the Phase 7A polar store are separate.
Phase 7B did **not** establish a production grid: the fine grid passed
aggregate same-solver screens but missed one per-geometry coverage target
and changed eligibility in the illustrative ranking mission. Independent
physical validity is still **NOT_ESTABLISHED**. This phase addresses the
generation/storage workflow, not that open engineering question.

Use whole-geometry shards of the existing verified SQLite v1 format.
Each geometry has its entire alpha/log-Re/Mach grid in exactly one shard;
there is no cross-file interpolation, automatic solver fallback, or mixing
of fixed transition settings. Ranking continues to use its existing live
default and explicit single-file experimental cache option; this new
shard lookup is not wired into ranking. No website changes.

## Planning and execution

Install the optional solver locally and choose a small, explicit grid.
The following commands create a local analytical catalog and plan; the
starter profile is 42 sections. The grid below is a **software pilot**, not
a qualified engineering grid. All files stay under ignored local paths.

```sh
python -m pip install -e "./engine[aero,dev]"
mkdir -p data/polars/shard-pilot
kutta airfoil --db data/polars/shard-pilot/catalog.sqlite3 generate-naca-family --profile starter
kutta dataset plan-shards --db data/polars/shard-pilot/catalog.sqlite3 \
  --all-ready --output data/polars/shard-pilot/plan.json \
  --alpha-min -4 --alpha-max 12 --alpha-step 1 \
  --reynolds 100000 200000 500000 1000000 3000000 6000000 \
  --mach 0 0.1 0.2 --shard-nodes 3000 --total-node-budget 15000
kutta dataset inspect-shards data/polars/shard-pilot/plan.json \
  --directory data/polars/shard-pilot
kutta dataset build-shards data/polars/shard-pilot/plan.json \
  --db data/polars/shard-pilot/catalog.sqlite3 \
  --directory data/polars/shard-pilot --max-new-shards 1
# Repeat exactly the build command to resume one more shard.
kutta dataset inspect-shards data/polars/shard-pilot/plan.json \
  --directory data/polars/shard-pilot
```

Choose explicit `--airfoil-id 1 2 ...` instead of `--all-ready` to select
local catalog IDs. All IDs must pass a fresh Phase 7C audit; an empty
selection, duplicates or a not-ready geometry is rejected. All-ready
selects ready records only, so first inspect the catalog audit to understand
any excluded records. Planning and generation audit/read selected geometry
and provenance in the same read-only transaction. No database migration
or catalog changes are performed. Plan creation requires the chosen
solver to be available to pin its actual version and dependencies.
Inspection and lookup require neither catalog nor solver.

The version-1 plan stores the solver/capabilities, exact grid, transition
settings, selected geometry identity and source metadata, ordered contour
SHA-256, node budgets and a canonical SHA-256 plan ID. Selecting the same
records in a different order yields the same plan. Geometry is sorted by
canonical ID; each shard takes floor(shard_node_limit / nodes_per_geometry)
whole geometries, except the last may be smaller. Names derive from the
full plan ID and a five-digit 1-based index; plan JSON never supplies a
filesystem path to the reader. The plan is immutable and non-overwriting.

Resource limits:

- 25,000 nodes per shard by default; at most the existing 200,000-node
  per-file limit. A single geometry must fit entirely in that shard.
- 200,000 planned nodes by default; explicitly raise the plan budget if
  necessary, up to 20,000,000. At most 10,000 geometries, 32 MiB plan JSON.
- One newly generated shard per build call by default; explicit maximum
  between 1 and 64. Stop between shards; a build interrupted mid-shard must
  regenerate that shard. Previously published shards remain immutable.
- The existing 256 MiB SQLite dataset ceiling now also limits allocated
  SQLite pages during generation. Filesystem free space, transaction
  journals, temporary files, and compressed copies need additional space;
  this is not a total disk-space or runtime guarantee.

Each build re-audits the catalog and refuses changed selected identity,
provenance, contour, solver version/model/dependencies or capabilities.
Existing shards are fully verified before resuming, including all row and
manifest checks, then matched to the pinned geometry/grid/solver. A shard
with zero SUCCESS nodes can still be a **complete data file**, with
explicit failure records; complete does not mean aerodynamically usable.
A corrupt or mismatched existing shard halts generation without
overwriting it. Use inspect to identify it and explicitly move it aside
before re-running. No concurrent builders/writers are supported. An abrupt
process termination may leave an unpublished temporary file; inspect and
remove that file only after confirming no build is active.

Inspect returns versioned aggregate status/coverage, file sizes, all
shard IDs and checksums, and MISSING / VERIFIED / INVALID status.
Coverage is SUCCESS/stored nodes; planned-but-missing nodes are separately
reported and never silently counted as predictions. Incomplete but
otherwise healthy inspect/build commands return 0 (progress, not
completion); invalid shards cause exit 2. Full inspection/resume scans
existing shards and has work proportional to their stored nodes.

Lookup requires a full geometry ID from the plan, reads only the unique
matching shard, verifies that file, then delegates the existing
Phase 7A interpolation and result schema. Query does not require every
other shard to exist. Missing/wrong/invalid target shard or unknown
geometry is an explicit exit-2 error; invalid/unsupported query conditions
and non-SUCCESS corners retain the original query status and exit 2.

```sh
kutta dataset lookup-shards data/polars/shard-pilot/plan.json \
  --directory data/polars/shard-pilot --geometry-id <full-geometry-id> \
  --alpha 2.5 --reynolds 300000 --mach 0.05
```

For cold storage/transport, use the existing verified deterministic
`kutta dataset compress` and `unpack` for each shard separately, retaining
the plan and each compressed SHA-256. Restore using the exact filename
reported by inspect. Compressed shards are **not** directly queryable,
and publishing a compressed copy does not delete the original. Keep only
authorized local copies; redistribution permission is not determined.
This phase deliberately avoids lossy coefficient encodings or changing the
v1 node/manifest contract. Sharding bounds verification/recovery of one
file; it does not by itself reduce total uncompressed storage.

## Actual local verification

2027-01-01, Python 3.12.16, NeuralFoil 0.4.10 large (adapter 1),
NumPy 2.6.0. Reproduce with a new directory:

```sh
python verification/benchmarks/shard_benchmark.py --directory data/polars/shard-benchmark
```

Same six analytical sections as Phase 7B (0009, 0012, 2412, 4412,
6409, 6421); medium grid 33 alpha × 11 Re × 5 Mach = 1,815 nodes per
geometry. Populate/audit, build one two-geometry shard, resume with two
more, compare to a monolithic build using identical catalog records and
solver settings. Compare all sorted node keys and canonical payloads
(not just numeric coefficients), and twelve exact/interpolated query
reports excluding each file's dataset ID. Compress all files separately.

| Measurement | Observed |
|---|---:|
| Shards generated | 3 |
| Identical stored node payloads | 10,890 / 10,890 |
| Identical lookup reports | 12 / 12 |
| SUCCESS / LOW_CONFIDENCE | 9,867 / 1,023 |
| First shard file SHA-256 unchanged on resume | Yes |
| Single SQLite bytes | 11,206,656 |
| Sharded SQLite bytes | 11,231,232 |
| Single gzip bytes | 864,366 |
| Sharded gzip bytes | 870,053 |
| Single build/verify time | 3.96 s |
| Sharded two-call build/verify time | 5.78 s |

Sharded compression reduced stored transport bytes by ~92.25% relative
to the three SQLite files; sharding added ~0.22% SQLite and ~0.66% gzip
overhead compared with the single file. Timing is environment-dependent.
Checks compare the same solver and grid, not flight or wind tunnel data.
The medium grid failed Phase 7B's accuracy screen; this is a software
equivalence benchmark, not a qualification.

A separate local **planning-only** exercise regenerated the 703-section
expanded analytical catalog. Phase 7B fine grid (65 × 21 × 9) requested
8,636,355 nodes with the explicitly raised 9,000,000-node budget; the
25,000-node shard limit yielded 352 whole-geometry shards, all reported
MISSING, zero generated nodes, 462,355-byte plan. This is not a claim
that those geometries have valid polar coverage. A linear projection
from Phase 7B's six-section fine-grid storage suggests approximately
8.9 GB SQLite / 0.67 GB gzip, before possible overhead or variation in
payload sizes. Do not precompute that catalog until the grid,
confidence/accuracy and applicability have been qualified.

## Remaining work

Investigate compact lossless encoding or adaptive-grid error control
against broader independent off-grid and near-confidence-boundary cases;
establish per-geometry/range qualification and experimental evidence,
then make a storage-versus-accuracy decision before mass generation.
Add a desktop scheduler, cancellation/progress and indexed multi-shard
ranking only after that review. Neither large-scale polar population
nor Windows packaging is completed here.

Generated catalogs, plans, datasets and compressed artifacts were not
committed. Third-party geometry acquisition/distribution remains deferred.

Full local regression suite: **458 passed** (solver installed, explicit
local source path); Ruff lint/format and diff checks passed. GitHub
Python 3.11 CI is the separate merge gate.

[Phase 7E](PHASE_7E_GRID_STORAGE.md) subsequently investigated mixed axis resolutions and lossless metadata deduplication. Neither a production grid nor a supported compact format is qualified yet.
