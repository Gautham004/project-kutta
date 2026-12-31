# NeuralFoil integration (Phase 3)

`kutta_core.aero` predicts two-dimensional section coefficients for validated
airfoil geometry. NeuralFoil is the first solver behind a common interface that
later adapters, such as XFOIL, can also implement.

Results are predictions from a neural-network surrogate of XFOIL. They are not
measurements, CFD, or wing or aircraft performance. Verification results are in
[`PHASE_3_VERIFICATION.md`](PHASE_3_VERIFICATION.md).

## Installation

The solver is optional. Geometry storage and import work without it.

```shell
python -m pip install --editable "./engine[aero]"
kutta aero status
```

The `aero` extra requires `neuralfoil>=0.4.10,<0.5`. NeuralFoil 0.4 changed the
model names, the result keys, and the Mach input, so the adapter refuses other
versions. The model weights are inside the NeuralFoil package. Analysis runs
offline.

NeuralFoil declares AeroSandbox as a dependency, which installs CasADi, SciPy,
pandas, and Matplotlib (about 550 MB in total). Kutta calls NeuralFoil's
coordinate function, which loads only NumPy from these. The complete test suite
also passes with this smaller installation (about 70 MB):

```shell
python -m pip install --editable ./engine numpy
python -m pip install --no-deps "neuralfoil>=0.4.10,<0.5"
```

`pip check` then reports the missing AeroSandbox. This is a workaround, not an
installation that upstream supports.

## Commands

```shell
kutta aero status
kutta aero analyze --naca 2412 --reynolds 1e6 --alpha 4
kutta aero analyze --dat section.dat --reynolds 5e5 --alpha 2 --n-crit 11
kutta aero --db local.sqlite3 analyze --airfoil-id 1 --reynolds 1e6 --alpha 4
kutta aero --db local.sqlite3 polar --airfoil-id 1 --reynolds 5e5 1e6 \
  --alpha-min -4 --alpha-max 12 --alpha-step 0.5 --format csv --output polar.csv
```

As with `kutta airfoil`, `--db` comes directly after `aero`. Other options are
`--mach`, `--xtr-upper`, `--xtr-lower`, and `--model`. Output is JSON unless a
polar requests CSV. `--output` replaces an existing file.

| Exit code | Meaning |
| --- | --- |
| 0 | At least one point has a prediction, or `status` ran |
| 1 | The airfoil ID is not in the database |
| 2 | The request is invalid, or no point has a prediction |

## Architecture

| Module | Responsibility |
| --- | --- |
| `models.py` | Operating point, statuses, versioned result |
| `validation.py` | Solver-independent checks of conditions |
| `geometry.py` | Contour checks and conversion from database records |
| `base.py` | Solver contract, output checks, status selection |
| `neuralfoil_adapter.py` | Everything specific to NeuralFoil |
| `polar.py` | Angle grids, sweeps, several airfoils |
| `cli.py` | `kutta aero` commands |

A solver receives a `SectionGeometry` and `OperatingPoint` values and never opens
the database. A new adapter supplies its limits and three methods:
`availability`, `prepare_geometry`, and `predict`. The base class handles
statuses, metadata, and failures.

```python
from kutta_core.aero import NeuralFoilSolver, SectionGeometry, alpha_grid, run_sweep
from kutta_core.airfoils.database import get_airfoil

section = SectionGeometry.from_record(get_airfoil("local.sqlite3", 1))
sweep = run_sweep(
    NeuralFoilSolver(), section, alphas_deg=alpha_grid(-4, 12, 1), reynolds=[1e6]
)
```

## Operating conditions

