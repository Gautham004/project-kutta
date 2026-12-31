/* Viscosity: a plate dragged over a thin film. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    FLUIDS = {
      air: { mu: 1.81e-5, name: "Air" },
      water: { mu: 1.0e-3, name: "Water" },
      oil: { mu: 0.1, name: "Light engine oil" },
    },
    GAP = 0.001,
    stress = (p) => (FLUIDS[p.fluid].mu * p.speed) / GAP;
  const nice = (v) => (v >= 10 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
  window.KuttaFigure.define("couette", {
    ratio: 0.46,
    narrow: 0.9,
    model: "analytic",
    still: 3,
    warm: 1,
    note: "Newton’s law of viscosity for a 1 mm gap, τ = μU/h, with typical viscosities near 20 °C. The oil value stands for a light grade, and real oils vary a lot with temperature.",
    controls: () => [
      {
        key: "fluid",
        label: "Fluid between the plates",
        options: [
          ["air", "Air"],
          ["water", "Water"],
          ["oil", "Oil"],
        ],
        value: "water",
      },
      {
        key: "speed",
        label: "Speed of the top plate",
        min: 0.1,
        max: 2,
        step: 0.1,
        value: 1,
        format: (v) => v.toFixed(1) + " m/s",
      },
    ],
    legend: () => [
      [C.flow, "Fluid speed at each height"],
      [C.force, "Force needed to keep the plate moving"],
      [C.solid, "Plates", "area"],
    ],
    readouts: (p) => [
      [
        "Dynamic viscosity μ",
        FLUIDS[p.fluid].mu
          .toExponential(1)
          .replace("e-", " × 10⁻")
          .replace(/⁻(\d)/, (_, d) => "⁻" + "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]) + " Pa·s",
      ],
      ["Drag on each square meter", nice(stress(p)) + " N"],
    ],
    init: () => ({ x: 0 }),
    step(s, dt, p) {
      s.x += dt * p.speed * 0.16;
    },
    draw(g, s, p, v) {
      const y0 = v.h * 0.78,
        y1 = v.h * 0.26,
        w = v.w,
        n = 9;
      g.fillStyle = C.body;
      g.fillRect(0, y0, w, 26);
      D.wall(g, 0, y0, w);
      g.fillRect(0, y1 - 26, w, 26);
      D.line(g, 0, y1, w, y1, C.solid, 2);
      for (let i = 0; i < 12; i++) {
        const x = (((i / 12 + s.x) % 1) + 1) % 1;
        D.line(g, x * w, y1 - 26, x * w + 14, y1, C.line, 2);
      }
      for (let i = 0; i <= n; i++) {
        const f = i / n,
          y = D.lerp(y0 - 8, y1 + 8, f);
        for (let j = 0; j < 9; j++) {
          const x = (((j / 9 + s.x * f + i * 0.013) % 1) + 1) % 1;
          D.streak(
            g,
            [
              [x * w - 26 * f * p.speed - 4, y],
              [x * w - 12 * f * p.speed - 2, y],
              [x * w, y],
            ],
            C.flow,
            0.45,
            2.4,
          );
          D.dot(g, x * w, y, 2.6, D.rgba(C.flow, 0.8));
        }
      }
      const px = w * (v.narrow ? 0.3 : 0.42),
        L = 60 + 70 * p.speed;
      D.line(g, px, y0, px, y1, C.muted, 1.2, [4, 4]);
      D.line(g, px, y0, px + L, y1, C.flow, 3);
      for (let i = 1; i <= 5; i++) {
        const y = D.lerp(y0, y1, i / 5);
        D.arrow(g, px, y, px + (L * i) / 5, y, C.flow, 2.4, 9);
      }
      D.text(g, "Moves with the top plate", px + L + 12, y1 + 18, { view: v });
      D.text(g, "Stuck to the bottom plate", px + 14, y0 - 14, { view: v });
      const F = 24 + 34 * D.clamp(Math.log10(stress(p) / 0.001), 0, 5.4) * 0.62;
      D.arrow(g, 20, y1 - 46, 20 + F, y1 - 46, C.force, 4, 12);
      D.text(
        g,
        `Pull needed in ${FLUIDS[p.fluid].name.toLowerCase()}: ${nice(stress(p))} N per m²`,
        20 + F + 12,
        y1 - 46,
        { color: C.force, view: v },
      );
    },
  });
})();
