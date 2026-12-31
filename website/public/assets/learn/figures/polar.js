/* Stored section predictions, replayed as an angle-of-attack sweep. Needs data/learn.js. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    FIRST = -8,
    NAMES = {
      naca4412: "NACA 4412",
      naca2412: "NACA 2412",
      naca0012: "NACA 0012",
      naca6409: "NACA 6409",
      naca4418: "NACA 4418",
      naca2415: "NACA 2415",
    },
    stored = () => window.KUTTA_LEARN,
    get = (p) => stored().polars[p.section][stored().reynolds.indexOf(+p.re)],
    at = (list, a) => {
      const i = D.clamp(a - FIRST, 0, list.length - 1.001),
        k = Math.floor(i);
      return D.lerp(list[k], list[k + 1], i - k);
    },
    sign = (v, n) => v.toFixed(n).replace("-", "−"),
    SPAN = [-6, 14];
  const shape = D.remember((p) => {
    const d = p.section.slice(4);
    return D.foil(+d.slice(2) / 100, +d[0] / 100, +d[1] / 10 || 0.4);
  });
  window.KuttaFigure.define("polar", {
    ratio: 0.52,
    narrow: 1.35,
    model: "stored",
    still: 5.6,
    warm: 2,
    note: "Predictions from NeuralFoil, computed offline and stored with this website. They describe a two-dimensional section, not a whole aircraft, and they are predictions and not measurements. Values near and beyond the lift peak are the least certain.",
    controls: (p) => [
      {
        key: "section",
        label: "Section",
        options: ["naca0012", "naca2412", "naca4412", "naca6409"].map((k) => [k, NAMES[k].slice(5)]),
        value: p.section0 || "naca2412",
      },
      {
        key: "re",
        label: "Reynolds number",
        options: [
          ["200000", "200k"],
          ["1000000", "1M"],
          ["6000000", "6M"],
        ],
        value: "1000000",
      },
    ],
    legend: () => [
      [C.solid, "Stored prediction for this section"],
      [C.force, "Current angle of attack", "dot"],
      [C.low, "Line from zero: a steeper line means better L/D"],
    ],
    readouts: (p, s) => {
      const q = get(p),
        a = s ? s.a : 4,
        cl = at(q.cl, a),
        cd = at(q.cd, a);
      return [
        ["Angle of attack", sign(a, 0) + "°"],
        ["Section cl", sign(cl, 2)],
        ["Section cd", cd.toFixed(4)],
        ["Section L/D", sign(cl / cd, 0)],
      ];
    },
    live: true,
    init: () => ({ t: 0, a: 4 }),
    step(s, dt) {
      s.t += dt;
      s.a = D.lerp(SPAN[0], SPAN[1], 0.5 - 0.5 * Math.cos(s.t * 0.42));
    },
    draw(g, s, p, v) {
      const q = get(p),
        F = shape(p),
        W = v.narrow ? v.w : v.w * 0.36,
        H = v.narrow ? v.h * 0.26 : v.h,
        S = W * (v.narrow ? 0.55 : 0.72),
        a = (s.a * Math.PI) / 180,
        put = (z) => {
          const x = z[0] - 0.4,
            y = z[1];
          return [
            W * 0.48 + (x * Math.cos(a) + y * Math.sin(a)) * S,
            H * 0.5 - (y * Math.cos(a) - x * Math.sin(a)) * S,
          ];
        },
        cl = at(q.cl, s.a),
        cd = at(q.cd, s.a);
      for (let i = 0; i < 5; i++) {
        const y = H * (0.2 + i * 0.15);
        if (Math.abs(y - H / 2) > 2) D.arrow(g, 10, y, 44, y, D.rgba(C.flow, 0.7), 2, 7);
        else D.arrow(g, 10, y, 44, y, C.flow, 2, 7);
      }
      D.path(g, F.outline.map(put), { close: true, fill: C.body, color: C.solid, width: 2 });
      const Q = put([0.25, 0.01]);
      D.arrow(g, Q[0], Q[1], Q[0], Q[1] - cl * H * (v.narrow ? 0.22 : 0.15), C.force, 4, 11);
      D.arrow(g, Q[0], Q[1], Q[0] + 14 + cd * 700, Q[1], C.high, 4, 10);
      D.text(g, "cl", Q[0] - 12, Q[1] - cl * H * 0.13, { align: "right", color: C.force });
      D.text(g, "cd (× 5)", Q[0] + 24 + cd * 700, Q[1] + 16, { color: C.high, view: v });
      D.text(
        g,
        NAMES[p.section] + ", Re " + (p.re / 1e6 >= 1 ? p.re / 1e6 + "M" : p.re / 1e3 + "k"),
        14,
        20,
        { weight: 600 },
      );
      const idx = Array.from({ length: SPAN[1] - SPAN[0] + 1 }, (_, i) => SPAN[0] + i - FIRST),
        top = 1.8,
        box = v.narrow
          ? [
              { x: 46, y: H + 26, w: v.w - 66, h: v.h * 0.25 },
              { x: 46, y: H + v.h * 0.25 + 90, w: v.w - 66, h: v.h * 0.25 },
            ]
          : [
              { x: W + 44, y: 46, w: v.w * 0.255, h: v.h - 98 },
              { x: W + v.w * 0.255 + 92, y: 46, w: v.w - W - v.w * 0.255 - 116, h: v.h - 98 },
            ];
      D.plot(g, box[0], {
        x: SPAN,
        y: [-0.8, top],
        xTicks: [-5, 0, 5, 10],
        yTicks: [-0.5, 0, 0.5, 1, 1.5],
        curves: [{ points: idx.map((i) => [i + FIRST, q.cl[i]]), color: C.solid }],
        mark: [s.a, cl],
        xLabel: "Angle of attack, degrees",
        yLabel: "Section cl",
      });
      const R = D.plot(g, box[1], {
        x: [0, 0.04],
        y: [-0.8, top],
        xTicks: [0, 0.01, 0.02, 0.03],
        yTicks: [-0.5, 0, 0.5, 1, 1.5],
        curves: [{ points: idx.map((i) => [q.cd[i], q.cl[i]]).filter((z) => z[0] <= 0.04), color: C.solid }],
        xLabel: "Section cd",
        yLabel: "Section cl",
      });
      if (cl > 0.05 && cd < 0.04) {
        D.line(g, R.X(0), R.Y(0), R.X(cd), R.Y(cl), C.low, 2.2);
      }
      if (cd < 0.04) D.dot(g, R.X(cd), R.Y(cl), 6, C.force, C.solid, 1.5);
    },
  });
})();
