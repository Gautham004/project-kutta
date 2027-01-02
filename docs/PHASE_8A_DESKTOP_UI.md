# Phase 8A: desktop UI design and prototype

**Status: prototype.** The interface runs in a browser from `frontend/` and replays recorded output of the
Python engine. It is not connected to the engine, not packaged, and not tested on Windows or in pywebview.
Nothing in this phase changes the engine, the schemas, the database, or the website.

![Ranking workspace](images/phase-8a/ranking.png)

## What the data is

| Kind | Where it appears | What it is |
| --- | --- | --- |
| Recorded | Mission results, rankings, polars, catalog, datasets, shard reports | Real output of the `kutta` commands listed in `frontend/src/fixtures/provenance.json`, recorded with NeuralFoil 0.4.10 |
| Constructed | Seven sample coordinate files, one altered source file, one damaged shard, the strict and the failing missions | Inputs made to show import results, a failed integrity check and error states. The engine's answers to them are real |
| Simulated | Waiting times, and the pace of shard generation | Only the timing. Each step shows a report that the engine produced |

All coefficients are predictions for two-dimensional sections. Physical validity is **not established**: the
comparisons in [Phase 6A](PHASE_6_VERIFICATION.md) and [Phase 6B](PHASE_6B_VERIFICATION.md) failed their
screens as a whole. The status bar says this in every workspace.

The prototype makes no aerodynamic calculation. It converts units for display, sorts and filters lists, adds
file sizes, and scales drawings. Polars are stored with five significant digits to limit their size.
If an input has no recording, the prototype says so and shows no number.

## Design

The user interface keeps the layout of the earlier Kutta Desktop design, its airfoil mark, Geist and Geist Mono type,
and the pink accent. That design was dark. This phase asked for light mode, so the same roles now have
light values. Every color is a token at the top of `frontend/src/styles.css`.

- Pink marks the main action and the current selection, nothing else.
- Blue-tinted areas hold values from the engine. White fields hold inputs.
- Status always has a sign and a word, never color alone.
- Numbers use Geist Mono with aligned digits. There are no gradients or decorative images.
- Up to four sections or runs are drawn at once. Each has its own color and its own line pattern, and keeps both
  while others change. The four colors passed a contrast and color-blindness check on white.
- Small open circles are low-confidence predictions. A ring is the point matched to a phase's target cl.
- When an input changes, results that depend on it are hidden and marked out of date.

## Workspaces

### Mission

Flight phases with their atmosphere, lift and section target; limits that a section must meet; scoring weights.
Aircraft CL and section cl stay in separate columns.

![Flight phases](images/phase-8a/mission.png)
![Airfoil requirements](images/phase-8a/mission-requirements.png)
![Scoring preferences](images/phase-8a/mission-scoring.png)

### Airfoil Library

Search, filter and sort; choose candidates; read the geometry check and every source record. Import always
starts with a check that stores nothing.

![Library](images/phase-8a/library.png)
![Import check](images/phase-8a/library-import.png)

### Ranking

Eligible and rejected sections, points by phase and measure, predictions at the target cl, and how the lift
search ended. Confidence is described as the chance that XFOIL converges, not as accuracy.

![Rejected section](images/phase-8a/ranking-rejected.png)

### Comparison

Outlines on one scale, then lift, drag polar, pitching moment and L/D for a chosen flight phase. One reading line
moves through all four charts.

![Comparison](images/phase-8a/comparison.png)
![Curves](images/phase-8a/comparison-curves.png)

### Workbench

Reynolds number, Mach number, Ncrit, trips and model size for one section, with up to four runs on one chart. It
draws no flow field and no pressures, because the engine predicts none.

![Workbench](images/phase-8a/workbench.png)

### Dataset Manager

Catalog audit, polar datasets with lookups, shard generation, and storage.

![Catalog](images/phase-8a/datasets-catalog.png)
![Polar datasets](images/phase-8a/datasets-polars.png)
![Shard generation](images/phase-8a/datasets-shards.png)
![Damaged shard](images/phase-8a/datasets-damaged.png)
![Storage](images/phase-8a/datasets-storage.png)

### Projects and Settings

Projects can be created, renamed, saved for the session, exported to a file and opened from one. Settings holds the solver
state, its limits, the model size and the units.

![Projects](images/phase-8a/projects.png)
![Settings](images/phase-8a/settings.png)

### States

| State | Picture |
| --- | --- |
| An input changed after the calculation | [out of date](images/phase-8a/state-out-of-date.png) |
| No recording for these inputs (prototype only) | [not recorded](images/phase-8a/state-not-recorded.png) |
| No section meets every limit | [none eligible](images/phase-8a/state-none-eligible.png) |
| The engine refuses the mission | [refused mission](images/phase-8a/state-refused-mission.png) |

## Proposed UI-to-engine integration

This is a proposal for review. None of it is implemented.

```text
React workspaces
      |  EngineClient (frontend/src/engine/client.ts)
      |
      +-- RecordedEngine      Phase 8A, replays files
      +-- LocalEngine         proposed: calls window.pywebview.api
                |  JSON text, one envelope
          Python bridge       proposed: new module beside kutta_core
                |  plain function calls
          kutta_core          existing and unchanged
                |
          SQLite catalog, dataset files, NeuralFoil
```

