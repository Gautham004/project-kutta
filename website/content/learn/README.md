# Learn: lessons, animations and how to add them

The Learn section is an interactive aerodynamics knowledge base. Lesson text lives here as TOML. `website/scripts/build_learn.py` turns it into complete static pages. Everything runs in the reader's browser: no backend, no accounts, no network calls.

It is separate from the Kutta engine. Nothing here feeds a prediction, a ranking or a stored study.

## Contents

| Category | Lessons |
| --- | --- |
| Flow fundamentals | 9 |
| Aerodynamic forces | 10, plus wave drag shown from the supersonic category |
| Boundary layers | 9 |
| Vortices and wakes | 8 |
| Airfoils and wings | 16, plus swept wings shown from the supersonic category |
| Compressible and supersonic flow | 17 |
| CFD fundamentals | 9 |

The 78 lessons include all 23 topics of the previous Learn page, with their text and their data charts. Old links such as `learn.html#stall` lead to the matching lesson.

Every lesson has a question, an everyday example, an animation with a legend, a plain explanation, something to try, an engineering application, misconceptions, a knowledge check, equations with symbols, units and assumptions, references, and related lessons.

## Animations

Each figure states below the picture whether it is **Calculated**, **Stored predictions** or an **Illustration**.

| Figure | Kind | Model and main assumptions |
| --- | --- | --- |
| `candle`, `onset` | Illustration | Correlated synthetic motion. Heights and distances are not predicted |
| `plate` | Illustration; thickness view calculated | Pohlhausen and one-seventh-power profiles; Blasius and power-law flat-plate thickness |
| `bluff`, `junction`, `stall`, `flap` | Illustration | Flow drawn around shapes. Curves have no scale |
| `vortex`, `wingtip` | Illustration | Prescribed swirling motion |
| `street` | Illustration with calculated readouts | Reynolds number for a 20 mm cylinder in air; Strouhal number from Roshko's fit (NACA 1191) |
| `gas`, `couette`, `pitot`, `reynolds`, `duct`, `pulse` | Calculated | Ideal gas; Newton's law of viscosity; ½ρV² with the standard atmosphere; VL/ν; one-dimensional continuity and Bernoulli; √(γRT) |
| `lines` | Calculated | Exact stream-, path- and streaklines in a uniform oscillating stream |
| `gradient` | Calculated | Pohlhausen profile family |
| `section` | Calculated | Joukowski section in ideal flow with the Kutta condition. No drag, no stall |
| `span` | Calculated | Prandtl lifting line, straight wing, at a fixed CL of 0.5 |
| `spin`, `wake` | Calculated | Rankine vortex; ideal vortex pair with ground images and no decay |
| `waves`, `boom` | Calculated | Uniform still air, μ = arcsin(1/M). The N-shaped trace is idealized |
| `transonic` | Critical Mach calculated, pocket and shock sketched | Prandtl–Glauert with the isentropic critical Cp |
| `shock`, `wedge`, `fan`, `diamond` | Calculated | Normal shock, weak θ-β-M solution, Prandtl–Meyer, shock-expansion theory; γ = 1.4. A detached shock is a sketch without numbers |
| `squeeze`, `heating` | Calculated | Isentropic stagnation density and temperature |
| `sweep` | Calculated | Mₙ = M cos Λ for an endless wing |
| `area` | Illustration | Areas measured from a generic drawing, with a Sears–Haack reference. No drag claim |
| `sbli`, `scales`, `mesh`, `pitch` | Illustration | Sketch; synthetic signal; meshes built for display; spring-and-damper motion |
| `solver`, `refine` | Calculated | Laplace equation by successive over-relaxation; one-dimensional convection–diffusion against its exact solution |
| `traffic` | Illustration | Cars with a fixed rate of arrival, so spacing follows speed. Invented numbers |
| `pond` | Calculated | Circular ripples at one speed, μ = arcsin(1/M), and a straight edge at exactly M = 1. Real water waves are dispersive, and the note says so |
| `pump` | Calculated | Boyle's law for the closed outlet |
| `parcel` | Calculated | Oblique shock and Prandtl–Meyer relations; corners move with the calculated velocity |
| `balance` | Calculated | Linear theory for a thin biconvex section, below and above Mach 1. Not valid near Mach 1. Thickness stops at 8%, so that the nose shock stays attached at Mach 1.4 |
| `faucet` | Illustration with calculated readouts | Reynolds number for water in a 15 mm spout. The stream is drawn |
| `polar` | Stored predictions | NeuralFoil section data already used by the website |

The formulas are in `public/assets/learn/physics.js`. `scripts/test_learn.cjs` compares them with NACA Report 1135 and other reference cases.

## Add a lesson

1. Open `lessons/<category>.toml` and copy an existing `[[lesson]]` block. The order in the file is the order on the page.
2. Give it a new `id`. It becomes the file name.
3. Fill in every field. The build names any that are missing, along with unknown links, terms, references or figures.
4. Run the commands below.

Text accepts `[shown text](lesson-id)`, `[[glossary term]]` or `[[term|shown text]]`, `*emphasis*` and inline formulas between `$` signs. Formulas use the small LaTeX subset described in `scripts/mathml.py`. Put them in single quotes.

Optional fields: `second` (a second animation on the same principle, with `figure`, `title`, `text`, `alt` and if needed `params` and `still`), `params` (settings for the figure), `still` (settings for its preview picture), `explore`, `explore_note` and `study` (a second chart of stored data), `demo` (address and label of a matching page in the demonstrations), `also` (list the lesson in more categories), `keywords` (extra search words).

Sources go in `references.toml` and terms in `glossary.toml`. To add a category, add a `[[category]]` table to `curriculum.toml` and a lesson file with the same name.

```sh
python3 website/scripts/capture_figures.py my-lesson   # needs Playwright with Chromium
python3 website/scripts/build_learn.py
python3 website/scripts/check_site.py
```

## Add an animation

Create `public/assets/learn/figures/<name>.js` and call `KuttaFigure.define("<name>", { ... })`. The comment at the top of `player.js` describes the fields. The player supplies the canvas, play, pause, reset, speed, sliders, readouts, legend, reduced-motion behavior and stopping when off screen. Then use the name as a lesson's `figure`.

- Show one principle. Keep flow direction, colors (`KuttaDraw.COLOR`) and labels consistent with the others.
- Choose `model: "analytic"` only when the motion and numbers follow a stated formula. Otherwise use `"concept"`, and leave out numbers.
- Never describe moving particles as CFD.
- Put a new formula in `physics.js`, with a reference case in `test_learn.cjs`.
- Check it at 360 and 960 px wide. `view.narrow` is true below 620 px.

## Not covered yet

The planned curriculum is complete. Useful additions: cones and conical flow, supersonic inlets and nozzles, shock reflection, delta wings and vortex lift, propellers and rotors, unsteady aerodynamics and flutter, and natural-laminar and supercritical section design.
