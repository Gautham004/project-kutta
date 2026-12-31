# Phase 4 — Mission calculator verification

The purpose of this report is to document software verification of analytical
mission operating conditions. It is not experimental validation, finite-wing
analysis, airfoil ranking, or a flight-readiness determination.

## Test environment and results

Local Linux, Python 3.12.16. Two isolated virtual environments were used, one
with only the development extra and one with the optional NeuralFoil extra.

| Check | Result |
| --- | --- |
| Core-only pytest | 249 passed, 1 optional solver test module skipped |
| Pytest with NeuralFoil required (0.4.10) | 300 passed |
| New mission test cases (included above) | 56 |
| Ruff lint and formatting | Passed |
| `kutta mission calculate` fixture without the optional solver | Passed |
| Strict versioned input/schema validation | Passed |

Commands (from repository root):

```shell
python -m pip install -e './engine[dev]'
python -m pytest -q engine/tests
python -m pip install -e './engine[dev,aero]'
KUTTA_REQUIRE_NEURALFOIL=1 python -m pytest -q engine/tests
ruff check engine
ruff format --check engine
kutta mission calculate verification/fixtures/mission-example-v1.json
```

The Phase 4 tests cover structural JSON errors, duplicate names and duplicate
JSON keys, nonfinite/invalid values, unsupported atmosphere altitude,
positive speed and chord, both atmosphere input models, layer continuity,
Reynolds/Mach screening, explicit aircraft and section lift methods,
missing-target warnings, deterministic ordering, partial mission failures,
and CLI error exit codes. The module entry point was corrected to propagate
command return codes discovered in this verification.

## Standard atmosphere reference check

Reference values are from the linked US Government reports listed in
[`mission-atmosphere-v1.json`](../verification/reference_cases/mission-atmosphere-v1.json).
The source cases use geopotential altitude, not geometric altitude. Relative
tolerance is 0.03% (rounding of published constants, especially viscosity).

| Geopotential altitude | Source temperature (K) | Source pressure (Pa) | Calculated pressure (Pa) |
| --- | ---: | ---: | ---: |
| 0 m | 288.15 | 101325.00 | 101325.00 |
| 11,000 m | 216.65 | 22632.06 | 22632.064 |
| 20,000 m | 216.65 | 5474.89 | 5474.889 |

At sea level, calculated density = 1.224999 kg/m³ (reference 1.2250), speed
of sound = 340.294108 m/s (reference 340.294), and dynamic viscosity =
1.789380×10⁻⁵ Pa·s (reference 1.789×10⁻⁵). All meet the stated tolerance.
Pressure and density decrease monotonically through both modeled layers;
temperature and pressure are continuous at 11 km.

## Independently calculated hand case

Specified properties: ρ = 1.2 kg/m³, μ = 1.8×10⁻⁵ Pa·s, a = 340 m/s;
V = 30 m/s, c = 0.5 m. The analytical reference values below follow directly
from the definitions, not from a solver or wind-tunnel dataset.

- q = 0.5 × 1.2 × 30² = 540 Pa.
- Re = 1.2 × 30 × 0.5 / 1.8×10⁻⁵ = 1,000,000.
- M = 30/340 ≈ 0.0882353.
- For mass 12 kg, lift load factor 1.5, reference area 1.5 m²,
  L = 176.5197 N and aircraft CL = 176.5197/(540 × 1.5) ≈ 0.217926.
- For separately supplied section line loading 135 N/m, local cl =
  135/(540 × 0.5) = 0.5. This is deliberately different from aircraft CL.

The tests match these reference values using floating-point comparison
(`pytest.approx`, default relative tolerance 1e-6), and check that the two
coefficients are not implicitly interchanged.

## Illustrative mission smoke test

The example describes a fictional 12 kg UAV. Conditions are user-selected
and the output is analytical, not measured or predicted section performance.

| Phase | Dynamic pressure (Pa) | Re | Mach | Aircraft CL | Section cl target |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cruise | 210.692 | 375125 | 0.056152 | 0.587937 | 0.650000 (specified) |
| Loiter | 131.318 | 296151 | 0.044330 | 0.943312 | 0.943312 (approximation) |
| Descent | 196.552 | 366788 | 0.052955 | — | 0.610526 (line load) |

Every phase calculated successfully. All three Re/Mach combinations are inside
the existing adapter limits. The loiter phase warns about the explicit
approximation. No solver was invoked and no candidate was ranked.

## Remaining limitations

The atmosphere model does not cover negative or above-20 km geopotential
altitudes, humidity, or actual weather. User-specified properties are not
independently verified. Section-target feasibility, angle-of-attack selection,
transition, spanwise loading, ranking, whole-aircraft performance and physical
validation are outside Phase 4. Windows and macOS testing remain deferred.
The Python 3.11 GitHub CI workflow is the next independent acceptance gate.
