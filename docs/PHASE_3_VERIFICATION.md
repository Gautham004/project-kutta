# Phase 3 verification

Date: 2026-12-30. This report covers software verification of the solver wrapper.
It is not physical validation. No result here was compared with wind-tunnel data
or with a separate XFOIL run.

## Environment

| Item | Value |
| --- | --- |
| NeuralFoil | 0.4.10, `large` model unless stated |
| NumPy | 2.4.6 |
| Python | 3.11.18 (also tested on 3.12) |
| System | Linux x86_64, 2 virtual CPUs, Intel Xeon at 2.10 GHz |

## Automated tests

The 83 tests on `main` passed before the change.

| Environment | Result |
| --- | --- |
| Python 3.11, core only | 193 passed, 1 module skipped (solver tests) |
| Python 3.11, `aero` extra | 244 passed |
| Python 3.12, `aero` extra | 244 passed |
| Python 3.11, NeuralFoil and NumPy only | 244 passed |

```shell
cd engine
python -m pytest -q
python -m ruff check .
python -m ruff format --check .
```

Set `KUTTA_REQUIRE_NEURALFOIL=1` to make a missing solver an error instead of a
skip. The solver CI job does this.

One earlier test changed. `test_package.py` expected the text "Engineering
analysis: not implemented", which is no longer true, so the diagnostic and the
test now describe section aerodynamics and unimplemented mission analysis
separately.

## Comparison with the official API

The adapter was compared with `neuralfoil.get_aero_from_coordinates` for NACA
0012, 2412, and 4412, open and closed trailing edges, all five models, and four
operating points. The points include nonzero Mach, changed `n_crit`, and forced
transition. The comparison contour is built from the DAT text without the
adapter's conversion. All six outputs agree within a relative tolerance of 1e-10.

This shows that inputs and outputs are transferred correctly. It says nothing
about NeuralFoil's accuracy.

## Numerical sanity checks

Reynolds number 1e6, Mach 0, angles from -4° to 8° in steps of 0.5°.

| Section | Trailing edge | Lift slope / 2π, -4° to 4° | cl at 0° | cm at 0° |
| --- | --- | ---: | ---: | ---: |
| NACA 0012 | closed | 0.936 | 0.000 | 0.000 |
| NACA 0012 | open | 0.974 | 0.000 | 0.000 |
| NACA 2412 | closed | 1.027 | 0.225 | -0.048 |
| NACA 2412 | open | 1.034 | 0.242 | -0.052 |
| NACA 4412 | closed | 0.986 | 0.453 | -0.096 |
| NACA 4412 | open | 1.002 | 0.482 | -0.103 |

- Drag is positive, and lift rises with angle at every step.
- NACA 0012 mirrors to within 1e-6 in lift when the angle changes sign, and its
  upper and lower transition locations exchange.
- Repeated identical calls give identical results. A batched call and a single
  call can differ in the last digits because of summation order.
- The lift curve has a visible slope change near 1° for NACA 4412 with a closed
  trailing edge. The largest second difference in cl is 0.048. Upstream documents
  this behavior for NACA 4412 and attributes it to XFOIL.

The test bounds are wider than these observations: 0.85 to 1.15 for the slope
ratio and 0.08 for the second difference. They detect gross errors, not small
physical inaccuracies.

## Shape-fit survey

The fit thresholds were chosen from the coordinate files bundled with the
installed AeroSandbox 4.6.2 package. This is AeroSandbox's own copy of airfoil
coordinates, not the UIUC archive used in Phase 2C. No aerodynamic sweep was run
for this survey, and no files were copied into the repository.

Of 2,174 files, 1,777 passed Kutta's parser and 397 were rejected.

| Percentile of largest deviation | Percent of chord |
| --- | ---: |
| 50 | 0.042 |
| 90 | 0.092 |
| 95 | 0.121 |
| 99 | 0.239 |
| 100 | 1.357 |

The 0.2% warning threshold flags 22 of the 1,777 sections. The 0.5% limit rejects
2. The NACA sections in the benchmark deviate by at most 0.012%.

## Benchmark

```shell
python verification/benchmarks/neuralfoil_benchmark.py
```

| Item | Result |
| --- | ---: |
| Airfoils | 3 (NACA 0012, 2412, 4412, closed trailing edge) |
| Reynolds numbers | 2e5, 5e5, 1e6, 3e6 |
| Angles of attack | -4° to 12° in steps of 1° |
| Operating points | 204 |
| `SUCCESS` | 204 |
| `LOW_CONFIDENCE` | 0 |
| Failed | 0 |
| Lowest confidence | 0.910 |
| Points with a `low_reynolds` warning | 51 |
| Runtime | About 0.1 s, including first model load |

With the `xlarge` model, all 204 points also succeeded, in about 0.4 s. Timings
describe this machine only.

Selected predictions at a Reynolds number of 1e6, Mach 0, `n_crit` 9, free
transition:

| Section | Angle | cl | cd | cm | Confidence |
| --- | ---: | ---: | ---: | ---: | ---: |
| NACA 0012 | 0° | 0.0000 | 0.00531 | 0.0000 | 0.964 |
| NACA 0012 | 4° | 0.4107 | 0.00721 | 0.0095 | 0.954 |
| NACA 0012 | 8° | 0.9372 | 0.01232 | -0.0102 | 0.975 |
| NACA 2412 | 0° | 0.2253 | 0.00557 | -0.0481 | 0.962 |
| NACA 2412 | 4° | 0.7315 | 0.00722 | -0.0600 | 0.967 |
| NACA 2412 | 8° | 1.0690 | 0.01233 | -0.0400 | 0.974 |
| NACA 4412 | 0° | 0.4528 | 0.00667 | -0.0962 | 0.956 |
| NACA 4412 | 4° | 0.9119 | 0.00722 | -0.0994 | 0.976 |
| NACA 4412 | 8° | 1.2279 | 0.01202 | -0.0748 | 0.964 |

### Additional sections

The same sweep was repeated with Clark Y, SD7037, S1223, and Eppler 387 added from
AeroSandbox's bundled files. Of 476 points, 469 returned `SUCCESS`, 7 returned
`LOW_CONFIDENCE`, and none failed. Two of the seven were below 0.5. The lowest
confidence was 0.320, for S1223.

## Not verified

- Accuracy against wind-tunnel measurements or an independent XFOIL run.
- Maximum lift and stall prediction.
- The official UIUC archive. Its site was not reachable from this environment, so
  the Phase 2C import was not repeated and no solver run used that database.
- Operation on Windows or macOS.
