# Architecture

## Boundaries

Project Kutta is planned as one repository with a content-only project website and a local-compute Desktop engineering application. The website presents precomputed demonstrations, tutorials, Learn content, documentation, and download links. It does not execute engineering calculations. All engineering calculations, airfoil ranking, database operations, and simulations run in the desktop application. Engineering logic and data validation belong in testable Python domain modules, not presentation code. The repository contains the Python package foundation, the local airfoil geometry database, an optional NeuralFoil section solver, a mission operating-point calculator, and a local multi-objective section ranking engine. A desktop UI prototype in `frontend/` replays recorded engine output; it is not connected to the engine. The desktop shell, the UI-to-engine bridge, the XFOIL solver, and portable project schemas remain unimplemented.

```text
Project website                         Kutta Desktop
precomputed demos/content/downloads     React/TypeScript UI in pywebview
no engineering execution               local Python engine + SQLite
                                       local calculations and solver tasks
            Shared project schemas and verification fixtures
```

## Website

The website is a static content and distribution surface. It contains fixed precomputed demonstrations, tutorials, the Learn section, documentation, and desktop download links. Demo results are precomputed content, not outputs calculated interactively by website code. The website has no mission calculator, engineering ranking, airfoil database operations, project calculation, or simulation. No backend, account, API key, or cloud database is required.

## Desktop execution

The desktop application owns all engineering behavior. Its UI communicates through a narrow, versioned local interface with the Python engineering engine. The engine owns calculations, ranking, database operations, and simulations, with SQLite persistence. Long-running analyses execute as cancellable background tasks with observable progress and explicit convergence/status metadata. Solver processes and user projects remain on the user's computer.

Desktop packaging and Windows-specific testing are deferred until the project owner has access to their computer. Do not treat packaging or Windows support as available before that work is completed and verified.

## Shared contracts and calculations

Desktop UI and the Python engine must share versioned mission/project schemas, stable airfoil identifiers, geometry definitions, dataset versions, objective definitions, scoring conventions, and verification fixtures. Keep physical calculations in the Python engine; the UI presents inputs/results and does not reimplement engineering calculations. The prototype generates its TypeScript types from `/schemas` and reaches the engine only through the interface proposed in [Phase 8A](PHASE_8A_DESKTOP_UI.md). Test the local interface and shared schema behavior against common fixtures.

Internal physical quantities use SI units. Angles of attack use degrees in user-facing/project interchange fields and radians only at numerical API boundaries, with conversion explicit. Airfoil coordinates are normalized x/c and y/c. Two-dimensional section coefficients remain explicitly separate from aircraft-level coefficients.

Aerodynamic result records from `kutta_core.aero` carry a schema version. They include airfoil ID and geometry hash/version; Reynolds number, Mach number and compressibility treatment; angle of attack; transition assumptions; solver/version; confidence if available; convergence/validity status; source; and predicted/experimental classification.

The `kutta_core.mission` module evaluates versioned local mission inputs and returns SI operating conditions, separately labeled aircraft and section lift targets, per-phase status and warnings, and a Reynolds/Mach-only screen for the existing NeuralFoil limits. It does not run a solver. The input interchange contract is in `schemas/mission-v1.schema.json`; see [mission calculator](MISSION_CALCULATOR.md).

The `kutta_core.ranking` module composes mission results, candidate geometries, and the section solver contract with a versioned policy. It matches actual predicted local cl within tolerance and the sampled solver envelope, applies constraints per phase, and ranks complete candidates with explicit fixed utility anchors and weights. See [ranking engine](RANKING_ENGINE.md).

## Data pipeline and project portability

Ingestion runs through providers in the existing Python engine and preserves source records and legal provenance before Phase 2A normalization, geometry validation, duplicate detection, stable identity assignment, and manifest generation. Local DAT, directory, ZIP, and analytical NACA providers are implemented; ZIP entries are processed without extraction. Remote acquisition is disabled unless source-specific automation and redistribution permissions are verified. Dataset manifests carry schema and dataset versions, source/license records, import configuration, validation counts, and checksums. Projects refer to compatible identifiers/versions and embed user inputs and analysis assumptions so they can be exchanged without relying on a hosted service.

Small, licensed verification fixtures may live in Git. Large generated datasets should be distributed separately through documented versioned archives/releases if needed; no automated publishing is configured.

## Solver layer

`kutta_core.aero` separates validated geometry, operating conditions, and solver adapters. Adapters receive geometry objects and never open the database. The base class checks inputs and outputs, assigns a status to each point, and records solver identity, so that every adapter reports failures in the same way. Solver packages are optional and are imported only on use. See [NeuralFoil integration](NEURALFOIL_INTEGRATION.md).

## Future solvers and deployment

NeuralFoil is an optional local prediction dependency, not a conversational AI service. XFOIL integration is planned later and must respect its licensing and local installation constraints. Solver adapters will report unsupported conditions and non-convergence explicitly; they must never fabricate successful results.

The content-only website can be hosted as static assets. Desktop builds may be distributed through manually produced GitHub Releases after packaging and licensing checks and once packaging can be tested on the owner's computer. This foundation configures neither deployments nor releases.
