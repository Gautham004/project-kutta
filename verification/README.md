# Verification

No engineering verification results are claimed in Phase 1. `benchmarks/neuralfoil_benchmark.py` reproduces the Phase 3 wrapper benchmark; see [Phase 3 verification](../docs/PHASE_3_VERIFICATION.md).

Add reviewed fixtures under `fixtures/` and documented, sourced expected values under `reference_cases/`; include units, provenance, tolerances, operating ranges, and license/attribution information. Tests must distinguish software verification from validation against physical measurements.

Run `python verification/benchmarks/ladson_validation.py --output ladson-report.json` from the repository root with the optional solver to reproduce Phase 6A's initial experimental comparison. The pinned data are measured, predictions are separate, and a complete run is not necessarily a passing screen. See the [Phase 6A report](../docs/PHASE_6_VERIFICATION.md) for criteria, results and limitations.

Phase 6B adds `benchmarks/experimental_extension.py` for the user-supplied UIUC clean drag files and bundled NASA sensitivity cases. See the [Phase 6B report](../docs/PHASE_6B_VERIFICATION.md) for acquisition/checksums, limitations, reproduction and exit codes. The UIUC source files are not bundled or automatically downloaded.

Phase 7A adds `benchmarks/dataset_benchmark.py --directory <empty-directory>` for a 42-section local generation, gzip round trip and interpolation comparison against live NeuralFoil. See [the recorded pilot](../docs/POLAR_DATASETS.md). This is software verification, not physical validation.

Phase 7B adds `benchmarks/grid_resolution.py --directory <empty-directory>` for three nested grids, 1,920 independent off-grid query conditions and an illustrative mission ranking comparison. See [Phase 7B verification](../docs/PHASE_7B_VERIFICATION.md) for provisional screen criteria, reproduced identities, sampled failures and limitations. It checks interpolation against the same solver, not physical accuracy.

Phase 7D: `benchmarks/shard_benchmark.py --directory <new-local-directory>` compares every node payload and twelve query reports against one equivalent monolithic dataset, measures SQLite/gzip bytes, and checks resume preservation. Same-solver software verification only; see [Phase 7D report](../docs/PHASE_7D_SHARDS.md).

Phase 7E: `benchmarks/adaptive_grid.py --directory <new-local-directory>` screens per-geometry nested anisotropic grids using fixed training/held-out probes (and a focused confidence-boundary guard); `benchmarks/compact_polar.py --source-directory <study-directory> --directory <new-local-directory>` verifies a lossless research encoding against each fine-grid file. See the [Phase 7E report](../docs/PHASE_7E_GRID_STORAGE.md). No physical validity or production qualification is claimed.
