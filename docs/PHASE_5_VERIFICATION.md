# Phase 5 — software verification

## Scope

This verifies ranking and target matching against explicit arithmetic
expectations and local solver behavior. It does not validate NeuralFoil or
any aircraft against physical evidence. The synthetic test solver is
deliberately arithmetic-only; its numbers must never be used as aerodynamic
data. The real example uses local NeuralFoil predictions from analytical
NACA geometries, not measurements or a validated mission.

### Hand-checkable utility reference

The test solver assigns a linear lift response cl = alpha / 10, solely so
the target-matching mechanism can be checked. For two phases with targets
0.35 and 0.55, the non-grid angles are exactly 3.5° and 5.5°; the sampled
bracket followed by a real call to the test solver reaches each target.

For a drag-only comparison, good = 0.01 and bad = 0.03 in the artificial
test values. Phase weights 3 and 1 normalize to 0.75 and 0.25:

| Synthetic candidate | Cruise utility | Loiter utility | Expected score |
| --- | ---: | ---: | ---: |
| A | 1 | 0 | 75 |
| B | 0 | 1 | 25 |

Reversing phase weights reverses the rank. An independent two-objective test
uses weights 2:1 and exactly 0.5 utility in each, giving 50 for both.
Tie-breaking uses geometry ID; reversing input candidate order preserves the
entire result. Adding/removing competitors does not alter existing scores.
An excluded candidate has null rank and score, not zero.

### Coverage of regression cases

- Weighted hand cases, utility clipping, metric and phase weight
  normalization, deterministic tie-breaking and candidate-set invariance.
- Target-lift matching on an actual non-grid returned operating point;
  zero/negative targets for drag preference; refusal of extrapolation.
- Stop on missing/failed point, nonrising/flat branch, low confidence,
  invalid refinement, or unavailable solver; require adjacent rising sample
  for first-grid-point match.
- Geometry constraints before solver calls; per-phase aerodynamic constraints;
  missing target/phase fails eligibility and no weight redistribution.
- Unsupported Re, Mach, alpha, n_crit, atmosphere, missing local target,
  duplicate candidate, malformed policy, invalid metric/weight/bounds.
- NACA, local DAT, and existing SQLite geometry sources; canonical geometry
  and checksum preservation; no new datasets or migrations.
- Strict JSON and versioned policy/result JSON Schema checks; command-line
  invalid input reporting and optional solver-unavailable behavior.
- Optional real NeuralFoil multi-phase integration, actual target tolerance,
  explicit rejected candidate, full report repeatability with reordered inputs.

## Local test results

Verified in Python 3.12.16 in an isolated copy of the current main engine
files (their Git blob hashes matched main commit
`8a930d63c72b9b03310ef774a6f85acc8d095706`). The local editable install
points at the previous workspace, so local test invocations set PYTHONPATH
to this verified copy; GitHub Actions installs the checked-out package.

| Check | Observed outcome |
| --- | --- |
| Complete pytest suite with NeuralFoil installed | 352 passed |
| Core-only pytest without NeuralFoil | 300 passed, 2 skips (optional integrations) |
| Phase 5 tests | 52 passed with the solver installed |
| Ruff lint / format check | Passed |
| Real CLI report against ranking-result JSON Schema | Passed |
| CLI without optional solver | Exit 2, NO_ELIGIBLE_CANDIDATES and SOLVER_UNAVAILABLE reasons |

GitHub Actions uses Python 3.11 and includes ranking tests in both core-only
and solver-inclusive jobs, plus a real CLI smoke run. CI results are recorded
by GitHub on the PR rather than claimed here before execution.

## Real solver smoke example

Command (repository root, install `./engine[aero]` first):

```shell
kutta rank evaluate verification/fixtures/mission-example-v1.json \
  verification/fixtures/ranking-policy-example-v1.json \
  --naca 0012 2412 4412 0010 0021
```

Local versions: NeuralFoil 0.4.10, large model, Kutta adapter 1, NumPy 2.6.0.
The example has three phases and explicit priorities (Cruise 5, Loiter 3,
Descent 1), with the Loiter section target explicitly approximated from
aircraft CL. The prediction flags and approximation warning are preserved.
The policy's geometry thickness bounds are 0.08–0.18, and its target-cl
absolute tolerance is 0.002. Results observed (score and cl error rounded
for readability):

| Section | Status | Score (0–100) | Max absolute cl error |
| --- | --- | ---: | ---: |
| NACA 2412 | ELIGIBLE | 75.168 | 0.001876 |
| NACA 0012 | ELIGIBLE | 71.741 | 0.001990 |
| NACA 4412 | ELIGIBLE | 70.043 | 0.000379 |
| NACA 0010 | ELIGIBLE | 62.819 | 0.001653 |
| NACA 0021 | REJECTED (thickness exceeds maximum) | — | — |

This is one illustrative policy using the actual local solver, not a claim
that NACA 2412 is universally best or physically validated. The scores and
order can change with different operating conditions, reference bounds,
weights, candidate geometry, solver/model versions or tolerances. Reported
cl errors are numerical target-matching residuals, **not** physical
prediction errors. No public website changes, desktop packaging, XFOIL
installation, experimental validations, or large database benchmark are
claimed. The next engineering phase is sourced verification/validation
against appropriate published experimental cases.
