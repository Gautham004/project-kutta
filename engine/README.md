# Python engineering core

`kutta-core` is the installable Python package for local engineering logic.
Phase 2A provides a local SQLite airfoil geometry database, Selig/Lednicer DAT
coordinate processing, geometry metrics, provenance retention, and import/list/
inspect commands. Aerodynamic prediction, ranking, source acquisition, desktop
integration, and packaging are not implemented.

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
kutta airfoil --db ./airfoils.sqlite3 list --query section
kutta airfoil --db ./airfoils.sqlite3 inspect 1
```
