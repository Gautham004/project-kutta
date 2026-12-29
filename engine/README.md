# Python engineering core

`kutta-core` is the installable Python package for local engineering logic. It currently provides package metadata and a diagnostic command only; no aerodynamic solver, database, or engineering calculation is implemented.

Use Python 3.11 or 3.12. To install for development from the repository root:

```shell
python -m venv .venv
python -m pip install --editable "./engine[dev]"
```

See [`../docs/DEVELOPMENT.md`](../docs/DEVELOPMENT.md) for platform-specific activation, tests, and checks. Planned numerical and validation dependencies are documented separately; they are not installed yet.
