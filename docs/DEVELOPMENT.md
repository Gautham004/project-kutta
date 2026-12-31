# Development

## Requirements

Use Python 3.11 or 3.12. Python 3.11 is the CI baseline; the core package has no runtime dependencies. The optional `aero` extra adds NeuralFoil and its dependencies. The eventual engineering stack must check compatibility before those runtime dependencies are introduced. A Git client is required. Frontend and Desktop toolchains are not configured yet.

## Clone and install

```shell
git clone https://github.com/Gautham004/project-kutta.git
cd project-kutta
```

Linux/macOS:

```shell
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install --editable "./engine[dev]"
```

Windows PowerShell:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install --editable ".\engine[dev]"
```

Windows Command Prompt:

```bat
py -3.11 -m venv .venv
.\.venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install --editable ".\engine[dev]"
```

The editable install provides the `kutta` command and `python -m kutta_core`.
Without arguments they print package/interpreter diagnostics. Phase 2A geometry
operations are available as `kutta airfoil import`, `kutta airfoil list`, and
`kutta airfoil inspect`; these are local geometry/database operations, not
aerodynamic analysis. Phase 4 exposes `kutta mission atmosphere` and
`kutta mission calculate` for local operating-point calculations, including
strict JSON input and output; see [mission calculator](MISSION_CALCULATOR.md).
Phase 5 exposes `kutta rank evaluate` using a mission, explicit ranking policy,
and local candidate sections; see [ranking engine](RANKING_ENGINE.md).

## Checks

Run from the repository root:

```shell
python -m pytest engine/tests
python -m ruff check engine
python -m ruff format --check engine
python -c "import kutta_core; print(kutta_core.__version__)"
kutta airfoil --db /tmp/airfoils.sqlite3 list
kutta mission calculate verification/fixtures/mission-example-v1.json
```

If running Ruff as a module, install the development extra first and use `python -m ruff`. CI installs `.[dev]` from `engine/` and runs lint, format, import, and tests.

Without the `aero` extra, the NeuralFoil integration tests are skipped. To run them:

```shell
python -m pip install --editable "./engine[dev,aero]"
KUTTA_REQUIRE_NEURALFOIL=1 python -m pytest engine/tests
```

The variable turns a missing solver into an error. CI has one job without the solver and one with it. See [NeuralFoil integration](NEURALFOIL_INTEGRATION.md).

## Contribution workflow

```shell
git switch -c feat/short-description
```

Make focused changes, add relevant tests and documentation, then run all checks above. Review `git diff` and `git status`; do not commit secrets, user databases, unlicensed data, or generated datasets. Push the branch and open a pull request using the repository template. Do not merge or deploy automatically.

## Not yet available

There are no frontend build/test commands, XFOIL installation steps, Desktop packaging instructions, public installers, or deployment procedures yet. The local geometry SQLite schema has versioned migrations; do not treat planned solver or packaging technology as a currently supported workflow.
