# Phase 6A — Initial experimental comparison

**Result: screening failed; physical validity is not established.** This is
the first measured-data comparison in Project Kutta, not certification of the
solver or of rankings. The screening code is software verification; comparison
against wind-tunnel data is limited validation evidence.

## Reference case and provenance

- Charles L. Ladson, *Effects of independent variation of Mach and Reynolds
  numbers on the low-speed aerodynamic characteristics of the NACA 0012 airfoil
  section*, NASA TM 4074, 1988. [NTRS record](https://ntrs.nasa.gov/citations/19880019495).
- [Turbulence Modeling Resource NACA 0012 validation case](https://tmbwg.github.io/turbmodels/naca0012_val.html),
  curated experimental force data. The distributed CFD reference geometry is a
  modified sharp-edge section; it is not assumed to be the tunnel model.
- The unchanged [curated data file](https://github.com/TMBWG/turbmodels/blob/20a39f549dbff988a6accc421ac84dafc4487695/NACA0012_validation/CLCD_Ladson_expdata.dat)
  is copied into `verification/reference_cases/ladson_naca0012_expdata.dat`.
  Git blob: `336d2e1bebb65a9613d65a2d36d9d942bd745acf`.
  SHA-256: `78cd2f6aa4968e80f44cbf6c96f699bd9c6e45681d958ec528a10cf72ed23357`.
  The benchmark refuses modified bytes. See [third-party notices](../THIRD_PARTY_NOTICES.md).
- The curated file reports nominal chord Reynolds number 6 million, Mach 0.15,
  fixed transition and three grit sizes. It includes 53 observations across
  80-, 120-, and 180-grit series. Each row supplies angle of attack in degrees,
  section lift coefficient and section drag coefficient (dimensionless).
  The file does not give per-point Reynolds number, Mach number, uncertainty,
  or pitching moment. The curated numeric rows have not been independently
  transcribed and checked against all original report tables.

## Predeclared methodology

Case ID `ladson-naca0012-tripped-v1`, report schema version 1.

| Setting | Value |
| --- | --- |
| Nominal section | Analytical NACA 0012, generator v2, open trailing edge, 201 cosine-spaced points per surface |
| Solver | NeuralFoil, large model; Kutta adapter v1 |
| Reynolds number | 6,000,000 |
| Mach | 0.15, passed to the solver |
| Transition | Forced at x/c=0.05 on both surfaces, Ncrit=9 |
| Scope | All measured points between -4.1 and +12 degrees inclusive |
| Lift screen | Absolute coefficient error <= 0.05 |
| Drag screen | Absolute coefficient error <= 0.002 (20 drag counts) |
| Coverage | 100% of scoped rows must have SUCCESS status |
| Overall screen | All scoped rows must pass both coefficient tolerances |

The geometry is a nominal analytical surrogate, not the measured tunnel
contour. Five-percent-chord forced transition approximates the grit strips
without representing their physical roughness, and Ncrit=9 is an assumption.
The same setup is intentionally used for every grit series; series are reported
separately. No adjustment for test-model deviations is applied.

The angular scope is a low-incidence, predominantly pre-stall screen selected
before evaluating predictions; it includes measured angles near -4 degrees but
excludes higher angles where stall and separation are more problematic. This is
not a measured stall limit. The published NeuralFoil/XFOIL comparison envelope
is smaller than the adapter's operating envelope: the nominal Reynolds number
of this case is above the published comparison range (2e5–5e6); Mach 0.15 is
also not the incompressible benchmark condition. Adapter warnings are retained.

Tolerances are project-chosen exploratory absolute coefficient error gates,
selected before predictions. They are not estimated experimental uncertainty,
safety margins, or design-grade accuracy specifications. Absolute error avoids
unstable percentage error near zero lift. The drag tolerance is deliberately a
coarse 20-count screening criterion (one drag count is 0.0001). No tolerances
are changed in response to the observed discrepancies.

Each prediction uses the measured angle directly (no interpolation). Errors
are prediction minus measurement. Bias is the mean signed error; MAE and RMSE
are the mean absolute error and root mean square error. Metrics include
SUCCESS rows only; low-confidence and failed results make the overall screen
incomplete, never silently disappear. All 53 measured rows remain in the JSON,
including out-of-scope angles with null predictions. Per-series and pooled
metrics are descriptive; pooling does not establish equivalence of grit sizes.

## Recorded run

Executed locally on Python 3.12.16, NeuralFoil 0.4.10, NumPy 2.6.0,
large model, adapter v1. Geometry ID:
`8ad3270ba0fd6194d1233bdbd2ee9282dcdcce1b5cdc3d3f306ee15d459f6057`.

| Series | Scoped | Both pass | Fail | Cl MAE | Cl RMSE | Cd MAE | Cd RMSE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 80 grit | 9 | 6 | 3 | 0.04300 | 0.05120 | 0.000185 | 0.000218 |
| 120 grit | 10 | 7 | 3 | 0.03648 | 0.04454 | 0.000194 | 0.000261 |
| 180 grit | 10 | 7 | 3 | 0.03607 | 0.04558 | 0.000203 | 0.000249 |
| All | 29 | 20 | 9 | 0.03836 | 0.04705 | 0.000194 | 0.000244 |

All 29 scoped predictions returned SUCCESS (100% coverage). All 29 met the
drag gate; 20 met the lift gate. Twenty-four observations were out of scope.
Pooled signed lift bias was +0.03199, maximum absolute lift error 0.08807;
signed drag bias was +0.0000714, maximum absolute drag error 0.000548.

The nine failed points all overpredict lift:

| Grit | Angle (deg) | Predicted minus measured Cl |
| --- | ---: | ---: |
| 80 | 8.30 | +0.06491 |
| 80 | 10.12 | +0.07973 |
| 80 | 11.13 | +0.08807 |
| 120 | 8.08 | +0.05768 |
| 120 | 10.10 | +0.07080 |
| 120 | 11.23 | +0.08201 |
| 180 | 8.09 | +0.05999 |
| 180 | 10.18 | +0.07592 |
| 180 | 11.13 | +0.08347 |

These discrepancies should be investigated, not calibrated away using the
same data. They may reflect the model, nominal contour, tunnel conditions,
or transition/roughness representation; this experiment does not isolate
causes. High solver confidence did not guarantee close agreement: the minimum reported
confidence was 0.9692; every scoped prediction carried the
`outside_published_accuracy_conditions` warning.

## Reproduction

From the repository root, with the optional local solver installed:

```sh
python -m pip install -e "./engine[aero,dev]"
python verification/benchmarks/ladson_validation.py --output ladson-report.json
```

The JSON includes source links and checksum, nominal geometry and condition
metadata, solver version, predeclared thresholds, every experimental row and
its prediction (including native solver warnings/status/preprocessing),
signed residuals, decisions, and summary metrics. No executable downloads
data. Default exit 0 means the comparison executed at every scoped point;
it does **not** mean the physical screen passed. Exit 2 indicates incomplete
comparison or input/output failure. Add `--require-screen-pass` to return
exit 1 for a complete screen that misses tolerance. CI verifies the software
and report generation, not a claim of model accuracy.

## Remaining Phase 6 work

- Check original source tables, reference operating conditions, exact measured
  geometry/trip details, and measurement uncertainty.
- Add independently sourced lower-Reynolds-number and cambered-airfoil
  experiments, free/fixed transition comparisons, and moment evidence where
  permitted. Add explicit applicability and uncertainty for each.
- Investigate the lift bias using separate evidence and predeclared sensitivity
  cases; compare with a separately verified XFOIL solver when available.
- Test mission-specific ranking robustness against measurement uncertainty and
  model discrepancies before claiming physically validated ranking. No ranking
  changes, solver retraining, desktop release, or website deployment occur here.
