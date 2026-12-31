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
