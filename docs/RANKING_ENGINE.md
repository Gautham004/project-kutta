# Mission-specific airfoil ranking — Phase 5

The ranking engine compares local candidate section geometries at the
required **local section lift coefficient** in every named mission phase. It
runs in the Python engine, not the site. It consumes the Phase 4 mission
calculator and Phase 3 section-solver interface. The default CLI provider is
NeuralFoil; the core remains importable without the optional solver.

## Run it

Install the local package with the optional solver (review its licensing
before distributing a solver-inclusive build):

```shell
python -m pip install -e "./engine[dev,aero]"
kutta rank evaluate verification/fixtures/mission-example-v1.json \
  verification/fixtures/ranking-policy-example-v1.json \
  --naca 0012 2412 4412 0010 0021 > ranking.json
```

Candidates can also come from an existing local SQLite database
(`--db airfoils.sqlite3 --airfoil-id 1 2 3`) or local coordinate files
(`--dat section1.dat section2.dat`). Sources may be combined. NACA generation
uses the existing Phase 2 generator (closed trailing edge by default; select
`--trailing-edge open` explicitly). Database loading uses the existing
database reader, including its existing schema migration behavior; this
phase creates no new database schema. Missing files/IDs, malformed geometry
inputs and duplicate canonical geometry IDs are request errors, not silently
skipped candidates. Existing unverified database contours are rejected as
candidates. No external acquisition, network, paid service or new runtime
dependency is introduced.

`--model` chooses a supported NeuralFoil model (default `large`). The
JSON report records the selected model and the actual solver version and
settings with each selected prediction. To compare different settings,
run separate policies; do not mix their scores as if they were a single run.

## Policy input v1

Use [ranking-policy-v1.schema.json](../schemas/ranking-policy-v1.schema.json)
and the [example policy](../verification/fixtures/ranking-policy-example-v1.json).
The mission contract remains [mission-v1.schema.json](../schemas/mission-v1.schema.json).
The example's weights and reference bounds are **illustrative input
choices**, not validated defaults, universal design standards, or a
recommendation for a real aircraft.

| Field | Meaning |
|---|---|
| `ranking_policy_schema_version` | Integer 1 |
| `alpha_min_deg`, `alpha_max_deg`, `alpha_step_deg` | Explicit evenly spaced angle search interval, both endpoints included |
| `phase_weights` | Positive weight for every exact named mission phase, none omitted |
| `preferences` | Nonempty list of metric, positive weight, good and bad reference bounds |
| `constraints` | Optional independent hard limits, see below |
| `cl_tolerance` | Maximum absolute target-cl error, default 0.002; accepted range 1e-6–0.02 |
| `n_crit`, `xtr_upper`, `xtr_lower` | Shared transition settings, defaults 9, 1, 1; subject to solver limits |
| `allow_low_confidence` | Boolean, default false; true explicitly permits LOW_CONFIDENCE points |

Unknown fields, nonfinite inputs, duplicate JSON keys, duplicate objective
metrics, invalid directions and weights are errors. The alpha interval has
2–121 points, the request accepts 1–1,000 candidates and at most 200,000
initial sweep points (candidate × phase × alpha); refinement calls are
additional and bounded per phase. The actual solver's angle, Reynolds,
Mach and transition envelopes are checked before candidate evaluation. No
substitution of aircraft CL for section cl occurs here. An explicit Phase
4 aircraft-CL approximation is preserved with its warning.

### Hard constraints

Geometry screening precedes aero prediction. The thickness metric is
the maximum vertical upper-minus-lower chord fraction already calculated
by the Phase 2 parser/database (not nominal NACA designation, normal
thickness, structural stiffness, or maximum spar depth). It is dimensionless.

| Constraint | Meaning |
|---|---|
| `min_thickness_ratio`, `max_thickness_ratio` | Inclusive geometry bounds, fractions 0–1 |
| `max_cd` | Inclusive maximum section drag coefficient, at the target in every phase |
| `max_abs_cm` | Inclusive maximum magnitude of quarter-chord section pitching moment |
| `max_abs_alpha_deg` | Inclusive maximum absolute normalized-chord angle in degrees |
| `min_confidence` | Inclusive model confidence threshold, 0–1; absent confidence fails when requested |

Null/omitted constraints are disabled. Aerodynamic limits apply separately
to every phase, not averages; a constraint cannot be offset by a high score
elsewhere. A confidence limit also applies to the grid and refined predictions
used to establish the lift branch. Confidence is a model-specific convergence
indicator, not an accuracy probability. Allowing low-confidence predictions
does not remove their warnings or make them physically validated.

## Target-lift matching

1. Calculate all mission operating points. If any phase is invalid,
   unsupported, lacks a local target, or is outside the chosen solver's
   operating envelope, refuse the whole ranking (no silently dropped phase).
2. For each candidate and phase, run the explicit alpha grid with that
   phase's exact Reynolds/Mach values and shared transition settings. A
   usable point must match the candidate, conditions, accepted status,
   finite coefficients, positive drag, and confidence policy.
3. Start at the lowest requested angle and scan only the initial contiguous,
   strictly increasing sampled cl branch. Stop at failure, decreasing or
   flat cl, or changed solver identity. Do not skip holes, cross a sampled
   peak, or use a later branch. A first-point target match requires an
   adjacent usable increasing sample. A grid point within the requested
   tolerance meets the target without interpolation.
