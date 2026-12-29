# Project Kutta

**From mission to airfoil.**

Project Kutta is a mission-driven aerodynamic engineering toolkit designed to help engineers, students, researchers, and aircraft designers discover, evaluate, and compare airfoils against real mission requirements.

Rather than manually searching through hundreds of airfoils and comparing individual performance curves, Kutta aims to automate the preliminary trade-study process: define the mission, establish constraints, evaluate candidates, and generate a transparent, reproducible shortlist.

The project takes its name from the **Kutta condition**, a fundamental concept in aerodynamics and circulation theory.

> **Development status:** Early development. The repository currently contains no frontend prototype or engineering engine. The production Python engine and desktop engineering application are planned. Desktop packaging and Windows-specific testing are deferred until the project owner has access to their computer. No production solver validation or public desktop release is claimed.

## Why Kutta?

Selecting an airfoil is rarely a matter of finding the highest lift-to-drag ratio. The best candidate depends on the flight envelope, operating Reynolds number, lift requirements, pitching moment, geometric constraints, transition assumptions, and mission priorities.

Kutta is intended to reduce the repetitive work involved in comparing these competing requirements while keeping the engineering decisions visible to the user.

The goal is not to replace aerodynamic judgment, but to make the preliminary selection process more efficient, accessible, and reproducible.

## Project website and desktop application

Kutta is designed around a free, local-first architecture. The website is informational and educational; it does not perform engineering calculations.

### Project website

The website will contain precomputed demonstrations, tutorials, the Learn section, documentation, and desktop download links. Demonstrations are fixed, precomputed examples; the website will not provide mission setup, airfoil search/ranking, project calculations, database operations, or simulations.

### Kutta Desktop

A downloadable engineering application that will run all engineering calculations, airfoil ranking, database operations, and simulations locally on the user's computer. Planned capabilities include mission setup, custom geometry, solver execution, detailed studies, and interactive engineering visualization.

| Planned capability | Website | Desktop |
|---|---|---|
| Precomputed demonstrations, tutorials, Learn content, and documentation | Yes | Not applicable |
| Desktop download links | Yes | Not applicable |
| Mission setup and engineering inputs | No | Yes |
| Engineering calculations and constraint filtering | No | Yes |
| Airfoil database operations, search, and ranking | No | Yes |
| Performance evaluation, comparison, and project operations | No | Yes |
| Pareto and sensitivity studies | No | Yes |
| Geometry analysis and simulations | No | Yes |
| Live NeuralFoil and XFOIL analyses | No | Planned |
| Independent spanwise section selection | No | Planned |
| Offline engineering operation | No | Planned |

All listed production capabilities are targets, not a claim that they have already shipped.

## Planned desktop engineering workflow

1. **Define the mission** — Specify aircraft type, flight conditions, geometric constraints, and objectives.
2. **Establish operating points** — Calculate or enter Reynolds number, Mach number, and section lift targets.
3. **Filter candidates** — Eliminate airfoils that fail mandatory geometric or aerodynamic requirements.
4. **Evaluate performance** — Run local analyses or use supported precomputed data within the desktop application.
5. **Rank airfoils** — Apply configurable multi-objective scoring and report trade-offs, rejected candidates, and limitations.
6. **Compare and refine** — Examine performance, adjust priorities, and evaluate sensitivity.
7. **Export the study** — Retain mission inputs, scoring assumptions, geometry, solver settings, and dataset versions.

### Analysis modes

- **Fully Guided:** An adaptive questionnaire designed for users who are new to aerodynamic design.
- **Semi-Guided:** Simplified inputs and suggested assumptions for users with a basic understanding of their aircraft.
- **Engineering:** Direct control over operating conditions, geometric limits, solver settings, and objective weights.

Guided mode in the desktop application is intended to use deterministic rules rather than a paid language-model API.

## Analysis methodology

The desktop application's planned ranking engine separates **mandatory constraints** from **weighted preferences**. Candidates that fail hard constraints are not simply assigned a low score; they are excluded with an explanation. Remaining candidates are compared using normalized performance metrics and configurable mission-phase weights.

Potential metrics include:

- Section lift and drag coefficients
- Section pitching moment coefficient
- Lift-to-drag ratio at relevant operating points
- Estimated maximum section lift where supported
- Thickness, camber, and their chordwise positions
- Predicted performance across mission phases
- Data coverage and model confidence

Ranking scores are relative to the selected mission, candidate set, scoring method, and data availability. They are not universal measures of airfoil quality.

## Data and aerodynamic methods

The initial library will prioritize traceable airfoil coordinates and will expand as source permissions, data quality, and validation allow.

