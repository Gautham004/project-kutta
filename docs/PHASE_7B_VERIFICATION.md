# Phase 7B — Grid-resolution screen and experimental cached ranking

## Decision and scope

The initial Phase 7A grid was only a storage/lookup pilot. This work measures
the additional error and coverage loss from approximation of **the same
live NeuralFoil surrogate**, not the error versus real wind-tunnel data.
Phase 6 physical validity remains **NOT_ESTABLISHED**. No production grid
has been qualified and the default ranking provider remains the live solver.

The finest tested grid passed both aggregate sampled coefficient screens,
but one geometry missed the coverage criterion and cached ranking rejected a
section that live ranking accepted. Consequently it is a promising starting
point for further local investigation, not a recommended universal grid.
Cached ranking is available only as an explicit experimental option.

## Reproduce

From the repository root with the optional solver installed:

```sh
python -m pip install -e "./engine[aero,dev]"
python verification/benchmarks/grid_resolution.py --directory data/polars/grid-study \
  > grid-study-report.json
```

Use an empty directory, sufficient local disk space and do not commit generated
SQLite/gzip files or large reports. The JSON contains the criteria, every
query and its two statuses, errors where both predictions are usable,
coverage by geometry and query set, common-support errors, dataset IDs,
compressed checksums and the full representative ranking comparison.
The development run used Python 3.12.16, NeuralFoil 0.4.10 large,
adapter 1, NumPy 2.6.0. Timing/byte measurements are environment-specific.

## Fixed test design

Six analytical NACA four-digit sections: 0009, 0012, 2412, 4412, 6409,
6421 (closed trailing edge, 201 cosine-spaced points per surface).
Ncrit 9, free upper/lower transition. Same extent as Phase 7A:
alpha -4 to 12 degrees, Re 100k to 6M, Mach 0 to 0.2. The coarse
Re axis is 100k, 200k, 500k, 1M, 3M, 6M. Refine each original interval
uniformly for alpha and Mach, and uniformly in natural-log Re.

| Grid | Alpha step (deg) | Re levels | Mach levels | Nodes/section |
| --- | ---: | ---: | ---: | ---: |
| Coarse | 1 | 6 | 3 | 306 |
| Medium | 0.5 | 11 | 5 | 1,815 |
| Fine | 0.25 | 21 | 9 | 12,285 |

One asymmetric interior sample per original grid cell, for each geometry:
160 per geometry and 960 per set. Fractions along alpha/log-Re/Mach were
(0.37, 0.41, 0.63), fixed before the initial run. A second challenge set
(0.83, 0.73, 0.17) was fixed after the initial run, before evaluating those
queries. All samples are off the knots of all three grids. Both sets used
identical provisional software thresholds, declared before the first run:

- Max absolute Cl difference <= 0.015, Cd <= 0.0005, Cm <= 0.005.
- Capture at least 90% of SUCCESS direct queries; joint successes divided by
  direct successes. At least one joint success is required.
- No cached success where the direct solver reports a non-SUCCESS status.
- Assess each set separately and together; additionally report per-geometry
  results and shared-support errors. Aggregate pass is not a per-geometry
  pass, a physical tolerance, or an interpolation error guarantee.

## Recorded results

A second full generation reproduced all three dataset IDs. Six sections
were generated per grid. Of the 1,920 independent off-grid sample conditions,
1,771 direct calls were SUCCESS and 149 were LOW_CONFIDENCE. Neither
the query sample nor the solver is an independent experiment.

| Grid | Nodes | Successful nodes | Low confidence | Joint successes | Capture of direct successes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Coarse | 1,836 | 1,639 | 197 | 1,622 | 91.59% |
| Medium | 10,890 | 9,867 | 1,023 | 1,693 | 95.60% |
| Fine | 73,710 | 67,067 | 6,643 | 1,723 | 97.29% |

No false accepts on these two sample sets, for any of the three grids.
The fine grid still conservatively refused 48 direct SUCCESS queries,
31 of them from NACA 6421. That geometry captured only 236/267 (88.39%)
direct successes, missing the per-geometry coverage diagnostic target.

| Grid | Max abs Cl | Max abs Cd | Max abs Cm | Initial / challenge |
| --- | ---: | ---: | ---: | --- |
| Coarse | 0.095831 | 0.0029671 | 0.015393 | FAIL / FAIL |
| Medium | 0.033896 | 0.0018608 | 0.005944 | FAIL / FAIL |
| Fine | 0.014956 | 0.0003745 | 0.002760 | PASS / PASS |

On the **same** 1,620 jointly usable points across all levels, mean absolute
differences also declined with refinement:

| Grid | Mean abs Cl | Mean abs Cd | Mean abs Cm |
| --- | ---: | ---: | ---: |
| Coarse | 0.0060654 | 0.00031568 | 0.0010653 |
| Medium | 0.0016696 | 0.00007434 | 0.0003069 |
| Fine | 0.0004054 | 0.00001772 | 0.0000757 |

The fine grid's largest sampled Cl error is close to the provisional limit.
Sampling does not rule out larger errors or false accepts elsewhere, including
narrow confidence gaps, transition regions, or different airfoil families.

### Storage and scaling