4. Otherwise require consecutive accepted points bracketing the target.
   Evaluate the real solver inside that interval (bounded secant estimate,
   then bisection; at most 32 calls). Check that each result is usable and
   strictly inside the lift bracket; reject if the bracket fails or tolerance
   is not reached. Never interpolate aerodynamic coefficients, extrapolate,
   or silently change the requested conditions.
5. Retain the chosen actual solver result, signed cl error, initial sweep
   status counts, original bracket and refinement count, or explicit
   rejection reason and stop evidence. The full sweep is not duplicated in
   the ranking report; use `kutta aero polar` to inspect a specific sweep.

The sampled rising branch is a conservative numerical screen, **not a**
proof of attached flow or a reliable estimate of stall angle, maximum lift,
stall margin or stability. Small grid spacing is important; a branch may
contain unsampled nonmonotonic behavior. A badly chosen initial alpha can
exclude a usable airfoil; change the explicit interval rather than bypassing
the failure policy. A matched local cl only meets the requested tolerance,
not exact equality or an experimentally verified lift requirement.

## Preferences and normalization

These metrics are evaluated at the matched target for each phase:

| Metric | Unit / direction |
|---|---|
| `cd` | Section drag coefficient, dimensionless; smaller is better |
| `cl_over_cd` | Signed local section L/D; larger is better. Requires target cl greater than cl tolerance in every phase |
| `abs_cm` | Magnitude of section cm about (0.25, 0) in chord units; smaller is better, not trim drag or stability |
| `abs_alpha_deg` | Magnitude of section angle in degrees; smaller is better, a preference only |
| `thickness_ratio` | Phase-independent geometric fraction; larger or smaller depending on the chosen bounds |

At an assigned cl, lift itself is a requirement, not a second reward. The
policy forbids simultaneous cd and cl_over_cd preferences because they
largely reward the same physical quantity at fixed positive lift. Choose cd
for zero or negative target cl. The signed actual cl/cd is still reported.
All bounds are explicit and finite, distinct, and direction-consistent.

For raw metric x, with user-defined good bound g and bad bound b:

```text
u(x) = clamp((x - b)/(g - b), 0, 1)
normalized_metric_weight_i = w_i / sum(w)
normalized_phase_weight_p = v_p / sum(v)
phase_score_p = 100 * sum(normalized_metric_weight_i * u_i(x_p))
mission_score = sum(normalized_phase_weight_p * phase_score_p)
```

Both sets of weights are independently normalized. Thickness repeats in
each phase's breakdown; because phase weights sum to one, its total weight
is exactly its normalized metric weight, not multiplied by number of phases.
Phase weights express user priorities, not implicit durations, range, fuel,
energy, or mission performance. Bounds saturate at 0 and 1. They are fixed
by policy rather than candidate-set extrema: adding/removing a candidate
does not change another candidate's score. Candidates are ordered by score
descending (rounded to 12 decimal places on the 0–100 scale), then canonical
geometry ID lexicographically to break numerical ties. A score of 100
means all chosen good bounds are met, not that the section is perfect.

The report includes each raw metric, utility, normalized weight,
contribution to phase score, and phase contribution to mission score.
Changing the policy and rerunning permits explicit sensitivity comparisons.
Automatic Pareto fronts, optimization, uncertainty propagation, and design
recommendations beyond the stated preference model are future work.

## Coverage and result contract

See [ranking-result-v1.schema.json](../schemas/ranking-result-v1.schema.json).
Every requested phase must pass target matching and all hard constraints.
Target coverage is the fraction of named phases with a matched prediction;
constraint coverage is the fraction matching target and passing limits.
Neither is model confidence. Rejected candidates have null score/rank:
missing coverage is not a numerical zero, and weights are never renormalized
over surviving phases. Geometry-only exclusions skip all phase predictions
and have zero coverage. Eligible candidates appear in rank order; rejected
candidates follow in geometry-ID order.

- `SUCCESS`: at least one eligible candidate (exit 0; inspect other rejections).
- `NO_ELIGIBLE_CANDIDATES`: all candidates rejected (exit 2).
- `INVALID_MISSION`: mission-level issues prevent a fair comparison (exit 2,
  no candidate evaluations; inspect `mission_issues`).
- `INVALID_INPUT`: malformed request, bad candidate source, unsupported
  schema, duplicate candidate; CLI emits a versioned reason (exit 2).

A report is only a deterministic software calculation for the declared
mission, geometric constraints, preferences and solver. All coefficient
results are Phase 3 predictions, no measurements are invented. Phase 6
must establish physical validation and applicability. Full aircraft lift,
induced drag, performance, range, endurance, stall margin, stability,
structure and trim require separate models. Website demonstrations are
unchanged and are not yet outputs of this engine.

See [software verification](PHASE_5_VERIFICATION.md).

## Experimental cached predictions (Phase 7B)

The optional `--experimental-dataset` mode uses one verified local Phase 7A polar dataset with the same ranking policy and target-lift search. It cannot replace live ranking for engineering decisions: a sample-grid screen found coverage and eligibility differences. See the [Phase 7B verification report](PHASE_7B_VERIFICATION.md) for exact input restrictions, provenance, grid findings and reproduction commands. The default live solver and existing live report shape are unchanged.
