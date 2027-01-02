# Changelog

Notable changes to Project Kutta are documented here.

## Unreleased

- Established the initial repository and Python development foundation.
- Documented the desktop-first architecture and content-only project website.
- Added Phase 2A local airfoil coordinate parsing, geometry validation, versioned SQLite storage, provenance retention, and CLI commands.
- Added Phase 2B local DAT, directory, and safe in-memory ZIP ingestion with per-file outcomes, durable import sessions, dry-run validation, reports, statistics, and dataset manifests.
- Added deterministic analytical NACA four-digit geometry generation with configurable point count, spacing, and trailing-edge convention.
- Added schema version 3 provenance fields and import-session tables, plus an external source registry that keeps unverified remote acquisition disabled.
- Corrected NACA surface coordinates to use local camber-line normal offsets, updated parsing/normalization to preserve distinct normal-offset edge coordinates, and advanced generator provenance to version 2.
- Unified dry-run and persisted source identity through a shared source-fingerprint function, and bounded ZIP entry count, central-directory allocation, per-member size, and aggregate uncompressed size.
- Added Phase 2C ordered contour normalization and schema 4 recovery of legacy geometry.
- Added checksum-versioned local UIUC archive import and recorded real catalog validation results; no third-party data bundled.
- Added Phase 3 section aerodynamics: a solver interface, an optional NeuralFoil 0.4 adapter, a versioned result schema, sweeps, and the `kutta aero` commands.
- Added checks for operating limits, contour status, and NeuralFoil's shape-fit deviation, with explicit failure statuses.
- Changed the `kutta` diagnostic text, which now reports section aerodynamics separately from unimplemented mission analysis and ranking.
- Rebuilt the static website in the original interface design: landing scene, two fixed demonstrations, interactive Learn section, desktop tutorial, and release page. The stored studies use analytical NACA sections, the NeuralFoil adapter, and the design's grading method, run offline. Replaced the previous geometry-art script with the generators in `website/scripts/`.
- Added Phase 4 deterministic mission conditions, versioned JSON input, standard and specified atmosphere, Reynolds/Mach and dynamic pressure, separate aircraft/section lift targets, solver limits screening, and `kutta mission` CLI. Added reference fixtures and tests; fixed the module entry point to return command exit codes.
- Expanded the Learn section into 78 interactive lessons in seven categories, from flow fundamentals to supersonic flow and CFD, with animations, equations, knowledge checks, references, a glossary, search and local progress. Lessons are TOML files built into static pages. The formulas are tested against NACA Report 1135 and other reference cases.
- Added Phase 5 local multi-objective candidate ranking with mission-specific target-lift matching, solver-range and coverage screening, separately defined hard constraints and preferences, fixed utility anchors, normalized metric/phase weights, detailed explanations and rejection evidence, versioned JSON, and the `kutta rank` CLI. Website demonstrations remain unchanged.
- Added Phase 6A checksum-pinned NASA TM 4074 NACA 0012 experimental data and reproducible local lift/drag comparison with fixed scope, error thresholds, coverage, per-series metrics, and explicit incomplete/failure states. The initial screen failed on lift; physical validity is not established.
- Added Phase 6B local-only checksum-pinned UIUC low-Re cambered-section comparison, bounded drag-only ranking sensitivity, and NACA 0012 one-factor geometry/transition diagnostics. Independent experimental screens failed; no change to the solver or ranking defaults.
- Added Phase 7A immutable indexed local predicted polar datasets with versioned manifests/query reports, checksum verification, complete coverage and status metadata, guarded alpha/log-Re/Mach interpolation, deterministic gzip transport and local CLI. Recorded the analytical 42-section pilot; website and ranking engine unchanged.
- Added Phase 7B three-resolution same-solver interpolation screen and explicit experimental cache-only ranking, with geometry/contour checks, sweep-knot coverage, dataset/corner evidence and no solver fallback. Finest grid passed both aggregate sample sets but coverage and eligibility discrepancies remain; no production grid selected.
- Added Phase 7D checksum-pinned, audit-backed local shard planning, bounded resumable generation, per-shard verification and guarded lookup; recorded exact same-solver equivalence and storage measurements. No production grid, mass generation or ranking changes.
- Added the Phase 8A desktop UI prototype in `frontend/`: eight light-mode workspaces in React and TypeScript that replay recorded, labeled engine output. It makes no calculations and is not connected to the engine. Added the proposed UI-to-engine interface, a recorder script, tests and a separate check workflow. Engine, schemas, and website unchanged.
