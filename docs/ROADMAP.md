# Roadmap

Each phase is a separate scope. A phase is complete only when its acceptance checks are met and limitations are documented. No later phase should be assumed implemented because it appears below.

## Phase 1 — Repository and development environment
- [x] Establish repository layout, package metadata, CI, templates, and development guidance.
- [x] Add an import/diagnostic smoke test.
- [ ] Resolve the repository's GPL-2.0 license text versus the intended GPLv3 policy.
- Acceptance: documented setup works in a clean Python 3.11 environment; lint, format, tests, and CI pass; no application or aerodynamic results are implied.

## Phase 2 — Airfoil geometry database
- [x] Define canonical geometry records and stable geometry IDs.
- [x] Implement user-supplied DAT parsing, normalization, geometry checks, and duplicate detection.
- [x] Preserve aliases, source-specific raw coordinates, and provenance in a versioned SQLite schema.
- [x] Add local import, search, listing, and inspection commands.
- [x] Add local bulk providers, analytical NACA generation, import sessions, and source registry.
- [x] Exercise local ingestion against the publicly offered UIUC coordinate ZIP.
- [ ] Verify third-party redistribution permission before shipping coordinate datasets.
- Acceptance: sourced test fixtures cover valid and invalid geometry; every ingested record has license/source metadata when supplied and reproducible identity. External data redistribution remains separately blocked pending verified permissions.

## Phase 2B — Airfoil data acquisition and bulk ingestion
- [x] Implement local DAT, directory, ZIP, analytical NACA, and future-provider contracts in the Python engine.
- [x] Add dry-run validation, per-file rejection reasons, duplicate/source preservation, import reports, and dataset manifests.
- [x] Record source metadata and session outcomes in a migrated SQLite schema.
- [x] Document UIUC, AirfoilTools, NASA NTRS, analytical NACA, and user-provided source status.
- [ ] Verify current external terms and acquire permitted external datasets; network access was unavailable during implementation.
- Acceptance: offline local ingestion, NACA geometry, migration, provenance, report, and regression tests pass. No external records are claimed as acquired. This phase implements acquisition infrastructure, not successful acquisition of third-party data.

## Phase 2C — Ordered geometry and real catalog validation
- [x] Preserve leading-edge contour order and separate topology from metric interpolation.
- [x] Safely recover existing derived contours in schema 4; flag unresolved legacy records.
- [x] Verify the official UIUC archive link and implement a local-only, checksum-versioned importer.
- [x] Validate and ingest the archive in an isolated local SQLite database; report rejected files, identity and repeat-import behavior.
- [ ] Review the remaining rejected coordinate files before claiming wider coverage.
- [ ] Verify archive and record-specific terms before any dataset redistribution.
- Acceptance: regression tests pass, catalog results are reproducible with the recorded archive SHA-256, and no third-party data is bundled. See [Phase 2C verification](PHASE_2C_VALIDATION.md).

## Phase 3 — NeuralFoil integration
- [x] Evaluate supported Python/runtime versions, model limits, and license.
- [x] Implement an explicit solver adapter and status-rich result schema.
- [x] Test input validation, operating limits, convergence/status, and repeatability.
- [ ] Resolve the CasADi and GPL-2.0-only license question before distributing a build that includes the solver.
- Acceptance: predictions identify model/version, geometry, conditions, limitations, and predicted-data classification; no unsupported extrapolation. See [NeuralFoil integration](NEURALFOIL_INTEGRATION.md) and [Phase 3 verification](PHASE_3_VERIFICATION.md). Physical validation remains in Phase 6.

## Phase 4 — Mission calculator
- [x] Define named mission phases and versioned operating-point inputs with SI units.
- [x] Implement atmosphere, Reynolds, Mach, and local section target calculations.
- [x] Keep aircraft and 2D section coefficients distinct.
- Acceptance: analytical/reference cases, invalid inputs, units, and domain limits are tested and documented. See [mission calculator](MISSION_CALCULATOR.md) and [Phase 4 verification](PHASE_4_VERIFICATION.md). No ranking or whole-aircraft performance calculation is implied.

## Phase 5 — Multi-objective ranking
- [x] Define hard constraints separately from preferences.
- [x] Specify metric normalization, weights, missing-data policy, tie-breaking, and explanations.
- [x] Add deterministic ranking and candidate comparison through local target-lift matching.
- Software verification: [Phase 5 methodology](RANKING_ENGINE.md) and [verification](PHASE_5_VERIFICATION.md). Physical validation, automated Pareto/sensitivity analysis, and UI integration are not part of Phase 5.
- Acceptance: reproducible ranking fixtures include rejected candidates and explain score/coverage effects without presenting a universal airfoil score.

## Phase 6 — Engineering verification and validation
- [x] Assemble analytical references and an initial sourced experimental case (NASA TM 4074).
- [x] Implement and execute a reproducible comparison with predeclared scope and screening thresholds. See [Phase 6A report](PHASE_6_VERIFICATION.md): screen failed on lift; physical validity not established.
- [x] Add two lower-Re cambered sections, investigate the initial geometry/transition sensitivity, and examine limited drag-only ordering against measurements. [Phase 6B report](PHASE_6B_VERIFICATION.md): both independent screens failed; two of nine drag preferences differed.
- [ ] Expand independent experiments across the intended envelope; verify measured geometry, uncertainty, and full mission-ranking robustness.
- [ ] Define tolerances, applicability, uncertainty, and review requirements.
- [ ] Compare predictions to evidence without conflating verification and validation.
- Acceptance: reports identify data provenance, method, operating envelope, discrepancies, and limitations; no validation claim exceeds evidence.

