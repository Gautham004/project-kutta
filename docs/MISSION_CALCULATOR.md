# Mission calculator — Phase 4

The mission calculator converts a set of named flight conditions into local
section operating inputs for future ranking. It requires no solver, database,
network, or runtime dependencies. It runs in the local Python engine only;
the website is unchanged.

## Usage

From the repository root, after installing `./engine[dev]` (or the core alone):

```shell
kutta mission atmosphere --altitude-m 500
kutta mission calculate verification/fixtures/mission-example-v1.json
kutta mission calculate my-local-mission.json > mission-results.json
```

`python -m kutta_core mission ...` is equivalent. The output is JSON. Exit code
0 means every phase's requested calculations succeeded; exit code 2 means a
malformed input, unsupported/invalid phase, or partially calculated mission.
A phase can succeed in calculating conditions without a section target or
while outside the current solver's range; inspect warnings and the solver
screen before passing its data to another analysis.

## Input contract (v1)

The structural contract is [mission-v1.schema.json](../schemas/mission-v1.schema.json).
See the [illustrative three-phase example](../verification/fixtures/mission-example-v1.json).
All dimensional inputs use explicit SI field names. The root `mission_schema_version`
must be the integer `1`. Provide a name and one or more uniquely named phases
(case-insensitive, trimmed comparison). Each phase is independent; mass and
flight condition changes must be explicitly specified per phase. There is no
hidden level-flight default or implied global aircraft geometry.

| Fields | Meaning |
| --- | --- |
| `name` | Phase identifier/label |
| `true_airspeed_m_s` | Positive air-relative speed, not indicated airspeed or groundspeed |
| `section_chord_m` | Positive local characteristic chord, not implicitly the wing MAC |
| `atmosphere` | `standard_1976` or `specified` (see below) |
| `aircraft_lift` | Optional required aircraft lift method and reference area |
| `section_target` | Optional local target method; never inferred silently |

Only finite numbers are accepted (not booleans or numeric strings). Unknown
fields, unknown methods, duplicate JSON keys, nonfinite JSON constants, and
unsupported schema versions are rejected. A structurally valid phase with
nonphysical values is reported as `INVALID_INPUT`; an out-of-domain standard
altitude is `UNSUPPORTED_CONDITION`.

## Atmospheric model and flight quantities

`{"model":"standard_1976","geopotential_altitude_m":500}` uses the first two
layers of the U.S. Standard Atmosphere 1976 (dry air, hydrostatic equilibrium,
perfect-gas law, constant standard gravity): 0–11 km with a lapse rate of
−0.0065 K/m and 11–20 km isothermal. Altitude is **geopotential**, not GPS
geometric altitude, density altitude, or height above terrain. The calculator
rejects altitudes outside the inclusive 0–20,000 m domain.

Constants: sea-level T = 288.15 K, p = 101325 Pa, g0 = 9.80665 m/s²,
R = 8314.32/28.9644 J/(kg·K), and gamma = 1.4. The layer temperature and
pressure are calculated from the lapse rate and hydrostatic ideal-gas relation;
the 11 km pressure is calculated from the first layer for continuity.

- Density: ρ = p/(RT)
- Dynamic viscosity: μ = 1.458×10⁻⁶ T^1.5/(T + 110.4) Pa·s (Sutherland law)
- Speed of sound: a = sqrt(γRT) m/s
- Dynamic pressure: q = 0.5 ρ V² Pa
- Chord Reynolds number: Re = ρ V c / μ (dimensionless)
- Freestream Mach: M = V / a (dimensionless)

Alternatively specify `{"model":"specified","density_kg_m3":1.2,"dynamic_viscosity_pa_s":0.000018,"speed_of_sound_m_s":340,"source":"user-supplied hand case"}`.
These independent properties must be positive and use the same physical state;
Kutta does not infer missing temperature, pressure, or altitude, and does not
verify supplied data against a real atmosphere. Results preserve their source.
The standard model is a nominal reference, not weather or a flight instrument.

## Aircraft-level vs. local section targets

`aircraft_lift` is optional and has two modes:

- `{"method":"mass_load_factor","mass_kg":12,"reference_area_m2":0.95,"load_factor":1}`:
  required aerodynamic lift L = m g0 n. The signed load factor is **L/(m g0)**,
  not a total acceleration, thrust component or maneuver prediction. The user
  must explicitly choose the assumed required lift factor for each phase.
- `{"method":"specified_force","lift_n":120,"reference_area_m2":0.95}`:
  direct signed required aircraft lift force.

Aircraft coefficient `aircraft_cl` represents uppercase CL = L/(q S), with the
provided aircraft reference area S. It is never automatically treated as the
local lowercase section coefficient.

`section_target` is separately optional:

| Method | Field(s) | Output |
| --- | --- | --- |
| `specified_cl` | `cl` | User-specified local target, plus L′ = q c cl |
| `specified_line_load` | `lift_per_span_n_m` | Section cl = L′/(q c) |
| `aircraft_cl_approximation` | none | Explicit preliminary guess cl = CL; requires `aircraft_lift` and emits a warning |

The last method is an opt-in pedagogical uniform-loading approximation, not a
lifting-line method or a reliable spanwise estimate. A finite wing's local
section cl depends on twist, planform, downwash, other lifting surfaces and
flight conditions; use a supplied local target from separate analysis where
possible. If the section-target method is omitted, the result has a null
target and a missing-target warning. Signed zero/negative lift and cl are
allowed mathematically. No lift coefficient is certified achievable: angle of
attack, stall, geometry, transition, and solver prediction are later steps.

## Output contract (v1)

The mission result reports `result_schema_version`, `mission_schema_version`,
`classification` (`analytical_mission_conditions`), `name`, mission `status`,
ordered `phases`, and `limitations`. Each phase contains a name, status,
optional failure reason, atmosphere, flight conditions, aircraft lift,
section target, solver screen, and warnings. Unavailable values are JSON null,
not fabricated zeros. Failed phases retain their position and reason but no
calculated outputs. No timestamps or random IDs affect reproducibility.

- `SUCCESS`: all requested operating-point calculations succeeded.
- `PARTIAL`: one or more phases failed and at least one succeeded.
- `NO_VALID_PHASES`: every phase failed.
- A malformed mission request prints `INVALID_INPUT` with a reason instead of a result.

The per-phase `solver_screen` uses the existing Phase 3 NeuralFoil adapter's
Reynolds (1e5–1e8) and Mach (0–0.3) limits, without running or importing its
optional solver package. A successful screen does not imply a valid alpha,
geometry, transition setting, prediction, or installed solver. Mach and
Reynolds can still be calculated outside that envelope; those conditions must
not be sent to NeuralFoil for prediction. No supersonic aerodynamics are
computed here.

## References and limitations

- [U.S. Standard Atmosphere, 1976, NASA-TM-X-74335](https://ntrs.nasa.gov/citations/19770009539)
- [NASA/TM-2005-213659, Appendix A, Table A1](https://ntrs.nasa.gov/api/citations/20050207438/downloads/20050207438.pdf)
- [NASA/TP-2006-213486, Table 4](https://ntrs.nasa.gov/api/citations/20060053240/downloads/20060053240.pdf)
- [Phase 3 solver integration and limits](NEURALFOIL_INTEGRATION.md)

This stage is analytical software verification, not physical validation or
operational flight-planning software. It does not calculate trim, wing loading
distribution, climb performance, endurance, fuel burn, stability, drag,
compressible shock behavior, or airfoil rankings. Those require separate data
and methods. See [Phase 4 verification](PHASE_4_VERIFICATION.md).
