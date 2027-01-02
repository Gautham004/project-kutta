/* Pressures on a thin biconvex section below and above Mach 1, from linear theory. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    B = window.KuttaPhysics.biconvex;
  window.KuttaFigure.define("balance", {
    ratio: 0.56,
    narrow: 1.15,
    model: "analytic",
    still: 1,
    note: "Linear theory for a thin biconvex section without lift or friction: Prandtl–Glauert below Mach 1, Ackeret above it. The values are estimates for small disturbances, not design predictions, and they are roughest for thick sections at Mach 1.4. The theory fails close to Mach 1, so the control skips that range. Below Mach 1 it gives infinite pressure at the two sharp edges, and the picture leaves those points out. Above Mach 1 the pressure there is finite.",
    controls: () => [
      {
        key: "mach",
        label: "Mach number",
        value: 0.6,
        options: [
          [0.3, "0.3"],
          [0.6, "0.6"],
          [1.4, "1.4"],
          [2, "2"],
          [3, "3"],
        ],
      },
      {
        key: "thickness",
        label: "Thickness",
        min: 4,
        max: 8, // thicker sections would detach the nose shock at Mach 1.4
        step: 1,
        value: 6,
        format: (x) => x + "% of chord",
      },
    ],
    legend: () => [
      [C.high, "Pressure above that of the free stream"],
      [C.low, "Pressure below that of the free stream"],
      [C.force, "Resulting drag"],
    ],
    readouts: (p) => [
      ["Front half", p.mach > 1 ? "pushes backward" : "pulls forward and pushes backward"],
      ["Rear half", p.mach > 1 ? "pulls backward" : "mirrors the front and cancels it"],
      p.mach > 1
        ? ["Wave drag, linear-theory estimate", B.drag(p.thickness / 100, p.mach).toFixed(4)]
        : ["Pressure drag in this ideal model", "0, unlike a real section"],
    ],
    init: () => ({ t: 0 }),
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      const tau = p.thickness / 100,
        fast = p.mach > 1,
        W = v.w * (v.narrow ? 0.7 : 0.56),
        x0 = (v.w - W) / 2,
        cy = v.h * (v.narrow ? 0.3 : 0.36),
        X = (x) => x0 + x * W,
        yOf = (x) => 2 * tau * x * (1 - x);
      const top = v.h * (v.narrow ? 0.66 : 0.76);
      g.save();
      g.beginPath();
      g.rect(0, 0, v.w, top - 30);
      g.clip();
      const wave = (x, m, color, width) => {
        const L = v.h * 0.34,
          y = cy - m * yOf(x) * W;
        D.line(g, X(x), y, X(x) + L * Math.sqrt(p.mach ** 2 - 1), y - m * L, color, width);
      };
      if (fast)
        [1, -1].forEach((m) => {
          wave(0, m, C.high, 3);
          wave(1, m, C.high, 3);
          [0.25, 0.4, 0.55, 0.7].forEach((x) => wave(x, m, C.low, 1));
        });
      // Air drifting past. Below Mach 1 the streamlines bulge and return; above it they follow the surface inside the waves.
      for (let i = 0; i < 6; i++)
        [1, -1].forEach((m) => {
          const base = (0.05 + 0.075 * i) * v.h,
            pts = [];
          for (let j = 0; j <= 80; j++) {
            const sx = (j / 80) * v.w;
            let x = (sx - x0) / W,
              lift;
            if (fast) {
              x -= ((base / W) * Math.sqrt(p.mach ** 2 - 1));
              lift = x > 0 && x < 1 ? yOf(x) * W : 0;
            } else {
              const d = (base / W) * Math.sqrt(1 - p.mach ** 2);
              lift = 0;
              for (let q = 0; q < 20; q++) {
                const xi = (q + 0.5) / 20;
                lift += ((W * yOf(xi)) / Math.PI / 20) * (d / ((x - xi) ** 2 + d * d));
              }
            }
            pts.push([sx, cy - m * (base + lift)]);
          }
          D.path(g, pts, { color: D.rgba(C.flow, 0.4), width: 1.3 });
          for (let n = 0; n < 4; n++) {
            const at = (((s.t * 0.16 + n / 4 + i * 0.13) % 1) * 80) | 0;
            D.streak(g, pts.slice(Math.max(0, at - 4), at + 1), C.flow, 0.95, 2.2);
          }
        });
      const outline = Array.from({ length: 41 }, (_, i) => [X(i / 40), cy - yOf(i / 40) * W]);
      D.path(
        g,
        outline.concat(outline.map(([x, y]) => [x, 2 * cy - y]).reverse()),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      for (let i = 1; i < 12; i++)
        [1, -1].forEach((m) => {
          const x = i / 12,
            cp = B.cp(x, tau, p.mach),
            n = B.slope(x, tau),
            q = Math.hypot(1, n),
            L = D.clamp(Math.abs(cp) * W * 0.6, 0, v.h * 0.17),
            a = [X(x), cy - m * yOf(x) * W],
            b = [a[0] - (n / q) * L, a[1] - (m / q) * L];
          if (L < 2) return;
          if (cp > 0) D.arrow(g, b[0], b[1], a[0], a[1], C.high, 2.2, 7);
          else D.arrow(g, a[0], a[1], b[0], b[1], C.low, 2.2, 7);
        });
      g.restore();
      const cd = B.drag(tau, p.mach);
      if (cd) {
        const L = Math.min(18 + cd * 1500, v.w - X(1) - 20);
        D.arrow(g, X(1) + 8, cy, X(1) + 8 + L, cy, C.force, 5, 13);
      }
      D.text(g, fast ? "Above Mach 1: pushed in front, pulled behind" : "Below Mach 1, ideal flow: front and back cancel", v.w / 2, 22, {
        align: "center",
        weight: 600,
        size: 15,
        view: v,
      });
      const points = Array.from({ length: 97 }, (_, i) => 0.02 + (0.96 * i) / 96).map((x) => [x, B.cp(x, tau, p.mach)]),
        reach = 0.56;
      const box = { x: x0, y: top, w: W, h: v.h * (v.narrow ? 0.24 : 0.16) };
      const axes = D.plot(g, box, {
        x: [0, 1],
        y: [-reach, reach],
        yTicks: [-0.5, 0, 0.5],
        curves: [
          {
            points: [
              [0, 0],
              [1, 0],
            ],
            color: C.muted,
            dash: [4, 4],
          },
          { points, color: C.solid, width: 2.4 },
        ],
        xLabel: "Front to back",
        yLabel: "Pressure coefficient on either side",
      });
      D.line(g, axes.X(0.5), box.y, axes.X(0.5), box.y + box.h, C.line, 1, [3, 3]);
    },
  });
})();
