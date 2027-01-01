# Project Kutta public website

A **static companion site** in the original interface design. It is separate from the desktop application's UI in `frontend/`. It contains the landing page, two fixed mission demonstrations, the Learn section with 78 interactive lessons, a desktop tutorial, a page on verification and validation, and release information with the roadmap. Engineering calculations, ranking, solver execution and database operations belong to the desktop/Python engine.

## Preview

From the repository root:

```sh
python3 -m http.server 8000 --directory website/public
```

Open http://localhost:8000/. Python is the only requirement, and the files can also be opened directly. All paths are relative, so the site works under `/project-kutta/`. Without JavaScript, the pages still show the text, ranked tables and tutorial. The interactive viewer, charts and animations need it. Lessons then show a still picture of each animation.

## Structure

| Path | Purpose |
| --- | --- |
| `public/*.html` | The six main pages. Plain HTML, no build step to host |
| `public/learn/` | Generated lesson pages and glossary |
| `content/learn/` | Lesson text, glossary and references. See its [README](content/learn/README.md) for the lesson list, models and how to add lessons and animations |
| `public/assets/view.js`, `chart.js`, `core.js` | Template renderer, charts and drawing helpers |
| `public/assets/home.js`, `scene.js` | Landing page and its canvas scene, with `scene.webp` as the still fallback |
| `public/assets/demos.js` | Read-only viewer for the stored studies |
| `public/assets/learn/` | Lesson pages: formulas (`physics.js`), drawing helpers, animation player, one file per figure, and still pictures |
| `public/assets/studies/` | The mission and policy files that the ranking engine read for the demonstrations |
| `public/assets/learn/explore.js`, `teaching.js` | Second, data-based chart of some lessons |
| `public/assets/data/` | Generated data. Edit only `topics.js` by hand. It holds the short texts beside the demonstrations |
| `scripts/build_static.py` | Writes the shared header, footer and static tables into the main pages |
| `scripts/validation_data.py`, `validation_data.json`, `validation_page.py` | Freeze the experimental comparison and draw the Verification page from it |
| `scripts/build_learn.py`, `mathml.py` | Build the Learn pages from `content/learn/` |
| `scripts/capture_figures.py` | Takes the still picture of each animation. Needs Playwright |
| `scripts/test_learn.cjs` | Compares the lesson formulas with published values |
| `scripts/demo_data/` | Offline generation of the stored studies and scene |

After regenerating data, editing lessons, or changing the header or footer, run:

```sh
python3 website/scripts/build_static.py
python3 website/scripts/build_learn.py
```

## Checks

```sh
python3 website/scripts/check_site.py
node website/scripts/test_learn.cjs
node --check website/public/assets/site.js
```

The Python check covers the page set, links and anchors, image alternative text, script syntax, stale generated pages, lesson pictures, the lesson formulas (when Node.js is present), and the absence of external assets and network calls. It also checks that the stored studies are complete, in rank order, within the engine's and the study's limits, and built only from analytical NACA sections. The figures on the Verification page must match `docs/PHASE_6B_VERIFICATION.md` and the frozen NASA rows. It does not replace a visual and accessibility review.

## Demonstration data

- **Missions.** Two example aircraft from the interface design: a long-endurance UAV and a general aviation aircraft. They are not real aircraft.
- **Geometry.** 42 NACA four-digit sections from the engine's own generator: every camber from 0 to 6% at 40% chord with every thickness from 6 to 21% in steps of 3. No UIUC or other third-party coordinates are used.
- **Ranking.** Each study is the output of the Phase 5 ranking engine (`kutta_core.ranking`) for the mission and policy files in `public/assets/studies/`. The website's old grading method has been removed. Limits, scoring bounds and weights were chosen for these examples. They are not recommendations.
- **General aviation phases.** This study covers climb, cruise and loiter. With clean takeoff and landing included, none of the 42 sections is eligible under this study's targets, bounds, solver settings and confidence policy. That says nothing about whether a real aircraft needs flaps. I removed the two phases after seeing that result. The page says so and keeps the original run as a sensitivity case.
- **Coefficients.** Predicted by NeuralFoil through the engine's adapter, at the exact Reynolds and Mach number of each phase. Nothing on the demonstrations page is measured.
- **Additions for display.** Sensitivity cases and input sweeps are further runs of the same engine with one input changed. Explanations, near ties (3 points) and Pareto comparisons are derived from its results by `generate.py`. They are not engine features and do not affect a score.

To regenerate everything (needs the optional solver, about six minutes):

```sh
python -m pip install -e "./engine[aero]"
python website/scripts/demo_data/generate.py
python website/scripts/demo_data/generate_scene.py
python website/scripts/build_static.py
```

You can check a study against the engine directly. The Overview tab of each demonstration shows the full command.

## Verification page

`validation.html` reports the Phase 6 comparisons. The solver is not experimentally validated, and the page must keep saying so.

- **NASA TM 4074, NACA 0012.** Measured points are shown one by one. The data file is already in `verification/reference_cases/`, as a US government work curated under CC0. `validation_data.py` runs the engine's own comparison and freezes the result.
- **UIUC, NACA 2414 and 2415.** Only the summary values of the committed report are shown. Do not add measured points until the redistribution terms of the source are met.

```sh
python website/scripts/validation_data.py
python website/scripts/build_static.py
```

## What runs in the browser

The demonstrations select, sort, filter and plot stored values. They never predict or rank. The Learn section evaluates textbook formulas and small classroom calculations as sliders move. Every figure says whether it is calculated, an illustration or a stored prediction, and none feeds a study. Finished lessons, bookmarks and the chosen level of detail stay in the reader's browser (`store.js`).

The landing airflow is decorative. Its trails come from a friction-free panel solution and are not CFD.

## GitHub Pages (maintainer-controlled)

The `Publish Kutta website` workflow does **not** run on push or on pull request.

1. Review and merge the website pull request.
2. In **Settings → Pages**, select **GitHub Actions** under Build and deployment.
3. Under **Actions → Publish Kutta website → Run workflow**, select `main` when ready to publish. The workflow checks the files, then uploads only `website/public`.
4. Open the deployment URL and review it on desktop and mobile.

GitHub documentation: [Configure a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

No backend, account, API key, subscription or package install is needed to host the site. Licenses of bundled assets are listed in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).
