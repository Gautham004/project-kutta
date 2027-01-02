# Phase 7E — Experimental adaptive-grid and compact-storage assessment

## Decision

**Do not switch production ranking or generate the full polar catalog.**
The adaptive selection method below reduces node counts for some
geometries, but training passes do not reliably generalize. The fine
uniform Phase 7B grid also fails on one new geometry. Preserve the live
solver default, the v1 dataset/lookup contracts and the Phase 7D bounded
whole-geometry shard workflow.

The stronger storage lead is a **lossless logical-node encoding
prototype**: in this run it preserved all 147,420 fine-grid node payloads,
their geometry/condition keys, manifest and node digest while reducing
uncompressed file bytes by about 72.6%. It is deliberately **not** a
supported database or query format. Implementing a versioned compact
reader/writer and proving exact lookup, integrity, resource limits and
migration compatibility is separate future work.

Physical validity is still **NOT_ESTABLISHED**. All aerodynamic numbers in
this study are predictions from the same NeuralFoil surrogate, not wind
tunnel or flight measurements.

## Reproduce

2027-01-01, Python 3.12.16, NeuralFoil 0.4.10 large, adapter 1,
NumPy 2.6.0. Use a new local directory with sufficient disk space.
No new dependencies or remote data.

```sh
python -m pip install -e "./engine[aero,dev]"
python verification/benchmarks/adaptive_grid.py \
  --directory data/polars/adaptive-study > data/polars/adaptive-report.json
python verification/benchmarks/compact_polar.py \
  --source-directory data/polars/adaptive-study \
  --directory data/polars/compact-study > data/polars/compact-report.json
```

Use `--smoke` on the adaptive benchmark for 0012 only (CI software
exercise, not the full study). The JSON report contains the precise
grids, solver metadata, per-geometry selection attempts, sampled
conditions/statuses/errors, coverage, checksums, counts and file sizes.
Generated datasets, reports and compact research files remain local;
never publish them as engineering-validated data.

## Fixed experimental design

Original Phase 7B six analytical NACA shapes (0009, 0012, 2412, 4412,
6409, 6421), plus 0018, 1410, 2315, 3610, 5218, 6724 from the broader
four-digit design space. Closed trailing edge, 201 cosine stations per
surface; Ncrit 9, free upper/lower transition. These are 12 shapes from
**one** analytical family, not a representative independent sample of
all airfoil families. No catalog-wide conclusions.

Conditions and the provisional criteria are unchanged from Phase 7B:
alpha -4° to 12°, Re 100k to 6M, Mach 0 to 0.2. Base grid 17 × 6 × 3
knots; finest grid 65 × 21 × 9 = 12,285 nodes per geometry. Use independent
refinement factors (1, 2, 4) on alpha, logarithmic Re, and Mach, giving 27
nested rectangular candidates. Construct the fine axes first, then
subsample exactly nested knots. Candidate order is ascending node count,
then lexicographic division tuple. This is anisotropic **per-geometry
resolution selection**, not a cell-adaptive/quadtree/octree or a new
interpolation method.

Selection uses only the earlier Phase 7B initial sample fractions
(0.37, 0.41, 0.63) inside each base cell: 160 off-grid queries per shape.
One geometry/solver-bound in-memory study cache reuses exact predictions
across nested candidates, including failed results. Batches, finest grid
node count and probe counts are bounded. Choose the smallest candidate
passing the following per-geometry training criteria; if none passes,
return NO_TRAINING_PASS and no selected grid.

- Maximum absolute Cl difference ≤ 0.015, Cd ≤ 0.0005, Cm ≤ 0.005.
- Capture ≥ 90% of direct SUCCESS queries, with at least one joint success.
- Zero interpolated EXACT/INTERPOLATED successes where direct is not SUCCESS.

The selection is frozen before evaluating held-out references. Two fixed
new off-grid query sets (0.17, 0.83, 0.47) and (0.91, 0.19, 0.29)
contain 160 probes each per shape. Require the same screen independently
on each. No post-holdout reselection/tuning was done.

Additionally find all adjacent fine-grid alpha knots at the same Re and
Mach where statuses switch between SUCCESS and LOW_CONFIDENCE. Choose up
to 24 transitions per shape, evenly across the deterministic ordered list;
sample at 0.23 and 0.77 of the alpha interval. These 420 focused queries
were generated after freezing selection, from node statuses, not direct
probe outcomes. For this deliberately boundary-focused set report capture
and all coefficient errors; the **guard screen** requires zero false
accepts and zero coefficient tolerance exceedances, but no minimum
capture (conservative refusal is intentional). The ordinary 90% screen
is also shown for transparency. No sampled transition means NO_CASES,
not proof of smooth confidence. A general held-out pass without those
cases is labeled SAMPLED_PASS_NO_BOUNDARY_CASES. The fine baseline is
assessed on holdout independently of whether it passes the training screen.

For selected and fine grids use the original v1 dataset builder/reader.
At every training and held-out query compare the memory interpolation
status and Cl/Cd/Cm to the actual verified SQLite lookup exactly.
The study cache replays checked solver results with original identity;
serialization never calls the solver again for an already evaluated
condition. No extrapolation, interpolation across non-SUCCESS nodes,
confidence interpolation, or live fallback.

