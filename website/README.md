# Project Kutta public website

A **static companion site** in the original interface design. It is separate from the desktop application's UI in `frontend/`. It contains the landing page, two fixed mission demonstrations, the Learn section with 78 interactive lessons, a desktop tutorial, and release information. Engineering calculations, ranking, solver execution and database operations belong to the desktop/Python engine.

## Preview

From the repository root:

```sh
python3 -m http.server 8000 --directory website/public
```

Open http://localhost:8000/. Python is the only requirement, and the files can also be opened directly. All paths are relative, so the site works under `/project-kutta/`. Without JavaScript, the pages still show the text, ranked tables and tutorial. The interactive viewer, charts and animations need it. Lessons then show a still picture of each animation.

## Structure

| Path | Purpose |
| --- | --- |
| `public/*.html` | The five main pages. Plain HTML, no build step to host |
| `public/learn/` | Generated lesson pages and glossary |
| `content/learn/` | Lesson text, glossary and references. See its [README](content/learn/README.md) for the lesson list, models and how to add lessons and animations |
| `public/assets/view.js`, `chart.js`, `core.js` | Template renderer, charts and drawing helpers |
| `public/assets/home.js`, `scene.js` | Landing page and its canvas scene, with `scene.webp` as the still fallback |
| `public/assets/demos.js` | Read-only viewer for the stored studies |
| `public/assets/learn/` | Lesson pages: formulas (`physics.js`), drawing helpers, animation player, one file per figure, and still pictures |
| `public/assets/learn/explore.js`, `teaching.js` | Second, data-based chart of some lessons |
| `public/assets/data/` | Generated data. Edit only `topics.js` by hand. It holds the short texts beside the demonstrations |
| `scripts/build_static.py` | Writes the shared header, footer and static tables into the main pages |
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

The Python check covers the page set, links and anchors, image alternative text, script syntax, stale generated pages, lesson pictures, the lesson formulas (when Node.js is present), and the absence of external assets and network calls. It also checks that the stored studies are complete, in rank order, within the engine's limits, and built only from analytical NACA sections. It does not replace a visual and accessibility review.

## Demonstration data

- **Missions.** Two example aircraft from the interface design: a long-endurance UAV and a general aviation aircraft. They are not real aircraft.
- **Geometry.** 42 NACA four-digit sections from the engine's own generator: every camber from 0 to 6% at 40% chord with every thickness from 6 to 21% in steps of 3. No UIUC or other third-party coordinates are used.
- **Coefficients.** Predicted by NeuralFoil through the engine's adapter, at the exact Reynolds and Mach number of each case. Values are interpolated only between whole degrees of angle of attack. Nothing is measured or validated.
- **Ranking.** The interface design's deterministic grading method, kept in `scripts/demo_data/grading.cjs`. **It is not the Kutta ranking engine**, which is roadmap Phase 5. Replace the stored studies with that engine's output once it is verified.
- **Maximum lift.** `cl,max` and stall values are lower-confidence and tend to be overpredicted. The pages say so.

To regenerate everything (needs Node.js and the optional solver):

```sh
python -m pip install -e "./engine[aero]"
python website/scripts/demo_data/generate.py
python website/scripts/demo_data/generate_scene.py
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
