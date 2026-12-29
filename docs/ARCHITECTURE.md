# Architecture

## Boundaries

Project Kutta is planned as one repository with shared domain contracts, a browser-first Web environment, and a local-compute Desktop environment. Engineering calculations and data validation belong in testable domain modules, not presentation code. The current repository contains only the Python package foundation; frontend, desktop shell, database, solvers, and shared schemas are not implemented.

```text
Mission/project schemas and verification fixtures
        |                                  |
Kutta Web (static React/TypeScript)   Kutta Desktop (same frontend)
browser calculations + stored data       pywebview + local Python engine
precomputed polars + local storage         local SQLite + live solver tasks
```

## Web execution

Web should build to static files for ordinary static hosting. Mission calculations, hard-constraint filtering, supported-range interpolation, and ranking run in the browser against versioned precomputed aerodynamic data. Persist user work locally in the browser and export/import versioned project files. No persistent compute server, paid backend, mandatory account, API key, or cloud database is required.

Interpolation is only valid inside documented data coverage. The web client must make missing coverage explicit rather than silently extrapolating or substituting fabricated values.

## Desktop execution

Desktop should package the same frontend in pywebview and expose a narrow, versioned interface to a local Python engineering engine. The engine owns local calculations and SQLite persistence. Long-running analyses execute as cancellable background tasks with observable progress and explicit convergence/status metadata. Solver processes and user projects remain on the user's computer; future packaging initially targets Windows.

## Shared contracts and calculations

Web and Desktop must share versioned mission/project schemas, stable airfoil identifiers, geometry definitions, dataset versions, objective definitions, scoring conventions, and verification fixtures. Avoid maintaining a second frontend. Cross-engine tests will feed identical inputs and datasets to Python and TypeScript and check agreed tolerances and behavior.

Internal physical quantities use SI units. Angles of attack use degrees in user-facing/project interchange fields and radians only at numerical API boundaries, with conversion explicit. Airfoil coordinates are normalized x/c and y/c. Two-dimensional section coefficients remain explicitly separate from aircraft-level coefficients.

Future aerodynamic result records should include airfoil ID and geometry hash/version; Reynolds number, Mach number and compressibility treatment; angle of attack; transition assumptions; solver/version; confidence if available; convergence/validity status; source; and predicted/experimental classification.

## Data pipeline and project portability

Ingestion preserves source records and legal provenance before normalization, geometry validation, duplicate detection, stable identity assignment, and dataset generation. Dataset bundles carry schema and dataset versions, units, source/license records, generation recipe, and checksums. Projects refer to compatible identifiers/versions and embed user inputs and analysis assumptions so they can be exchanged without relying on a hosted service.

Small, licensed verification fixtures may live in Git. Large generated datasets should be distributed separately through documented versioned archives/releases if needed; no automated publishing is configured.

## Future solvers and deployment

NeuralFoil is a planned local prediction dependency, not a conversational AI service. XFOIL integration is planned later and must respect its licensing and local installation constraints. Solver adapters will report unsupported conditions and non-convergence explicitly; they must never fabricate successful results.

The website can be hosted as static assets. Desktop builds can be distributed as manually produced GitHub Releases after licensing and packaging checks. This foundation configures neither deployments nor releases.
