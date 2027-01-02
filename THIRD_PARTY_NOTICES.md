# Third-party notices and provenance

The project source license and the terms for third-party assets are separate. The repository currently contains a GNU General Public License, version 2 text in `LICENSE`; this notice does not change it. Confirm license policy before distributing the project or adding assets.

Before introducing a third-party component or data, record:

- Name, version, source URL, copyright/license notice, and any required attribution.
- Whether redistribution and modification are permitted, and applicable conditions.
- For datasets: original source record, geometry/data provenance, transformations, and dataset version.
- For software: license compatibility and any required notices for bundled binaries.
- For fonts, UI components, images, and visual assets: creator/source and terms.
- For external solvers: version, license, redistribution constraints, and invocation method.

Potential data sources identified for future evaluation include UIUC Airfoil Coordinates Database, AirfoilTools, analytical NACA definitions, published experimental studies, NASA technical reports, and user-provided coordinates. Public accessibility does not establish redistribution permission. No source has been downloaded or approved for redistribution in Phase 1.

Keep original Project Kutta source licensing distinct from each dependency, solver, dataset, and asset license. Do not make licensing assumptions based solely on a source being publicly accessible.

## Website assets

The static website bundles these third-party files. Reviewed on 2026-12-30.

| Asset | Source and version | License | Notes |
| --- | --- | --- | --- |
| Geist and Geist Mono variable fonts | [`geist` 1.10.0](https://github.com/vercel/geist-font), Vercel with basement.studio | SIL Open Font License 1.1 | Unmodified WOFF2 files, with the license text in `website/public/assets/fonts/OFL.txt` |
| GitHub mark | GitHub | GitHub trademark, [logo terms](https://github.com/logos) | Used only to link to this repository |

Everything else on the site is original: the page code, the landing scene, the aircraft and airfoil drawings, and the tutorial pictures, which are captures of the project's own interface design. Stored coefficients are NeuralFoil outputs for analytical NACA four-digit sections; the solver itself is not bundled.

Two assets of the earlier design were left out:

- **Spline viewer.** `@splinetool/viewer` 2.0.259 declares no license in its npm package, its script is about 4 MB, and the scene would load from an outside server. The landing scene is the project's own canvas drawing, with a still picture as the fallback.
- **UIUC-derived sections.** Redistribution of those coordinates is unverified, so the site draws only sections generated from the NACA equations.

## Optional solver dependencies (Phase 3)

Installing the `aero` extra downloads these packages from PyPI. Kutta does not bundle, modify, or redistribute them. Licenses were read from the installed package metadata on 2026-12-30.

| Package | Version tested | License | Used at run time |
| --- | --- | --- | --- |
| [NeuralFoil](https://github.com/peterdsharpe/NeuralFoil), Peter Sharpe | 0.4.10 | MIT, including packaged weights; no separate weight license found | Yes |
| [NumPy](https://numpy.org/) | 2.4.6 | BSD-3-Clause and other permissive terms | Yes |
| [AeroSandbox](https://github.com/peterdsharpe/AeroSandbox), Peter Sharpe | 4.6.2 | MIT | No, installed by NeuralFoil |
| [CasADi](https://web.casadi.org/) | 3.8.2 | LGPL-3.0-or-later; the wheel also contains libraries under other licenses, including EPL | No, installed by AeroSandbox |
| sortedcontainers | 2.4.0 | Apache-2.0 | No, installed by AeroSandbox |

SciPy, pandas, Matplotlib, seaborn, dill, tqdm, and their dependencies are also installed by AeroSandbox and are not used by Kutta.

### Open question: GPL-2.0-only

The project metadata says `GPL-2.0-only`. MIT and BSD code can be combined with it. The Free Software Foundation considers LGPL-3.0, Apache-2.0, and EPL incompatible with GPL-2.0-only when code is combined into one program.

Kutta calls a NeuralFoil function that loads neither CasADi nor sortedcontainers, and a test checks that CasADi and AeroSandbox stay unloaded. The question becomes relevant if a desktop build ships these packages. Options for the owner include leaving them out of the build, or changing the project license, for example to GPL-3.0-or-later. EPL would still need review in the second case. This note is not legal advice, and `LICENSE` has not been changed.

## Phase 4 development dependency

[`jsonschema`](https://github.com/python-jsonschema/jsonschema) 4.26.0 (MIT;
installed metadata) is a development-only dependency used to check the shared
mission JSON Schema and fixture. Its transitive validation dependencies are
not bundled. No new runtime package is required for the mission calculator.
The atmosphere reference fixture contains only a few published reference
constants from US Government technical reports, with source links and
permission notes in `verification/reference_cases/mission-atmosphere-v1.json`.

## Phase 6A experimental force data

`verification/reference_cases/ladson_naca0012_expdata.dat` is the unchanged
curated NACA 0012 force-data file from the Turbulence Modeling Resource:
[original file at the pinned commit](https://github.com/TMBWG/turbmodels/blob/20a39f549dbff988a6accc421ac84dafc4487695/NACA0012_validation/CLCD_Ladson_expdata.dat)
and [repository CC0-1.0 license](https://github.com/TMBWG/turbmodels/blob/20a39f549dbff988a6accc421ac84dafc4487695/LICENSE).
The original measurements are credited to Charles L. Ladson, NASA TM 4074
(1988); [NTRS record](https://ntrs.nasa.gov/citations/19880019495) identifies
the report as US Government work with public use permitted. Only the pinned
53-row measurement file is bundled, not any geometry, figures, or CFD grids.
SHA-256: `78cd2f6aa4968e80f44cbf6c96f699bd9c6e45681d958ec528a10cf72ed23357`.
The [Phase 6A report](docs/PHASE_6_VERIFICATION.md) documents the experimental
conditions, modeling assumptions, and limitations.

## Phase 6B UIUC experimental comparison (local-only)

Data produced under the **UIUC Low-Speed Airfoil Test program**: *Summary of
Low-Speed Airfoil Data*, Volume 2. [Official data page](https://m-selig.ae.illinois.edu/pd.html)
states that the source data may be used and redistributed subject to its
published conditions, including the GPL, copyright notice and LSAT Manifesto.
Kutta does not bundle the DRG files, any UIUC geometry, or generated reports
containing the source data. The two original DRG files were acquired locally
from matching pinned mirrors; the checksums and attribution are documented
in [Phase 6B verification](docs/PHASE_6B_VERIFICATION.md). Full source license
and required notices have not been assembled for redistribution. Keep local
files in ignored `data/raw/`. No new runtime dependencies.

## Desktop UI prototype (Phase 8A)

Versions and licenses were read from `frontend/package-lock.json` on 2027-01-01. `node_modules/` and
the built `dist/` folder are not in the repository. A future desktop build would contain the run-time packages
and must carry their notices.

| Run-time package | Version | License |
| --- | --- | --- |
| [react](https://github.com/facebook/react), react-dom, scheduler | 19.3.1, 19.3.1, 0.28.0 | MIT |
| [ajv](https://github.com/ajv-validator/ajv) | 8.21.0 | MIT |
| fast-deep-equal, json-schema-traverse, require-from-string (used by ajv) | 3.1.5, 1.1.0, 2.0.2 | MIT |
| fast-uri (used by ajv) | 3.1.9 | BSD-3-Clause |

Vite, Vitest, TypeScript (Apache-2.0), json-schema-to-typescript and their dependencies are development
tools and are not part of the built interface. Their licenses are MIT, ISC, Apache-2.0, BSD-3-Clause,
MPL-2.0, and PSF-2.0. TypeScript runs as a tool and is not combined with project code.

`frontend/src/assets/fonts/` holds the same unmodified Geist and Geist Mono files as the website, with
the SIL Open Font License text in `OFL.txt`.

The recorded data in `frontend/src/fixtures/` is output of this project's own engine for sections
generated from the NACA four-digit equations and for sample coordinate files made from those equations.
It contains no third-party coordinates and no measurements.
