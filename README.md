# Project Kutta

**From mission to airfoil.**

Project Kutta is a mission-driven aerodynamic engineering toolkit designed to help engineers, students, researchers, and aircraft designers discover, evaluate, and compare airfoils against real mission requirements.

Rather than manually searching through hundreds of airfoils and comparing individual performance curves, Kutta aims to automate the preliminary trade-study process: define the mission, establish constraints, evaluate candidates, and generate a transparent, reproducible shortlist.

The project takes its name from the **Kutta condition**, a fundamental concept in aerodynamics and circulation theory.

> **Development status:** Early development. An interactive frontend prototype and demonstration ranking engine exist. The production Python engine, expanded airfoil library, and downloadable desktop application are planned or under development. No production solver validation or public desktop release is claimed.

## Why Kutta?

Selecting an airfoil is rarely a matter of finding the highest lift-to-drag ratio. The best candidate depends on the flight envelope, operating Reynolds number, lift requirements, pitching moment, geometric constraints, transition assumptions, and mission priorities.

Kutta is intended to reduce the repetitive work involved in comparing these competing requirements while keeping the engineering decisions visible to the user.

The goal is not to replace aerodynamic judgment, but to make the preliminary selection process more efficient, accessible, and reproducible.

## Two ways to use Kutta

Kutta is designed around a free, local-first architecture.

### Kutta Web

A lightweight browser-based application for preliminary airfoil discovery and education. It will use precomputed, versioned aerodynamic datasets and browser-side calculations rather than requiring a continuously running analysis server.

### Kutta Desktop

A downloadable engineering application that will run Python-based aerodynamic analyses on the user's computer. It will extend the web experience with on-demand solver execution, custom geometry, detailed studies, and interactive engineering visualization.

| Planned capability | Web | Desktop |
|---|---|---|
| Fully guided and semi-guided mission setup | Yes | Yes |
| Engineering mode | Supported dataset range | Extended solver controls |
| Mission templates and constraint filtering | Yes | Yes |
| Airfoil discovery and multi-objective ranking | Yes | Yes |
| Searchable airfoil library | Yes | Yes |
| Performance plots and comparison | Yes | Yes |
| Pareto analysis and sensitivity studies | Limited to stored data | Extended |
| Interactive learning tools | Yes | Yes |
| Basic geometry and airflow preview | Yes | Yes |
| Full aerodynamic workbench | No | Yes |
| Custom airfoil analysis | Geometry preview | Yes |
| Live NeuralFoil and XFOIL analyses | No | Yes |
| Independent spanwise section selection | No | Yes |
| Project import and export | Yes | Yes |
| Offline operation | Limited | Yes |

All listed production capabilities are targets, not a claim that they have already shipped.

## Engineering workflow

1. **Define the mission** — Specify the aircraft type, flight conditions, geometric constraints, and primary performance objectives.
2. **Establish operating points** — Calculate or enter Reynolds number, Mach number, and section lift targets for the relevant mission phases.
3. **Filter candidates** — Eliminate airfoils that fail mandatory geometric or aerodynamic requirements.
4. **Evaluate performance** — Retrieve supported precomputed polars in Web, or generate new predictions locally in Desktop.
5. **Rank airfoils** — Apply configurable multi-objective scoring and report trade-offs, rejected candidates, and prediction limitations.
6. **Compare and refine** — Examine performance curves, adjust priorities, and evaluate candidate sensitivity.
7. **Export the study** — Retain the mission inputs, scoring assumptions, geometry, solver settings, and dataset versions.

### Analysis modes

- **Fully Guided:** An adaptive questionnaire designed for users who are new to aerodynamic design.
- **Semi-Guided:** Simplified inputs and suggested assumptions for users with a basic understanding of their aircraft.
- **Engineering:** Direct control over operating conditions, geometric limits, solver settings, and objective weights.

Guided mode is intended to use deterministic rules rather than a paid language-model API.

## Analysis methodology

Kutta's planned ranking engine separates **mandatory constraints** from **weighted preferences**. Candidates that fail hard constraints are not simply assigned a low score; they are excluded with an explanation. Remaining candidates are compared using normalized performance metrics and configurable mission-phase weights.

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
    G --> W[Kutta Web: browser ranking and comparison]
    L --> A[Kutta Desktop: local SQLite library]
    A --> E[Python mission and aerodynamic engine]
    E --> S[NeuralFoil / XFOIL]
    S --> R[Workbench and ranked results]
    W <--> F[Shared versioned project format]
    R <--> F
```

### Technology stack

| Layer | Planned technology |
|---|---|
| Shared frontend | React, TypeScript, Tailwind CSS, shadcn/ui |
| Engineering engine | Python, NumPy, SciPy |
| Web analysis | TypeScript, static versioned datasets |
| Desktop shell | pywebview |
| Local database | SQLite |
| Aerodynamic solvers | NeuralFoil and XFOIL |
| Visualization | Three.js and Canvas |
| Verification | Pytest and frontend tests |
| Distribution | Static website and GitHub Releases |

The web and desktop implementations will share data definitions, project schemas, scoring specifications, and verification fixtures. Equivalent calculations must be checked for agreement when given the same inputs and data.

No paid AI API, hosted database, or persistent compute server is planned for the initial release.

## Development roadmap

- [ ] Establish repository structure and development environment.
- [ ] Build the validated airfoil geometry library.
- [ ] Integrate NeuralFoil and batch polar generation.
- [ ] Implement mission calculations and multi-objective ranking in Python.
- [ ] Establish solver and ranking verification tests.
- [ ] Generate versioned precomputed datasets for the browser.
- [ ] Implement browser ranking and deterministic guided mode.
- [ ] Integrate the existing frontend and release Kutta Web.
- [ ] Package the desktop application and local project storage.
- [ ] Implement live NeuralFoil and XFOIL analysis.
- [ ] Build the full Workbench and independent Wing Sections workflows.
- [ ] Complete initial engineering validation and release Kutta Desktop.

Future work may include finite-wing aerodynamic analysis, optimization, expanded experimental data, and additional aerodynamic solvers.

## Installation and usage

The Python package currently provides only a version/environment diagnostic; engineering calculations, the frontend source, desktop packaging, and public releases are not present in this repository yet. See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) for verified development setup. Public installers and web deployment links will be added when releases are available.

The initial desktop release is planned for Windows, with other operating systems to be considered after platform-specific packaging and testing.

## Validation and limitations

Kutta is intended for **preliminary engineering analysis and educational use**. It is not flight-certified design software and must not be used as the sole basis for safety-critical engineering decisions.

- Predicted coefficients are not equivalent to wind-tunnel measurements.
- Solver validity, convergence, surface transition, and Reynolds and Mach number limits must be respected.
- Illustrative airflow animations are not CFD solutions unless explicitly identified as solver-derived.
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