The workspaces import only `EngineClient` types and would not change, except for the three sample-only calls of
`RecordedEngine`: `runs()`, `damagedShards()` and `study()`.

### Calls

| `EngineClient` | Engine function today | Contract | Missing today |
| --- | --- | --- | --- |
| `solver()` | `NeuralFoilSolver`, as in `kutta aero status` | none | schema |
| `catalog()` | `audit_catalog`, `read_airfoil`, `database_stats`, `source_registry` | `catalog-audit-v1` for the audit | schemas for the rest; one call that returns all outlines |
| `calculateMission()` | `mission_from_dict`, `calculate_mission` | `mission-v1` in | result schema |
| `rank()` | `policy_from_dict`, `from_database`, `rank_mission` | `ranking-policy-v1` in, `ranking-result-v1` out | progress and cancellation |
| `polar()` | `catalog_section`, `alpha_grid`, `run_sweep` | none | result schema |
| `datasets()` | `PolarDataset`, `load_plan`, `lookup_shards` | `polar-dataset-manifest-v1`, `polar-shard-plan-v1`, `polar-query-result-v1` | a list of known datasets |
| `inspectShards()` | `inspect_shards` | none | report schema |
| `buildShards()` | `build_shards(..., max_new_shards=1)`, repeated | none | job handling in the bridge |
| import (not in `EngineClient` yet) | `validate_provider`, then `import_provider` | none | report schema |
| projects (not in `EngineClient` yet) | none | none | schema, storage and migrations |

TypeScript types for the contracts with a schema are generated from `/schemas`; `npm run check` fails if they differ.
Types for the others are written by hand in `frontend/src/contracts/engine.ts` and should be replaced once schemas exist.

### Envelope

Each call would send and receive JSON text with a version, so an old window cannot misread a new engine:

```json
{ "bridge_version": 1, "id": "7f3a", "method": "calculate_mission", "params": { "mission": {} } }
```

```json
{ "bridge_version": 1, "id": "7f3a", "ok": false,
  "error": { "code": "INVALID_INPUT", "message": "phase_weights must exactly match mission phase names" } }
```

Python validates every request with its existing readers. The interface's own schema check only gives
earlier feedback on opened files.

### Results and errors

An engine answer that says "no" is a result, not an error. The two must not be mixed.

| Engine outcome | In the interface |
| --- | --- |
| `SUCCESS` | Show the values |
| `LOW_CONFIDENCE` | Show as an open circle with a warning. Never treat as usable |
| `UNSUPPORTED_CONDITION` and other failed points | Show the reason, no value |
| `NO_ELIGIBLE_CANDIDATES`, `INVALID_MISSION` | Result screens with the reasons |
| `OUTSIDE_ENVELOPE`, `UNUSABLE_NODE` | Show the reason. Do not fall back to another source silently |
| `MissionInputError`, `RankingInputError`, `GeometryError`, `DatasetError` | `INVALID_INPUT`, next to the action that caused it |
| NeuralFoil not installed | `SOLVER_UNAVAILABLE`. Library, projects and datasets still work |
| The bridge does not answer | `ENGINE_UNAVAILABLE` |

### Long work

- Rankings, polars, imports and shard builds run outside the window's thread. The bridge returns a job ID,
  sends progress events, and accepts a cancel request.
- Shards can already stop safely between files, because each call can build one. The interface offers "Stop after
  this shard", not an immediate stop.
- `rank_mission` reports no progress and cannot be interrupted. Options: run it in a separate process that can be ended, or add
  an optional progress callback to the engine in its own reviewed change.
- SQLite connections belong to one thread, so each job opens its own.
- Each result keeps the exact inputs it came from. A late answer to old inputs is shown as out of date.

### Files

The prototype uses browser downloads and file pickers. The shell would use native dialogs, pass only the chosen
path to Python, and let Python read and write. The window would load only local files, and would have no general file access.

### Project file

The prototype exports a **draft** file, marked `kutta_project_draft: 0`. It contains the existing mission and
ranking-policy documents unchanged, and refers to sections by geometry ID, which does not depend on the database. Results
are left out. Before use it needs a schema in `/schemas`, a version policy, and a decision on
whether to embed coordinates whose license is known. It should also record the catalog, solver and dataset versions.

## Limits of this prototype

- Only the sample projects have answers. Changing a calculated input leads to "no answer for these inputs".
- Import shows a real check report but stores nothing.
- Projects last until the window closes.
- Rankings use the recorded `large` model. The model setting applies to Workbench and Comparison, where
  other sizes have almost no recordings.
- Checked in Chromium on Linux at 1100×700, 1440×900 and 1920×1080. The smallest supported width is 980 pixels.
- `ajv` builds its validators at run time, which a strict content security policy would block. Generate them at
  build time before packaging.

## Decisions for the owner

1. Is light mode the only theme, or should the earlier dark theme return as an option?
2. Which process model should the bridge use for rankings?
3. What belongs in the project file, and where should projects and datasets be stored?

## Checks

```bash
cd frontend && npm ci && npm run check
```

The tests compare the recordings with `/schemas`, check that the recorded engine refuses changed inputs, test
project files and units, and look for gradients and outside addresses in the source. axe-core 4 found no
accessibility violations in any workspace or tab at 1440×900; that does not replace a test with a screen reader.