| Grid | SQLite bytes | Gzip bytes | Build/verify seconds |
| --- | ---: | ---: | ---: |
| Coarse | 1,957,888 | 158,433 | 1.41 |
| Medium | 11,206,656 | 864,382 | 5.71 |
| Fine | 76,283,904 | 5,691,202 | 42.54 |

Fine grid: 40.15 times as many points per section as coarse. A **linear
size projection** for 1,000 sections at that same fine resolution is
12,285,000 nodes, roughly 12.7 GB uncompressed / 0.95 GB compressed,
not a measured 1,000-section run. Compression will vary by geometry and
metadata. Phase 7A limits files to 200,000 nodes and 256 MiB; at most
16 fine-grid sections fit the node cap, so at least 63 shards would be
required for 1,000, possibly more under the byte limit. Sharding, selection,
adaptive resolution and full catalog generation are not implemented here.
Do not precompute the entire catalog yet.

Dataset IDs, coarse/medium/fine respectively:

- `e7fa0b5545c31c72f276ddd6e5641dae5d17d6816642c2efde885a17c4be58da`
- `b93bbe58b97e156b4a999ef002c5cf017c3b47497166ace7e63f8a5aac080715`
- `111365151c31a483756960f242fc6a79f86baa1c87646174da4c745d7c1aea85`

Gzip SHA-256, in the same order:

- `52d451d53eba57dae9ed586a96eeb86609e4d065605e5badd358e1b0d6264720`
- `9edc04eb4dcc58e1741d34c44a6992d89077cb0c2199313b9efd7588bb04bc10`
- `26ff3db44716017e6f1c2f0552e0774f2fe0935b0d9161db037786a657650e90`

## Mission comparison

The existing illustrative 12 kg UAV mission and ranking policy were used
unchanged except alpha sweep step matched each grid (for **both** live and
cached providers at that level). The same six analytical candidates were
compared. Four were live-eligible at each level, three cached-eligible;
NACA 6409 was omitted by the cache because some required surrounding nodes
were not SUCCESS (Loiter at medium and fine; all phases at coarse).
Live and cached rankings agreed on the relative order of the three common
eligible airfoils (three pairs at each resolution):

| Fine grid | Live score | Cached score |
| --- | ---: | ---: |
| NACA 2412 | 75.1654 | 75.1550 |
| NACA 0012 | 71.7763 | 71.7587 |
| NACA 4412 | 70.0434 | 70.0069 |
| NACA 6409 | 55.9946 | Rejected |

Both providers rejected NACA 0009 because of Loiter low-confidence/coverage
issues, and NACA 6421 because its thickness exceeds the policy maximum.
Largest common-eligible absolute score difference: 0.74976, 0.08916,
0.03645 points, coarse to fine respectively. Ranking preserves hard
constraints, but a cached prediction close to a constraint/score boundary
can still differ from a live result. One illustrative mission cannot establish
ranking robustness or accuracy. No physical validation is claimed.

## Explicit offline cached ranking interface

The existing default remains `kutta rank evaluate ... --model large`.
Opt in using **one** verified, locally generated dataset:

```sh
kutta rank evaluate verification/fixtures/mission-example-v1.json \
  verification/fixtures/ranking-policy-example-v1.json \
  --naca 0012 2412 \
  --experimental-dataset data/polars/grid-study/grid-1.sqlite3
```

The example uses the coarse dataset because the existing policy sweep is 1
degree. To use the fine dataset, create a policy with alpha_step_deg 0.25.
The sweep must visit every stored alpha knot within its selected range to
avoid skipping a missing node or a reversal of the sampled lift curve.

This is a cache-only provider: no live solver installation needed, no
silent fallback, no cross-dataset mixing and no extrapolation. Geometry
ID **and** ordered-contour SHA-256 must match. Scope and fixed transition
settings must match the verified manifest. Only successful corners contribute.
An allow-low-confidence or minimum-confidence policy is rejected explicitly
rather than pretending a corner-confidence bound is point confidence.
Exact nodes preserve original output values; interpolated confidence and
transition location remain null. Solver warnings and node evidence are retained;
rejected branches include required corner status evidence.

The ranking report v1 has an optional `cached_dataset` object in this new
experimental mode (dataset ID, node hash, source solver, grid, status and
mode). Existing live reports are unchanged; strict consumers of the previous
v1 schema must update the schema before consuming experimental reports.
Each cached point identifies the cache provider and original solver, exact
or interpolated query status, contributing conditions/weights and source.
Checksums ensure content consistency, not publisher authenticity. Never
trust unknown data on the basis of a checksum alone.

## Next work

Audit and populate the **geometry** catalog from permitted local sources,
including the outstanding UIUC rejections, provenance, roles, geometry
quality and duplicate aliases. The geometry catalog and predicted polar
datasets are separate. Catalog import can proceed before polar grid qualification.
Before mass generation or production cached ranking, characterize more
families, near-boundary/low-confidence behavior, transition settings, mission
sensitivity, independent experimental validity and storage/query design;
investigate compact node encoding, adaptive grids and safe dataset shards.
Do not relax low-confidence rules just to obtain more results. No website,
desktop UI, solver change or generated third-party data included here.
