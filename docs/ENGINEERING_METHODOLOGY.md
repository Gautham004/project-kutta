# Engineering methodology

Most of this document is a proposal for future implementation. Section analysis and mission operating-point calculations are implemented. Ranking, filtering, and full aircraft performance analysis are not. None of it has been validated against measurements.

## Implemented: section analysis (Phase 3)

NeuralFoil predicts section cl, cd, and cm for validated contours at an explicit angle of attack, Reynolds number, Mach number, `n_crit`, and transition setting. Conditions outside the documented limits are rejected. Kutta applies no compressibility, finite-wing, or stall correction. Solver confidence is reported with its upstream meaning and is not treated as an accuracy probability. Limits, their basis, and result definitions are in [NeuralFoil integration](NEURALFOIL_INTEGRATION.md).

## Inputs and operating points (Phase 4 implemented)

The local `kutta_core.mission` calculator resolves standard or supplied atmospheric properties, calculates dynamic pressure, chord Reynolds number and Mach number, and distinguishes aircraft-level lift requirements from sectional lift targets. Section targets require an explicit method. See [mission calculator](MISSION_CALCULATOR.md).

Represent a mission as named phases with explicit aircraft-level conditions, atmosphere, geometry, and user assumptions. Derive local section targets only when the necessary wing/flight information is available and the chosen method supports that derivation. Never silently substitute aircraft lift coefficient for section lift coefficient.

Use SI units internally: length m, mass kg, force N, velocity m/s, density kg/m^3, dynamic viscosity Pa·s, pressure Pa. Project interchange and user-facing angle of attack use degrees; convert explicitly to radians at numerical API boundaries. Geometry coordinates use normalized x/c and y/c.

Atmospheric calculations should state the model, altitude domain, and assumptions. Operating points should include velocity, density, viscosity, characteristic chord, Reynolds number, speed of sound/Mach where relevant, and the source of each input.

## Filtering and aerodynamic evaluation

Apply hard constraints first and report each exclusion with the input, limit, and reason. Missing or unsupported data is not a pass. Evaluate candidates only within the model or dataset envelope; interpolation policy and coverage must be explicit, and extrapolation is prohibited unless a future validated method explicitly permits it.

Every result should identify airfoil ID and geometry hash/version; Reynolds number, Mach number and compressibility correction; angle of attack; transition assumptions; solver/version; confidence if available; convergence/validity; source; and whether data is predicted or experimental.

## Metrics, ranking, and trade-offs

Define each metric's engineering meaning, units, direction, applicable range, and missing-data behavior before normalization. Normalize only across a defined mission/candidate context; preserve raw values and coverage. Keep mandatory constraints separate from soft objectives.

Weights should be user-visible and normalized by a documented deterministic rule. Explain score contributions, trade-offs, rejected candidates, data coverage, and sensitivity to weights. Scores are relative to the selected mission, candidate set, dataset, and method; they are not universal airfoil quality measures.

Pareto analysis should identify non-dominated candidates for declared objectives without hiding constraints or uncertainty. Sensitivity analysis should report which input/weight changes alter recommendations and within what tested scope.

## Confidence and explanations

Confidence is not a fabricated scalar. If introduced, it must be calibrated or otherwise justified using documented data/model evidence and include its scope. Separate model uncertainty, data coverage, convergence, and validation evidence.

Recommendation explanations should cite inputs and result metadata, identify assumptions and missing evidence, and avoid claims beyond 2D section analysis. This methodology remains proposed until implemented and verified.
