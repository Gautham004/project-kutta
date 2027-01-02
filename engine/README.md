# Python engineering core

`kutta-core` is the installable Python package for local engineering logic.
Phases 2A/2B/2C provide a local SQLite airfoil geometry database, Selig/Lednicer
DAT processing, local DAT/directory/ZIP bulk ingestion, analytical NACA
four-digit generation, provenance, import sessions, reports, and dataset
manifests, and local UIUC archive ingestion. Remote acquisition and third-party redistribution remain disabled. See [catalog verification](../docs/PHASE_2C_VALIDATION.md).
Phase 3 adds optional two-dimensional section predictions through NeuralFoil. See
[NeuralFoil integration](../docs/NEURALFOIL_INTEGRATION.md). Phase 4 adds a
local mission operating-point calculator; see
[Mission calculator](../docs/MISSION_CALCULATOR.md). Phase 5 adds local target-lift
matching, constraints and weighted section ranking; see [Ranking engine](../docs/RANKING_ENGINE.md).
Full mission performance analysis, desktop integration, and packaging are not implemented.

Use Python 3.11 or 3.12. To install for development from the repository root:

```shell
python -m venv .venv
python -m pip install --editable "./engine[dev]"
```

See [`../docs/DEVELOPMENT.md`](../docs/DEVELOPMENT.md) for platform-specific activation, tests, and checks. The core package has no runtime dependencies. Add the `aero` extra for the section solver.

Examples:

```shell
kutta airfoil --db ./airfoils.sqlite3 import ./section.dat \
  --source "User supplied" --license "License identifier"
kutta airfoil --db ./airfoils.sqlite3 import-directory ./coordinates --dry-run
kutta airfoil --db ./airfoils.sqlite3 import-archive ./airfoils.zip
kutta airfoil --db ./airfoils.sqlite3 import-uiuc ./coord_seligFmt.zip --dry-run
kutta airfoil --db ./airfoils.sqlite3 generate-naca 2412 --points 401
kutta airfoil --db ./airfoils.sqlite3 generate-naca-family --profile expanded --dry-run
kutta airfoil --db ./airfoils.sqlite3 generate-naca-family --profile expanded
kutta airfoil --db ./airfoils.sqlite3 audit > catalog-audit.json
kutta airfoil --db ./airfoils.sqlite3 list --query section
kutta airfoil --db ./airfoils.sqlite3 inspect 1
kutta airfoil --db ./airfoils.sqlite3 import-report SESSION_ID
kutta mission atmosphere --altitude-m 500
kutta mission calculate verification/fixtures/mission-example-v1.json
kutta rank evaluate verification/fixtures/mission-example-v1.json \
  verification/fixtures/ranking-policy-example-v1.json --naca 0012 2412 4412
kutta aero status
kutta aero --db ./airfoils.sqlite3 analyze --airfoil-id 1 --reynolds 1e6 --alpha 4
```

See [Phase 7C catalog population and audit](../docs/PHASE_7C_CATALOG.md) for
reproducible geometry population and local-only solver-input readiness.
