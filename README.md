
# Project Kutta

**From mission to airfoil.**

I'm developing Project Kutta to simplify airfoil selection and preliminary aerodynamic analysis for engineers, researchers, students, and aircraft designers.

Having worked on aircraft design and aerodynamics, I've experienced how time-consuming it can be to search through hundreds of airfoils, compare performance curves, and determine which sections best meet a particular mission's requirements.

With Kutta, I want to automate much of that process while giving users full control over their engineering decisions, assumptions, and design priorities.

I named the project after the **Kutta condition**, a fundamental concept in aerodynamics and circulation theory.

> **Development status:** Currently in early development. The Python engine supports local airfoil geometry imports, bulk ingestion, and analytical NACA four-digit geometry. External coordinate dataset permissions have not yet been verified, so no third-party airfoil geometry is bundled or automatically downloaded. The small experimental fixture is separately attributed. An optional NeuralFoil adapter predicts two-dimensional section coefficients locally. Initial limited comparisons against measured NACA 0012, 2414 and 2415 lift and drag failed the predeclared screens; physical validity is not established. Phase 4 calculates atmospheric and mission operating conditions, aircraft lift requirements, and explicitly supplied or derived section lift targets. Phase 5 adds deterministic local mission-specific section ranking using explicit constraints, weights and target-lift matching. Phase 7A adds immutable local predicted polar datasets with verified compression and bounded interpolation. Phase 7B compares grid resolution and adds optional experimental cache-only ranking; the live solver remains the default. XFOIL, full mission performance analysis, the desktop interface, and public releases are still in development.

## Why Kutta?

Selecting an airfoil involves much more than finding the highest lift-to-drag ratio.

Reynolds number, flight conditions, lift requirements, pitching moment, airfoil thickness, surface transition, and mission priorities all influence the selection process.

My goal is to bring these considerations together into a single engineering workflow, reducing the time spent searching for and comparing individual airfoils.

I don't intend to replace engineering judgment. Instead, I want to provide a tool that makes preliminary aerodynamic trade studies faster, easier to understand, and more reproducible.

## Website and Desktop Application

I'm developing Kutta as a free, local-first desktop application alongside an informational and educational website.

### Project Website

I want visitors to explore Kutta without having to download anything.

The website will include:

- Interactive, precomputed example missions
- Airfoil selection demonstrations
- Aerodynamic learning resources
- Software tutorials
- Engineering methodology and documentation
- Validation reports
- Desktop application downloads

All demonstrations will use previously calculated results. No aerodynamic simulations or engineering calculations will run on the website.

### Kutta Desktop

I'm building the desktop application to handle all engineering calculations, database operations, aerodynamic predictions, and simulations locally.

This approach gives users greater control over their analyses without relying on cloud computing, subscriptions, or external APIs.

| Planned Feature | Website | Desktop |
|---|---|---|
| Precomputed demonstrations | Yes | Yes |
| Learning resources and tutorials | Yes | Planned |
| Mission analysis | No | Yes |
| Airfoil library | No | Yes |
| Airfoil ranking and filtering | No | Yes |
| Airfoil comparison | Demonstration | Yes |
| Sensitivity studies | No | Yes |
| NeuralFoil analysis | No | Yes |
| XFOIL analysis | No | Yes |
| Workbench | No | Yes |
| Wing section selection | No | Yes |
| Project storage and exports | No | Yes |
| Offline engineering analysis | No | Yes |

These are planned capabilities and do not represent currently released features.

## Engineering Workflow

I'm organizing the airfoil selection process into seven main steps:

1. **Define the mission:** Specify the aircraft, flight conditions, geometric requirements, and performance objectives.
2. **Establish operating conditions:** Calculate or enter Reynolds number, Mach number, and target section lift coefficients.
3. **Filter candidates:** Remove airfoils that fail mandatory requirements.
4. **Evaluate performance:** Run local aerodynamic analyses or use available performance data.
5. **Rank airfoils:** Apply configurable performance weights and evaluate engineering trade-offs.
6. **Compare and refine:** Compare candidates, adjust mission priorities, and study sensitivity.
7. **Export results:** Save the selected airfoils, analysis conditions, assumptions, and supporting data.

### Analysis Modes

I plan to offer three levels of mission analysis:

- **Fully Guided:** A step-by-step questionnaire for users who are new to aerodynamic design.
- **Semi-Guided:** Simplified engineering inputs with suggested assumptions that users can review and modify.
- **Engineering:** Direct control over flight conditions, geometric constraints, solver settings, and performance weights.