The upstream column comes from the NeuralFoil 0.4.10 package and its
[limits guide](https://peterdsharpe.github.io/NeuralFoil/guides/limits.html).
The Kutta column is a project decision and is stricter.

| Input | Upstream | Kutta limit | Basis for the Kutta limit |
| --- | --- | --- | --- |
| Angle of attack | Trained to about ±40° | -20° to 20° | Most training cases lie in this range |
| Reynolds number | Mostly 1e3 to 1e8 | 1e5 to 1e8 | Upstream advises against use below 1e5 without measurements |
| Mach number | Trained to 0.7, no shock model | 0 to 0.3 | Low-subsonic flow; upstream publishes accuracy only at Mach 0 |
| `n_crit` | 0 to 18 | 4 to 14 | Range of flow environments in the XFOIL user guide |
| Forced transition | 0 to 1, clamped beyond | 0 to 1, rejected beyond | Physical chord fraction |

Values outside a limit return `UNSUPPORTED_CONDITION`. Values that no solver
could use, such as NaN or a negative Reynolds number, return `INVALID_INPUT`.
Neither reaches the solver. Nothing is clamped or extrapolated.

Defaults are Mach 0, `n_crit` 9, free transition on both surfaces (1.0), and the
`large` model. Results record the values used. Angle of attack is in degrees from
the normalized chord line, which runs from the leading-edge datum to the
trailing-edge midpoint.

**Mach treatment.** NeuralFoil 0.4 takes Mach number as a network input, learned
from subsonic XFOIL data. Kutta passes the value through and applies no
correction of its own. Mach 0 is incompressible. The published NeuralFoil paper
describes version 0.3, which was trained without compressibility, so its Mach
discussion does not describe this version.

**Models.** `xsmall`, `small`, `medium`, `large`, and `xlarge`. Upstream replaces
the retired 0.3 names with other networks. Kutta rejects those names so that the
recorded model is always the one used.

## Geometry preprocessing

1. Geometry must have `contour_status = validated`. Records marked
   `legacy_unverified` are refused.
2. Ordering, finite values, the shared datum, unit chord, and surface orientation
   are checked again.
3. The contour is built from the upper trailing edge around the nose to the lower
   trailing edge, as NeuralFoil expects. Points are not sorted, smoothed, moved,
   or resampled. The shared leading point appears once, and both ends of an open
   trailing edge are kept.
4. Contours with fewer than 22 points are refused, because NeuralFoil fits 18
   shape parameters.

NeuralFoil does not analyze the supplied points directly. It fits a smooth CST
(Kulfan) shape with eight weights per side, a leading-edge term, and a
trailing-edge thickness. Kutta measures the largest distance from the contour to
this fitted shape and stores it with each result.

| Largest deviation | Action |
| --- | --- |
| Up to 0.2% of chord | Accepted |
| 0.2% to 0.5% of chord | Accepted with `geometry_fit_deviation` |
| Above 0.5% of chord | `PREPROCESSING_ERROR` |

These thresholds come from a survey described in the verification report. They
limit geometric error only. Upstream reports a mean drag difference of about 4%
between XFOIL runs on original coordinates and on the smoothed shape.

The check reads the fitted parameters from an internal NeuralFoil function,
because the public API does not report them. The coefficients come only from the
public API. If the internal function changes, analysis stops with
`PREPROCESSING_ERROR` instead of skipping the check.

## Results

`SectionResult.to_dict()` returns strict JSON data. `result_schema_version` is 1.

| Field | Content |
| --- | --- |
| `data_classification` | Always `predicted` |
| `status`, `failure_reason`, `warnings` | Outcome of this point |
| `geometry` | Geometry ID, name, aliases, database ID, sources |
| `solver` | Name, version, model, adapter version, NumPy version |
| `conditions` | All inputs, Mach treatment, angle reference |
| `outputs` | `cl`, `cd`, `cm`, `cl_over_cd`, `confidence`, transition locations |
| `preprocessing` | Fit deviation, point count, trailing-edge gap |
| `limitations` | Limits that apply to every result of this solver |

- `cl`, `cd`, and `cm` are section coefficients. They are not aircraft CL, CD, or
  stability derivatives.
- `cm` is about (0.25, 0) in chord units, positive nose up.
- `cl_over_cd` exists only if drag is positive. It is not aircraft L/D.
- Transition locations are chord fractions.
- Unavailable values are `null` in JSON and empty in CSV. A failure never has
  zero coefficients.

| Status | Meaning |
| --- | --- |
| `SUCCESS` | Prediction with confidence of at least 0.9 |
| `LOW_CONFIDENCE` | Prediction with confidence below 0.9 |
| `INVALID_INPUT` | A condition is not usable by any solver |
| `UNSUPPORTED_CONDITION` | A condition is outside Kutta's limits |
| `INVALID_GEOMETRY` | The contour failed its checks |
| `SOLVER_UNAVAILABLE` | NeuralFoil is missing or has an unsupported version |
| `PREPROCESSING_ERROR` | The fitted shape is not close enough to the contour |
| `SOLVER_ERROR` | The solver failed or returned unusable values |

Sweeps keep every requested point in order, including failures. They do not
interpolate, and they do not report maximum lift or a stall angle.

## Confidence

`confidence` is NeuralFoil's `analysis_confidence`, from 0 to 1. Upstream
describes it as roughly how likely XFOIL is to find a solution, reduced far from
the training data. It is not an error estimate or a probability of accuracy, and a
high value does not show agreement with measurements.

Upstream advises caution below 0.9 and advises against use below 0.5. Kutta uses
0.9 as the limit for `LOW_CONFIDENCE` and adds a `very_low_confidence` warning
below 0.5.

## Limitations

- Upstream reports that maximum lift is usually too high and occurs at too large
  an angle, without a drop in confidence. Do not use these predictions for stall
  margins.
- Below a Reynolds number of about 5e5, laminar separation can cause large
  differences from measurements. Results there carry a `low_reynolds` warning.
- `outside_published_accuracy_conditions` marks points that upstream's comparison
  with XFOIL does not cover: Reynolds numbers 2e5 to 5e6, angles from -4° to 12°,
  `n_crit` 9, and Mach 0.
- Steps, gaps, flap hinges, and small surface details are lost in the shape fit.
- Shocks, transonic flow, supersonic flow, finite wings, and aircraft stability
  are not modeled.

Comparison with wind-tunnel data and XFOIL belongs to Phase 6.

## Licenses and attribution

NeuralFoil and AeroSandbox are MIT licensed. The weights ship inside the
NeuralFoil package, and no separate weight license was found. An open question
about CasADi and the project's GPL-2.0-only license is recorded in
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md). Kutta bundles none of these
packages.

Reference: P. Sharpe, *NeuralFoil: An Airfoil Aerodynamics Analysis Tool Using
Physics-Informed Machine Learning*, 2025, <https://arxiv.org/abs/2503.16323>.
The paper describes NeuralFoil 0.3.
