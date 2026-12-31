# Verification and validation plan

Phase 3 verified the NeuralFoil wrapper in software; see [Phase 3 verification](PHASE_3_VERIFICATION.md). Phase 4 added analytical and published standard-atmosphere reference checks; see [Phase 4 verification](PHASE_4_VERIFICATION.md). Phase 5 tests deterministic target matching, fixed utility scoring and coverage/exclusions; see [Phase 5 verification](PHASE_5_VERIFICATION.md). Phase 6A adds a limited comparison against measured NACA 0012 lift and drag; the predeclared screen failed. See [Phase 6A initial experimental comparison](PHASE_6_VERIFICATION.md). Phase 6B extends this with two local-only UIUC cambered-section datasets, a geometry/transition sensitivity diagnostic, and a limited drag-ordering comparison; see [Phase 6B verification](PHASE_6B_VERIFICATION.md). Solver and ranking validity are not established. This plan defines evidence required before future engineering claims. Software verification (correctly implementing a specification) is distinct from validation (adequacy against physical evidence).

## Required test areas

- **Analytical NACA geometry:** compare selected, documented analytic definitions; test coordinate ordering, normalization, trailing-edge convention, invalid parameters, and geometry hashes.
- **Atmosphere:** compare against cited standard-atmosphere cases across a declared domain; test units, boundaries, and unsupported altitudes.
- **Reynolds and Mach:** use dimensional/reference cases with documented fluid properties and characteristic length; test zero/negative inputs and unit conversions.
- **Interpolation:** verify exact nodes, interior behavior, monotonic/range handling as appropriate, missing values, dataset coverage, and explicit rejection outside supported ranges.
- **NeuralFoil/XFOIL:** record exact software/model version, geometry, operating conditions, transition and compressibility assumptions; compare only overlapping supported cases and capture convergence/status. Agreement is not itself validation.
- **Published experimental data:** preserve publication/source, geometry, conditions, uncertainty, and license. Define tolerances before comparison and report discrepancies and applicability.
- **Ranking:** test deterministic output, hard-constraint exclusions, tie-breaking, missing coverage, weight normalization, and explanation consistency using reviewed synthetic fixtures (not invented aerodynamic coefficients).
- **Desktop UI/engine contract:** execute shared versioned fixtures through the UI-to-Python interface and verify serialization, units, status/error propagation, and project compatibility. Engineering calculations remain in Python; do not implement a second calculation path in the UI.
- **Invalid inputs and unsupported conditions:** cover type/range errors, incomplete metadata, invalid geometry, out-of-envelope operating points, solver failure, and data gaps. Fail explicitly; do not return success-shaped defaults.
- **Confidence and convergence:** define evidence and calibration before exposing confidence; test that failed or unconverged solver results cannot be mistaken for valid predictions.

## Test evidence requirements

Each reference case must include units, expected value/source, conditions, applicable range, tolerance rationale, and attribution/license metadata. Keep minimal redistributable fixtures in version control. Link larger data bundles by immutable version and checksum only after permission is established.

Review tests whenever an algorithm, dependency/model version, schema, dataset, or supported range changes. Publish what was tested and what remains unknown. Do not call a result experimentally validated without relevant, documented comparison evidence.
