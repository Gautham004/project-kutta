# Project Kutta public website

This is a **static companion site**, separate from the desktop application's UI in `frontend/`. It contains the landing page, two fixed mission walkthroughs, aerodynamic fundamentals, an intended-workflow guide, and a release status page. All engineering calculations, ranking, solver execution and database operations belong to the desktop/Python engine.

## Preview

From the repository root:

```sh
python3 -m http.server 8000 --directory website/public
```

Open http://localhost:8000/. Nothing needs to be installed beyond Python for a local preview. The HTML can also be opened directly. Navigation and educational content work without JavaScript; JavaScript only controls the small-screen menu, the header's scroll state, and which already-embedded example section is visible.

## Checks

```sh
python3 website/scripts/check_site.py
node --check website/public/assets/site.js
```

The Python check verifies the page set, internal links and fragments, referenced asset paths, image alternative text, basic page structure and the absence of external runtime assets. The Node command checks JavaScript syntax. These are not a substitute for a full visual and accessibility review.

## Demo data and imagery

- The two mission briefs are fixed, invented educational scenarios. They are **not** completed analyses. Candidate geometry is not ordered by a mission score and aerodynamic outputs remain explicitly unavailable.
- Five original section plots and the perspective illustration are generated from the repository's analytical NACA four-digit generator (v2 at Phase 2C), using 81 cosine-spaced points per side with a closed trailing edge. The SVG comments record the DAT checksum and generator version. No UIUC coordinates, existing prototype's predicted polars, uploaded third-party data or external images are bundled.
- Regenerate the artwork after installing the existing engine from the repository root (not required for hosting): `python3 website/scripts/generate_geometry_art.py`. The generated SVGs are committed as static assets; the browser never generates the coordinates.
- The extrusion is a schematic representation; airflow traces are intentionally decorative and are **not CFD**, pressure or velocity predictions.
- The homepage's historical catalog ingestion counts are traceable to [Phase 2C verification](../docs/PHASE_2C_VALIDATION.md). They do not represent aerodynamic verification and the archive itself is not redistributed.

When Phase 7 can supply validated, precomputed demonstration datasets, replace the pending outputs with fixed reports containing model version, geometry identity, operating conditions, source, predicted/measured classification, scoring method, and limitations. Do not add live analysis to this site.

## GitHub Pages (maintainer-controlled)

The `Publish Kutta website` workflow is included but will **not** run on push or on pull request. No repository settings or deployment are performed just by merging this branch.

1. Review and merge the website pull request.
2. Review the site locally and confirm the public content and assets.
3. In the repository's **Settings → Pages**, select **GitHub Actions** under Build and deployment.
4. Under **Actions → Publish Kutta website → Run workflow**, select `main` and run it manually only when ready to publish. The workflow checks the static files before uploading only `website/public` and deploying to the `github-pages` environment.
5. Open the deployment URL from the workflow. Internal paths are relative so the project-site base path (e.g. `/project-kutta/`) works.
6. Review the rendered site across desktop and mobile, keyboard navigation, fixed example selection, reduced-motion behavior and all release links.

GitHub documentation: [Configure a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

No hosting account, API key, Spline runtime, backend, Node package install, hosted database, or paid service is needed. Site fonts are system fonts, and artwork is original or analytically generated. The website does not alter the repository license or third-party redistribution restrictions.

## Status

Phase 9 site foundation only. Final precomputed performance results, completed application tutorials and desktop release links remain blocked by their corresponding engineering and packaging phases. This branch does not change any engine, schemas, roadmap or desktop files.
