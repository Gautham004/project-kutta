/* Pitch stability: the same gust with the balance point ahead of, at, or behind the neutral point. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    margin = (p) => p.margin / 100;
  window.KuttaFigure.define("pitch", {
    ratio: 0.52,
    narrow: 1.0,
    model: "concept",
    still: 2.3,
    warm: 0.4,
    note: "A spring-and-damper analogy for a change in angle of attack after a gust. Static stability is only the direction of the first push. How a real aircraft settles depends on damping and on motions that are linked to each other, and this picture does not calculate that.",
    controls: () => [
      {
        key: "margin",
        label: "Balance point (center of gravity)",
        min: -8,
        max: 20,
        step: 1,
        value: 12,
        format: (v) =>
          v > 1 ? "ahead of the neutral point" : v > -2 ? "at the neutral point" : "behind the neutral point",
      },
    ],
    legend: () => [
      [C.high, "Center of gravity", "dot"],
      [C.aux, "Neutral point, where extra lift acts", "dot"],
      [C.force, "Extra lift caused by the gust"],
      [C.flow, "Oncoming air"],
    ],
    init: () => ({ t: 0, a: 0, w: 0, trace: [] }),
    step(s, dt, p) {
      s.t += dt;
      if (s.t > 7) {
        s.t = 0;
        s.a = 0;
        s.w = 0;
        s.trace = [];
      }
      if (s.t > 0.5 && s.t < 0.75) s.a += dt * 0.75;
      const push = s.t > 0.75 ? 1 : 0;
      s.w += dt * push * (-60 * margin(p) * s.a - 1.1 * s.w);
      s.a = D.clamp(s.a + s.w * dt, -0.6, 0.6);
      s.trace.push([s.t, s.a]);
      if (s.trace.length > 900) s.trace.shift();
    },
    draw(g, s, p, v) {
      const ph = v.h * 0.3,
        H = v.h - ph,
        cx = v.w * 0.5,
        cy = H * 0.52,
        S = Math.min(v.w * 0.62, H * 1.25),
        a = s.a,
        np = 0.05,
        cg = np - margin(p) * 0.9,
        R = (x, y) => {
          const dx = x - cg,
            dy = y;
          return [
            cx + (cg + dx * Math.cos(a) + dy * Math.sin(a)) * S,
            cy - (dy * Math.cos(a) - dx * Math.sin(a)) * S,
          ];
        };
      for (let i = 0; i < 6; i++) {
        const y = 46 + (i / 5) * (H - 80),
          x = ((s.t * 0.35 + i * 0.37) % 1.2) * v.w,
          up = s.t > 0.45 && s.t < 0.85 ? 10 : 0;
        D.streak(
          g,
          [
            [x - 60, y + up],
            [x - 30, y + up / 2],
            [x, y],
          ],
          C.flow,
          0.55,
          2,
        );
      }
      const P = (l, o) =>
        D.path(
          g,
          l.map((q) => R(q[0], q[1])),
          { close: true, fill: C.body, color: C.solid, width: 2, ...o },
        );
      P([
        [-0.42, 0],
        [-0.36, 0.045],
        [-0.2, 0.06],
        [0.05, 0.055],
        [0.42, 0.02],
        [0.45, 0.0],
        [0.42, -0.012],
        [0.0, -0.05],
        [-0.34, -0.04],
      ]);
      P([
        [0.33, 0.025],
        [0.42, 0.16],
        [0.47, 0.16],
        [0.45, 0.01],
      ]);
      P([
        [-0.12, -0.005],
        [-0.08, 0.018],
        [0.12, 0.0],
      ]);
      P([
        [0.36, 0.02],
        [0.38, 0.032],
        [0.48, 0.022],
      ]);
      const G = R(cg, 0),
        N = R(np, 0),
        L = D.clamp(a, -0.5, 0.5) * S * 0.75;
      if (Math.abs(L) > 4) D.arrow(g, N[0], N[1], N[0], N[1] - L, C.force, 4, 12);
      D.dot(g, N[0], N[1], 7, C.aux, C.solid, 1.5);
      D.dot(g, G[0], G[1], 8, C.high, C.solid, 1.5);
      D.arrow(g, G[0], G[1] + 10, G[0], G[1] + 44, C.high, 3, 10);
      D.text(g, "Weight", G[0], G[1] + 56, { align: "center", color: C.high });
      const m = margin(p);
      D.text(
        g,
        m > 0.015
          ? "Statically stable: the first push turns the nose back"
          : m > -0.02
            ? "Neutral: no push either way"
            : "Statically unstable: the first push turns it further",
        v.w / 2,
        20,
        { align: "center", weight: 600, size: v.narrow ? 12 : 15, view: v },
      );
      const box = { x: 34, y: H + 24, w: v.w - 54, h: ph - 48 };
      D.plot(g, box, {
        x: [0, 7],
        y: [-0.4, 0.6],
        curves: [
          {
            points: [
              [0, 0],
              [7, 0],
            ],
            color: C.muted,
            dash: [4, 4],
          },
          {
            points:
              s.trace.length > 1
                ? s.trace
                : [
                    [0, 0],
                    [0.01, 0],
                  ],
            color: C.solid,
          },
        ],
        xLabel: "Time after the gust, no scale",
        yLabel: "Nose angle",
      });
    },
  });
})();