| Source or tool | Intended role |
|---|---|
| [UIUC Airfoil Coordinates Database](https://m-selig.ae.illinois.edu/ads.html) | Airfoil geometry |
| [AirfoilTools](https://airfoiltools.com/) | Additional source references and eligible datasets |
| Analytical NACA definitions | Standard geometry generation and verification |
| Published wind-tunnel studies | Experimental validation |
| [NeuralFoil](https://github.com/peterdsharpe/NeuralFoil) | Rapid aerodynamic prediction |
| [XFOIL](https://web.mit.edu/drela/Public/web/xfoil/) | Local section analysis and prediction comparison |

Source records will retain attribution, geometry provenance, analysis conditions, and dataset versions. External data will only be redistributed where permitted. Predicted and measured aerodynamic data will be clearly distinguished.

## Planned architecture

```mermaid
flowchart TD
    D[Source datasets and geometry] --> P[Python ingestion and validation]
    P --> L[Versioned airfoil library]
    L --> G[Local batch aerodynamic predictions]
    L --> A[Kutta Desktop: local airfoil database]
    A --> E[Python mission and aerodynamic engine]
    E --> S[NeuralFoil / XFOIL]
    S --> R[Desktop workbench and ranked results]
    R <--> F[Shared versioned project format]
```

The project website is separate from the engineering execution path. It presents curated precomputed demonstrations and educational/documentation content, with download links to the desktop application; it does not consume engineering datasets to calculate or rank results.

### Technology stack

| Layer | Planned technology |
|---|---|
| Desktop application UI | React, TypeScript, Tailwind CSS, shadcn-compatible components |
| Desktop engineering engine | Python, NumPy, SciPy |
| Desktop shell | pywebview |
| Local database | SQLite |
| Aerodynamic solvers | NeuralFoil and XFOIL |
| Visualization | Three.js and Canvas |
| Verification | Pytest and desktop UI tests |
| Website and distribution | Static informational site and manually published GitHub Releases |

The desktop UI and Python engine will share versioned data definitions, project schemas, scoring specifications, and verification fixtures. Engineering calculations, ranking, database operations, and simulations run in the local Python engine. The website is not a second implementation of that engine.

No paid AI API, hosted database, or persistent compute server is planned.

## Development roadmap

- [ ] Establish repository structure and development environment.
- [x] Build the Phase 2A local airfoil database and validated coordinate foundation.
- [ ] Integrate NeuralFoil and batch polar generation.
- [ ] Implement mission calculations and multi-objective ranking in Python.
- [ ] Establish solver and ranking verification tests.
- [ ] Generate versioned local datasets for the desktop application and precomputed website demonstrations.
- [ ] Implement desktop ranking and deterministic guided mode.
- [ ] Publish the informational project website with demonstrations, tutorials, Learn content, documentation, and download links.
- [ ] Integrate the existing desktop UI prototype, if available, and local project storage.
- [ ] Defer desktop packaging and Windows-specific testing until the project owner has access to their computer.
- [ ] Implement live NeuralFoil and XFOIL analysis.
- [ ] Build the full Workbench and independent Wing Sections workflows.
- [ ] Complete initial engineering validation and release Kutta Desktop after packaging/testing can be performed.

Future work may include finite-wing aerodynamic analysis, optimization, expanded experimental data, and additional aerodynamic solvers.

## Installation and usage

The Python package provides a version/environment diagnostic and Phase 2A local airfoil coordinate database tools; aerodynamic predictions, the desktop UI source, desktop packaging, and public releases are not present yet. See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) for verified development setup and [`docs/airfoil-database.md`](docs/airfoil-database.md) for local geometry commands.

Desktop packaging and Windows-specific testing are deferred until the project owner has access to their computer. No platform-specific packaging or test instructions are currently available.

## Validation and limitations

Kutta is intended for **preliminary engineering analysis and educational use**. It is not flight-certified design software and must not be used as the sole basis for safety-critical engineering decisions.

- Predicted coefficients are not equivalent to wind-tunnel measurements.
- Solver validity, convergence, surface transition, and Reynolds and Mach number limits must be respected.
- Website demonstrations are precomputed illustrations/examples and are not live engineering calculations; illustrative airflow is not CFD unless explicitly identified as solver-derived.
- Independent section rankings do not establish whole-wing performance, induced drag, stability, structural integrity, or airworthiness.
- Results should be independently verified using appropriate analysis and physical testing before use in real aircraft designs.

Verification and validation reports will be published as the project develops.

## Contributing

Feedback, bug reports, aerodynamic validation cases, and feature suggestions are welcome through GitHub Issues.

Contributions should document assumptions, preserve data provenance, include relevant tests, and respect third-party source and license requirements.

## License

The repository currently contains the GNU General Public License, version 2 text in [`LICENSE`](LICENSE). Confirm the project's intended license policy before changing or distributing under a different version.

Third-party software, datasets, and other assets remain subject to their respective licenses and redistribution terms; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

---

**Project Kutta — From mission to airfoil.**
