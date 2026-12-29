# Roadmap

Each phase is a separate scope. A phase is complete only when its acceptance checks are met and limitations are documented. No later phase should be assumed implemented because it appears below.

## Phase 1 — Repository and development environment
- [x] Establish repository layout, package metadata, CI, templates, and development guidance.
- [x] Add an import/diagnostic smoke test.
- [ ] Resolve the repository's GPL-2.0 license text versus the intended GPLv3 policy.
- Acceptance: documented setup works in a clean Python 3.11 environment; lint, format, tests, and CI pass; no application or aerodynamic results are implied.

## Phase 2 — Airfoil geometry database
- [ ] Define geometry record and stable ID/version rules.
- [ ] Implement coordinate parsing, normalization, geometry checks, and duplicate detection.
- [ ] Acquire only permitted source records and preserve provenance.
- Acceptance: sourced test fixtures cover valid and invalid geometry; every ingested record has license/source metadata and reproducible identity.

## Phase 3 — NeuralFoil integration
- [ ] Evaluate supported Python/runtime versions, model limits, and license.
- [ ] Implement an explicit solver adapter and status-rich result schema.
- [ ] Test input validation, operating limits, convergence/status, and repeatability.
- Acceptance: predictions identify model/version, geometry, conditions, limitations, and predicted-data classification; no unsupported extrapolation.

## Phase 4 — Mission calculator
- [ ] Define mission phases and operating-point inputs with SI units.
- [ ] Implement atmosphere, Reynolds, Mach, and local section target calculations.
- [ ] Keep aircraft and 2D section coefficients distinct.
- Acceptance: analytical/reference cases, invalid inputs, units, and domain limits are tested and documented.

## Phase 5 — Multi-objective ranking
- [ ] Define hard constraints separately from preferences.
- [ ] Specify metric normalization, weights, missing-data policy, tie-breaking, and explanations.
- [ ] Add deterministic ranking and candidate comparison.
- Acceptance: reproducible ranking fixtures include rejected candidates and explain score/coverage effects without presenting a universal airfoil score.

## Phase 6 — Engineering verification and validation
- [ ] Assemble sourced analytical and published experimental reference cases.
- [ ] Define tolerances, applicability, uncertainty, and review requirements.
- [ ] Compare predictions to evidence without conflating verification and validation.
- Acceptance: reports identify data provenance, method, operating envelope, discrepancies, and limitations; no validation claim exceeds evidence.

## Phase 7 — Precomputed Web dataset
- [ ] Define versioned export schema and supported analysis envelope.
- [ ] Build deterministic generation, compression, checksums, and coverage metadata.
- [ ] Document separate distribution for large data bundles.
- Acceptance: Web can identify source/version/range and refuses unsupported interpolation; no generated results are fabricated.

## Phase 8 — Guided mode and frontend integration
- [ ] Import the existing prototype and record its dependencies/licenses.
- [ ] Define deterministic guided questionnaire rules and shared TypeScript schemas.
- [ ] Connect mission inputs to browser calculations and errors/limitations.
- Acceptance: existing prototype functionality is preserved; no language-model API or paid service is required.

## Phase 9 — Kutta Web release
- [ ] Complete searchable library, filtering, comparison, visualization, import/export, and education flows.
- [ ] Test static hosting, browser storage, accessibility, and dataset compatibility.
- [ ] Publish user-facing limitations and data provenance.
- Acceptance: production build works without an application backend and has reviewed browser compatibility and engineering disclosures.

## Phase 10 — Desktop packaging
- [ ] Integrate shared frontend with pywebview and local Python interface.
- [ ] Implement local project storage and versioned SQLite migrations.
- [ ] Prototype Windows packaging and offline operation.
- Acceptance: install/uninstall, data persistence, import/export, and local-only behavior are tested on supported Windows.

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

## Phase 14 — Desktop release
- [ ] Complete platform packaging, signing/distribution decisions, and user documentation.
- [ ] Review dependency and solver licenses and offline behavior.
- [ ] Publish manually after explicit release approval.
- Acceptance: supported platforms and limitations are clear; reproducible release artifacts and verification evidence are available.

## Future — Finite-wing analysis and optimization
- [ ] Define a separate validated finite-wing method and required inputs.
- [ ] Establish reference cases before presenting predictions.
- [ ] Add constrained optimization only after verification and reproducibility requirements are met.
- Acceptance: distinct from 2D section ranking, with published method, applicability, and validation evidence.
