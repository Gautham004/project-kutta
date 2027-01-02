# Desktop application UI (Phase 8A prototype)

A prototype of the Kutta Desktop interface in React and TypeScript. It shows the eight planned
workspaces with **recorded output of the real Python engine**. It does not call the engine, it makes no
aerodynamic calculation, and it is not packaged. The design and the proposed engine interface are
described in [Phase 8A](../docs/PHASE_8A_DESKTOP_UI.md).

## Run it

Needs Node.js 22.12 or later.

```bash
cd frontend
npm ci
npm run dev      # then open http://localhost:5180
```

| Command | What it does |
| --- | --- |
| `npm run check` | Compares the types with `/schemas`, then type check, tests and production build |
| `npm run contracts` | Generates `src/contracts/generated.ts` from `/schemas` |
| `python scripts/record_fixtures.py` | Records the sample data again. Needs the engine with its `aero` extra; about 75 seconds |
| `python scripts/capture_screens.py` | Takes the pictures in `docs/images/phase-8a`. Needs Pillow, Playwright with Chromium and a finished build |

## Where things are

| Path | Contents |
| --- | --- |
| `src/engine/client.ts` | `EngineClient`, the only way the interface reaches the engine |
| `src/engine/recorded.ts` | The prototype's client. It replays recordings and refuses everything else |
| `src/contracts/` | Types generated from `/schemas`, and types for engine output that has no schema yet |
| `src/workspaces/` | One file for each workspace |
| `src/ui/` | Shared controls, outlines and charts |
| `src/styles.css` | The light theme. All colors are tokens at the top |
| `src/fixtures/` | Recorded engine output. `provenance.json` lists the exact commands |

## Rules

- Calculations, ranking and database work stay in the Python engine. The interface converts units for
  display and sorts or filters lists.
- Stored and sent values are always SI.
- If the engine has no answer, the interface says so. It never estimates.