I'm using rule-based questionnaires rather than language-model APIs to keep guided analysis free, deterministic, and available offline.

## Analysis Methodology

I'm separating mandatory engineering constraints from weighted performance preferences.

Instead of assigning a low score to an airfoil that fails a mandatory requirement, I intend to exclude that candidate and explain why.

For the remaining candidates, I'll use normalized performance metrics and adjustable mission-specific weights to evaluate their suitability.

The planned metrics include:

- Section lift coefficient (\(C_l\))
- Section drag coefficient (\(C_d\))
- Section pitching moment coefficient (\(C_m\))
- Lift-to-drag ratio (\(L/D\))
- Estimated maximum section lift coefficient
- Airfoil thickness and camber
- Chordwise thickness and camber locations
- Performance across different mission phases
- Data availability and model confidence

I want every recommendation to include the reasoning behind its ranking, along with the relevant advantages, disadvantages, assumptions, and limitations.

There is no universally best airfoil. Rankings will depend on the selected mission, design constraints, operating conditions, and performance priorities.

## Airfoil Data and Aerodynamic Tools

I'm building a local airfoil library using traceable geometry data, analytical definitions, and published aerodynamic research.

| Source or Tool | Intended Use |
|---|---|
| [UIUC Airfoil Coordinates Database](https://m-selig.ae.illinois.edu/ads.html) | Candidate geometry source; acquisition and redistribution terms unverified |
| [AirfoilTools](https://airfoiltools.com/) | Candidate reference; automated access and redistribution terms unverified |
| Analytical NACA definitions | Local geometry generation using documented equations |
| Published wind-tunnel studies | Experimental validation |
| [NeuralFoil](https://github.com/peterdsharpe/NeuralFoil) | Rapid aerodynamic predictions |
| [XFOIL](https://web.mit.edu/drela/Public/web/xfoil/) | Local aerodynamic analysis and solver comparison |

I intend to preserve the original geometry, source information, attribution, analysis conditions, and dataset versions throughout the ingestion process.

I'll only redistribute external datasets where permitted and clearly distinguish predicted aerodynamic results from experimental measurements.

## Architecture

```mermaid
flowchart TD
    A[Airfoil Data Sources] --> B[Python Ingestion and Validation]
    B --> C[Local SQLite Airfoil Database]
    C --> D[Mission Analysis Engine]
    D --> E[NeuralFoil and XFOIL]
    E --> F[Ranking and Performance Analysis]
    F --> G[Desktop Workbench]
    G --> H[Project Storage and Exports]
    H --> I[Precomputed Website Demonstrations]
```

I'm keeping the engineering engine separate from the interface so that calculations can be tested, verified, and maintained independently.

All engineering operations will run through the local Python engine. I'll use the website to showcase completed analyses rather than maintain a second engineering engine.

### Technology Stack

| Component | Technology |
|---|---|
| Desktop Interface | React, TypeScript, Tailwind CSS, shadcn |
| Engineering Engine | Python, NumPy, SciPy |
| Desktop Shell | PyWebView |
| Local Database | SQLite |
| Aerodynamic Analysis | NeuralFoil, XFOIL |
| Visualization | Three.js, Canvas |
| Testing | Pytest |
| Distribution | GitHub Releases |
| Website Hosting | GitHub Pages |

I'm aiming to keep Project Kutta completely free to develop, distribute, and use, without paid APIs, hosted databases, or dedicated computation servers.

## Development Roadmap

- [x] Establish repository structure and development environment
- [x] Implement local airfoil database infrastructure
- [x] Implement airfoil coordinate parsing and geometry validation
- [x] Implement local bulk ingestion and analytical NACA geometry
- [x] Validate ingestion against the official UIUC coordinate archive
- [ ] Verify rights before redistributing external airfoil datasets
- [x] Integrate NeuralFoil
- [x] Implement mission operating-condition calculations (Phase 4)
- [x] Develop multi-objective airfoil ranking (Phase 5; software verification only)
- [ ] Establish engineering verification and validation cases (Phase 6A/B experimental comparisons completed; broader validation pending)
- [x] Implement local polar dataset generation, integrity checks and lookup (Phase 7A)
- [x] Compare grid resolution and implement explicitly experimental cached ranking (Phase 7B)
- [x] Populate and audit the analytical geometry catalog (Phase 7C)
- [x] Implement bounded, resumable local polar shards (Phase 7D; experimental)
- [x] Assess experimental anisotropic grids and lossless compact storage (Phase 7E; no production grid)
- [ ] Audit/populate the geometry catalog and qualify grid applicability before large-scale polar generation
- [ ] Integrate the desktop interface
- [ ] Implement guided analysis
- [ ] Develop airfoil library and comparison tools
- [ ] Integrate XFOIL
- [ ] Develop the aerodynamic Workbench
- [ ] Implement independent spanwise airfoil selection
- [ ] Complete desktop packaging and installation testing
- [ ] Release Kutta Desktop V1
- [ ] Publish the website, demonstrations, tutorials, and documentation

In the future, I'd like to explore finite-wing aerodynamic analysis, airfoil optimization, additional solvers, and expanded experimental datasets.

## Installation and Usage

Project Kutta is still in development and does not currently have a public desktop installer.

I've implemented the Python package, diagnostic CLI, local airfoil database, offline bulk coordinate imports, analytical NACA geometry generation, and a local UIUC coordinate archive importer. I tested the importer on the official archive without bundling its data. Refer to the following documents for setup, source status, and available commands:

- [Development Guide](docs/DEVELOPMENT.md)
- [Airfoil Database Documentation](docs/airfoil-database.md)
- [Airfoil Source Registry](docs/AIRFOIL_SOURCES.md)
- [NeuralFoil Integration](docs/NEURALFOIL_INTEGRATION.md)
- [Phase 3 Verification](docs/PHASE_3_VERIFICATION.md)
- [Mission Calculator (Phase 4)](docs/MISSION_CALCULATOR.md)
- [Ranking Engine (Phase 5)](docs/RANKING_ENGINE.md)
- [Initial experimental comparison (Phase 6A)](docs/PHASE_6_VERIFICATION.md)
- [Low-Reynolds-number experiment and sensitivity (Phase 6B)](docs/PHASE_6B_VERIFICATION.md)
- [Local polar datasets (Phase 7A)](docs/POLAR_DATASETS.md)
- [Grid-resolution screen and experimental cached ranking (Phase 7B)](docs/PHASE_7B_VERIFICATION.md)
- [Local catalog audit (Phase 7C)](docs/PHASE_7C_CATALOG.md)
- [Bounded local polar shards (Phase 7D)](docs/PHASE_7D_SHARDS.md)
- [Adaptive-grid and compact-storage assessment (Phase 7E)](docs/PHASE_7E_GRID_STORAGE.md)

I keep the aerodynamic solver optional. To install it and analyze a section:

```shell
python -m pip install --editable "./engine[aero]"
kutta aero analyze --naca 2412 --reynolds 1e6 --alpha 4
```

I limit these predictions to angles of attack within 20 degrees, Reynolds numbers from 100,000 to 100 million, and Mach numbers up to 0.3. Conditions outside those limits are rejected rather than extrapolated.

To calculate the operating conditions of a sample local mission (no solver required):

```shell
kutta mission calculate verification/fixtures/mission-example-v1.json
```

I plan to target Windows for the first desktop release and evaluate macOS and Linux support after platform-specific testing.

## Verification and Limitations

I'm developing Kutta for preliminary engineering analysis, aerodynamic trade studies, and education.

I recognize the importance of understanding where aerodynamic tools are reliable and where they fall short.

Some important limitations include:

- Predicted aerodynamic coefficients are not equivalent to experimental measurements.
- Solver results depend on operating conditions, convergence, transition assumptions, and model validity.
- Illustrative airflow visualizations do not represent CFD results unless explicitly identified.
- Independent airfoil section analysis does not establish whole-wing aerodynamic performance, aircraft stability, or structural integrity.
- Engineering results require independent verification before use in real aircraft designs.

I do not intend for Kutta to replace detailed CFD, wind-tunnel testing, structural analysis, or airworthiness evaluation.

I'll publish verification and validation reports as development progresses.

## Contributing

I welcome feedback, bug reports, feature suggestions, and aerodynamic validation cases.

If you're interested in contributing, feel free to open an issue or submit a pull request.

Please document engineering assumptions, preserve data provenance, include relevant tests, and respect third-party licensing requirements.

## License

I'm currently using the GNU General Public License v2.0, as provided in the [LICENSE](LICENSE) file. The final licensing policy is still under review.

Third-party software, datasets, and assets remain subject to their respective licensing requirements. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for additional information.

---

**Project Kutta | From mission to airfoil.**
