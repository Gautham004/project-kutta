# Verification

No engineering verification results are claimed in Phase 1. `benchmarks/neuralfoil_benchmark.py` reproduces the Phase 3 wrapper benchmark; see [Phase 3 verification](../docs/PHASE_3_VERIFICATION.md).

Add reviewed fixtures under `fixtures/` and documented, sourced expected values under `reference_cases/`; include units, provenance, tolerances, operating ranges, and license/attribution information. Tests must distinguish software verification from validation against physical measurements.

Run `python verification/benchmarks/ladson_validation.py --output ladson-report.json` from the repository root with the optional solver to reproduce Phase 6A's initial experimental comparison. The pinned data are measured, predictions are separate, and a complete run is not necessarily a passing screen. See the [Phase 6A report](../docs/PHASE_6_VERIFICATION.md) for criteria, results and limitations.
