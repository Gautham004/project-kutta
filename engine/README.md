# Python engineering core

`kutta-core` is the installable Python package for local engineering logic.
Phases 2A/2B provide a local SQLite airfoil geometry database, Selig/Lednicer
DAT processing, local DAT/directory/ZIP bulk ingestion, analytical NACA
four-digit generation, provenance, import sessions, reports, and dataset
manifests. External acquisition is disabled until permissions are verified.
Aerodynamic prediction, ranking, desktop integration, and packaging are not
implemented.

Use Python 3.11 or 3.12. To install for development from the repository root:

```shell
python -m venv .venv
python -m pip install --editable "./engine[dev]"
```

See [`../docs/DEVELOPMENT.md`](../docs/DEVELOPMENT.md) for platform-specific activation, tests, and checks. Planned numerical and validation dependencies are documented separately; they are not installed yet.

Examples:

```shell
kutta airfoil --db ./airfoils.sqlite3 import ./section.dat \
  --source "User supplied" --license "License identifier"
kutta airfoil --db ./airfoils.sqlite3 import-directory ./coordinates --dry-run
kutta airfoil --db ./airfoils.sqlite3 import-archive ./airfoils.zip
kutta airfoil --db ./airfoils.sqlite3 generate-naca 2412 --points 401
kutta airfoil --db ./airfoils.sqlite3 list --query section
kutta airfoil --db ./airfoils.sqlite3 inspect 1
kutta airfoil --db ./airfoils.sqlite3 import-report SESSION_ID
```