## Recorded adaptive results

| NACA | Selected divisions (alpha, Re, Mach) | Nodes | Selected holdout | Fine holdout |
| --- | --- | ---: | --- | --- |
| 0009 | 2, 4, 2 | 3,465 | PASS | PASS |
| 0012 | 1, 4, 4 | 3,213 | PASS | PASS |
| 2412 | 2, 2, 1 | 1,089 | FAIL | PASS (no boundary cases) |
| 4412 | 4, 4, 4 | 12,285 | PASS | PASS |
| 6409 | 4, 2, 1 | 2,145 | FAIL | PASS |
| 6421 | None | — | NO_TRAINING_PASS | PASS |
| 0018 | 2, 2, 1 | 1,089 | FAIL | PASS (no boundary cases) |
| 1410 | 4, 4, 2 | 6,825 | PASS | PASS |
| 2315 | 1, 4, 1 | 1,071 | PASS (no boundary cases) | PASS (no boundary cases) |
| 3610 | 2, 4, 2 | 3,465 | PASS | PASS |
| 5218 | 2, 4, 1 | 2,079 | FAIL | PASS |
| 6724 | 2, 4, 2 | 3,465 | FAIL | FAIL |

Six of 12 selected grids pass both regular holdouts plus the additional
boundary guard (one of those six had no sampled boundary cases).
Eleven training passes; five of those failed held-out screening and
6421 never passed training. The fine baseline passes the held-out
screens for 11/12, **not** the entire study: 6421 and 5218 failed the
fine training screen, and 6724 failed holdout B (88.4% capture, Cd
maximum error 0.000508108, above 0.0005). No production grid is qualified.

- 3,840 regular held-out comparisons across all 12 geometries; 420
  additional boundary queries. Selected 6409 had one false accept
  in the focused boundary challenge despite zero on regular holdout.
  The fine grid refused every focused query, including 212 direct
  SUCCESS conditions: zero false accepts, but zero capture there.
- Selected grids' maximum regular holdout errors across the selected
  11 geometries: Cl 0.033775, Cd 0.000712714, Cm 0.0059583.
  These exceed the unchanged tolerances.
- For six sampled-pass selections only, 30,324 vs 73,710 fine nodes
  (58.86% fewer), SQLite 29,171,712 vs 71,798,784 bytes (59.37%
  lower), gzip 2,343,038 vs 5,642,137 bytes (58.47% lower).
  This is a **subset** comparison, not expected savings for the catalog.
  Their search requested 46,094 unique grid nodes plus 960 training
  probes; storage savings are not equal to generation-cost savings.
- For all 12 shapes the selection requested 81,516 unique grid nodes
  plus 1,920 training queries (including failed searches). The full
  experiment also completed every fine reference and holdout; total
  153,600 distinct requested solver conditions. No blanket generation
  speedup is claimed. Observed run time ~87 s, environment-dependent.

The failed screens are a useful negative result. Do not lower criteria,
implicitly skip rejected candidates, retune against held-out data, or
plug the selected grids into mission ranking. Different grids per
geometry also require explicit future multi-shard dataset selection and
a sweep-knot policy.

## Lossless storage research (independent of grid selection)

The compact prototype separates repeated per-node non-output metadata
(status, reason, warnings, preprocessing) into a deduplicated table,
stores the output object as canonical JSON text, and maps repeated
geometry IDs to small integer keys. It retains the identical manifest.
No coefficient rounding, quantization, precision reduction or omitted
failure nodes. No claim of byte-identical SQLite files: **logical node
identity** is the criterion.

The research application ID is distinct from Kutta's production polar v1
ID, so the existing reader rejects it. After writing, verify SQLite
quick_check and foreign keys, reconstruct every sorted logical row,
compare the full canonical payload and key to the verified source,
recompute the original node SHA-256 and match the manifest/count.
Source files remain read-only; no overwrite/clobber. Generic deterministic
gzip measures cold-storage transport but is not a supported compact
unpack/lookup command.

All 12 separate fine-grid v1 files (including the failed aerodynamic
screens) were converted and checked:

| Measurement | Original v1 | Compact research prototype |
| --- | ---: | ---: |
| Nodes preserved | 147,420 | 147,420 |
| SQLite bytes | 149,557,248 | 41,005,056 |
| Gzip bytes | 11,559,244 | 9,884,632 |
| Original logical node digest | Preserved | Preserved |

Uncompressed reduction **72.58%**; compressed reduction **14.49%**.
This is not a guarantee for other solvers, geometries or grid envelopes.
The prototype measures encoding size and exact reconstruction, not
random-access latency, crash recovery, hostile-file robustness or
deployment compatibility. Do not route production lookups to it.

## Next phase

Prefer a versioned lossless compact polar format/reader over adaptive
production grids at this stage. Compare query latency and verification
cost, strict schema/resource bounds, old-format compatibility and
shard/resume integration; require exact payload/evidence parity.
Continue broader grid/transition/near-boundary and independent
experimental validation work before any mass generation or production
cached ranking claims. No website, desktop UI, ranking, solver or
distribution changes in this phase.

Full local regression suite: **471 passed** (solver installed);
Ruff lint/format checks passed. GitHub Python 3.11 CI is a separate gate.
