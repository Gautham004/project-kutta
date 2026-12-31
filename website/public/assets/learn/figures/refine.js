/* Grid refinement on a problem with an exact solution: steady 1D convection and diffusion. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    PE = 20,
    exact = (x) => (Math.exp(PE * (x - 1)) - Math.exp(-PE)) / (1 - Math.exp(-PE));
  function solve(n, scheme) {
    const h = 1 / n,
      a = [],
      b = [],
      c = [],
      d = [];
    for (let i = 1; i < n; i++) {
      const up = scheme === "upwind";
      a.push(-(up ? PE / h : PE / (2 * h)) - 1 / (h * h));
      b.push((up ? PE / h : 0) + 2 / (h * h));
      c.push((up ? 0 : PE / (2 * h)) - 1 / (h * h));
      d.push(i === n - 1 ? -c[i - 1] : 0);
    }
    for (let i = 1; i < b.length; i++) {
      const m = a[i] / b[i - 1];
      b[i] -= m * c[i - 1];
      d[i] -= m * d[i - 1];
    }
    const x = new Array(b.length);
    for (let i = b.length - 1; i >= 0; i--) x[i] = (d[i] - (i < b.length - 1 ? c[i] * x[i + 1] : 0)) / b[i];
    const u = [0, ...x, 1],
      error = Math.sqrt(u.reduce((s, q, i) => s + (q - exact(i / n)) ** 2, 0) / (n + 1));
    return { u, error };
  }
  const SIZES = [6, 9, 13, 20, 30, 45, 68, 100],
    all = {};
  ["central", "upwind"].forEach((k) => (all[k] = SIZES.map((n) => solve(n, k))));
  const order = (k, i) =>
    Math.log(all[k][i].error / all[k][Math.min(7, i + 1)].error) /
    Math.log(SIZES[Math.min(7, i + 1)] / SIZES[i]);
  window.KuttaFigure.define("refine", {
    ratio: 0.52,
    narrow: 1.35,
    model: "analytic",
    still: 0,
    warm: 0,
    solve,
    note: "A real calculation in your browser: steady convection and diffusion in one dimension with a Péclet number of 20. The exact answer is known, so the error can be measured. Flow over an aircraft has no such exact answer.",
    controls: () => [
      {
        key: "cells",
        label: "Number of cells",
        min: 0,
        max: 7,
        step: 1,
        value: 1,
        format: (v) => String(SIZES[v]),
      },
      {
        key: "scheme",
        label: "Numerical scheme",
        options: [
          ["central", "Second order"],
          ["upwind", "First order"],
        ],
        value: "central",
      },
    ],
    legend: () => [
      [C.muted, "Exact solution"],
      [C.force, "Calculated on this mesh"],
      [C.flow, "Error on every mesh, second order"],
      [C.aux, "Error on every mesh, first order", "dash"],
    ],
    readouts: (p) => [
      ["Typical error on this mesh", (100 * all[p.scheme][p.cells].error).toFixed(p.cells > 3 ? 2 : 1) + "%"],
      [
        "Observed order between meshes",
        p.cells < 7 ? order(p.scheme, p.cells).toFixed(1) : order(p.scheme, 6).toFixed(1),
      ],
    ],
    init: () => ({ t: 0, at: 1 }),
    step(s, dt, p) {
      s.t += dt;
      s.at += (p.cells - s.at) * Math.min(1, dt * 6);
    },
    change(s, p) {
      s.at = D.lerp(s.at, p.cells, 0.3);
    },
    draw(g, s, p, v) {
      const n = SIZES[p.cells],
        k = all[p.scheme][p.cells],
        a = v.narrow
          ? { x: 44, y: 44, w: v.w - 64, h: v.h * 0.36 }
          : { x: 48, y: 46, w: v.w * 0.52, h: v.h - 100 },
        b = v.narrow
          ? { x: 54, y: v.h * 0.36 + 118, w: v.w - 74, h: v.h * 0.64 - 168 }
          : { x: v.w * 0.52 + 122, y: 46, w: v.w * 0.48 - 146, h: v.h - 100 },
        A = D.plot(g, a, {
          x: [0, 1],
          y: [-0.4, 1.1],
          xTicks: [0, 0.5, 1],
          yTicks: [0, 0.5, 1],
          curves: [
            { points: Array.from({ length: 101 }, (_, i) => [i / 100, exact(i / 100)]), color: C.muted },
            { points: k.u.map((q, i) => [i / n, D.clamp(q, -0.4, 1.1)]), color: C.force },
          ],
          xLabel: "Position",
          yLabel: "Solution",
        });
      for (let i = 0; i <= n; i++) D.line(g, A.X(i / n), a.y + a.h, A.X(i / n), a.y + a.h - 8, C.solid, 1);
      if (n <= 45)
        k.u.forEach((q, i) => D.dot(g, A.X(i / n), A.Y(D.clamp(q, -0.4, 1.1)), 3.6, C.force, C.back, 1));
      const hop = (s.t * 0.25) % 1;
      D.dot(g, A.X(hop), a.y + a.h - 4, 3, C.high);
      const L = Math.log10,
        pts = (z) => SIZES.map((m, i) => [L(m), L(all[z][i].error)]),
        B = D.plot(g, b, {
          x: [0.7, 2.1],
          y: [-4, 0],
          curves: [
            { points: pts("central"), color: C.flow },
            { points: pts("upwind"), color: C.aux, dash: [6, 4] },
          ],
          yLabel: "Error, logarithmic",
        });
      D.text(g, "Number of cells, logarithmic", b.x + b.w / 2, b.y + b.h + 32, {
        align: "center",
        size: 12,
        color: C.muted,
        plate: false,
      });
      [10, 30, 100].forEach((m) =>
        D.text(g, m, B.X(L(m)), b.y + b.h + 13, {
          align: "center",
          size: 11,
          mono: true,
          color: C.muted,
          plate: false,
        }),
      );
      [
        [0, "100%"],
        [-1, "10%"],
        [-2, "1%"],
        [-3, "0.1%"],
      ].forEach(([e, t]) =>
        D.text(g, t, b.x - 8, B.Y(e), { align: "right", size: 11, mono: true, color: C.muted, plate: false }),
      );
      const list = pts(p.scheme),
        f = D.clamp(s.at, 0, 6.999),
        i = Math.floor(f);
      D.dot(
        g,
        B.X(D.lerp(list[i][0], list[i + 1][0], f - i)),
        B.Y(D.lerp(list[i][1], list[i + 1][1], f - i)),
        7,
        C.force,
        C.solid,
        1.5,
      );
    },
  });
})();