## Phase 7 — Local desktop datasets and website demonstrations
- [x] Define versioned local polar dataset and query schemas, explicit fixed transition settings and stored grid envelope.
- [x] Build deterministic local generation, compression, checksums, coverage and guarded interpolation; execute the 42-section pilot. See [Phase 7A polar datasets](POLAR_DATASETS.md).
- [x] Compare three nested grids against 1,920 same-solver off-grid queries and add explicitly experimental cache-only ranking, with guarded geometry/condition matching. See [Phase 7B report](PHASE_7B_VERIFICATION.md).
- [ ] Qualify a production grid and ranking applicability; the fine grid passed aggregate sampled screens but one section missed the coverage target and one mission candidate's eligibility differed.
- [x] Populate and audit the analytical local geometry catalog ([Phase 7C](PHASE_7C_CATALOG.md)); review outstanding UIUC rejections and provenance separately before redistribution.
- [x] Implement explicit bounded, resumable whole-geometry shard planning and generation; compare to equivalent single-file storage ([Phase 7D](PHASE_7D_SHARDS.md)).
- [x] Investigate per-geometry anisotropic grid selection and compact lossless storage ([Phase 7E](PHASE_7E_GRID_STORAGE.md)); adaptive holdouts failed for multiple shapes and compact encoding remains research-only.
- [ ] Implement and verify a supported compact polar format; broaden grid/coverage/accuracy and physical qualification before mass generation. Retain the live solver default.
- [ ] Prepare separately curated, precomputed website demonstrations with provenance and clear illustrative labeling.
- [x] Document local-only dataset generation and compressed transfer; actual distribution is deferred until source/solver rights and packaging are reviewed.
- Acceptance: Desktop identifies source/version/range and refuses unsupported interpolation; website demos are fixed precomputed content and do not calculate, rank, or access an engineering database.

## Phase 8 — Desktop guided mode and UI integration
- [ ] Import the existing desktop UI prototype, if available, and record its dependencies/licenses.
- [ ] Define deterministic guided questionnaire rules and versioned UI/engine contracts.
- [ ] Connect desktop mission inputs to Python calculations and explicit errors/limitations.
- Acceptance: the UI delegates engineering behavior to the local Python engine; no language-model API or paid service is required.

## Phase 9 — Project website
- [ ] Publish precomputed demonstrations, tutorials, the Learn section, documentation, and desktop download links.
- [ ] Test static hosting, accessibility, and links/content.
- [ ] Label demonstrations as fixed precomputed examples and publish applicable data provenance and limitations.
- Acceptance: the website contains no functional engineering application, browser-side engineering calculations, ranking, database operations, or simulations.

## Phase 10 — Desktop packaging (deferred)
- [ ] Wait until the project owner has access to their computer before beginning packaging or platform-specific testing.
- [ ] Integrate the desktop UI with pywebview and the local Python interface.
- [ ] Implement local project storage and versioned SQLite migrations.
- [ ] Test packaging, persistence, import/export, and offline operation on the owner's available platform.
- Acceptance: packaging and platform-specific behavior are tested on the owner's computer and documented. Do not claim Windows support or release readiness before Windows testing has actually been completed.

## Phase 11 — Live aerodynamic solvers
- [ ] Integrate local NeuralFoil and later XFOIL through explicit adapters.
- [ ] Add cancellable background tasks, progress, logs, status, and error handling.
- [ ] Verify solver licenses, availability, and supported conditions.
- Acceptance: no false success on failure; results contain complete metadata and reproducible settings.

## Phase 12 — Full Workbench
- [ ] Add advanced operating-condition and solver controls.
- [ ] Add detailed polar/results inspection and project reproducibility.
- [ ] Test large or long-running local analyses without blocking the interface.
- Acceptance: advanced workflows retain provenance, status, and range warnings; no unsupported analysis is represented as valid.

## Phase 13 — Wing Sections
- [ ] Define independent spanwise section inputs and geometry references.
- [ ] Visualize sections and compare local candidate choices.
- [ ] Clearly separate sectional analysis from finite-wing performance.
- Acceptance: output is labeled as section-level unless a separately verified finite-wing method is implemented.

## Phase 14 — Desktop release (after packaging access)
- [ ] Complete platform packaging, signing/distribution decisions, and user documentation.
- [ ] Review dependency and solver licenses and offline behavior.
- [ ] Publish manually after explicit release approval.
- Acceptance: supported platforms have been tested on available hardware; limitations, reproducible release artifacts, and verification evidence are available. This phase remains deferred until the project owner can perform packaging and platform-specific testing.

## Future — Finite-wing analysis and optimization
- [ ] Define a separate validated finite-wing method and required inputs.
- [ ] Establish reference cases before presenting predictions.
- [ ] Add constrained optimization only after verification and reproducibility requirements are met.
- Acceptance: distinct from 2D section ranking, with published method, applicability, and validation evidence.
