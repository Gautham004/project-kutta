/* Continuity and Bernoulli in a duct with a throat. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    V1 = 10,
    RHO = 1.225,
    area = (p, x) => {
      const t = Math.exp(-(((x - 0.5) / 0.16) ** 2));
      return 1 - (1 - p.throat / 100) * t;
    },
    throat = (p) => p.throat / 100;
  const sums = D.remember((p) => {
      const xs = [],
        m = [0];
      for (let i = 0; i <= 200; i++) {
        xs.push(i / 200);
        if (i) m.push(m[i - 1] + (area(p, i / 200) + area(p, (i - 1) / 200)) / 400);
      }
      return { m, total: m[200] };
    }),
    place = (k, q) => {
      let a = 0,
        b = 200;
      const want = q * k.total;
      while (b - a > 1) {
        const c = (a + b) >> 1;
        if (k.m[c] < want) a = c;
        else b = c;
      }
      return (a + (want - k.m[a]) / (k.m[b] - k.m[a] || 1)) / 200;
    };
  window.KuttaFigure.define("duct", {
    ratio: 0.52,
    narrow: 1.0,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "One-dimensional flow of air at constant density, entering at 10 m/s, with no friction. The dots are spaced so that the same amount of air passes every station each second.",
    controls: () => [
      {
        key: "throat",
        label: "Throat area",
        min: 30,
        max: 100,
        step: 5,
        value: 50,
        format: (v) => v + "% of the inlet",
      },
    ],
    legend: (p) => [
      [C.flow, "Air, with arrows showing its speed"],
      ...(p.show === "pressure"
        ? [
            [C.high, "Static pressure at each tapping", "area"],
            [C.muted, "Pressure at the inlet", "dash"],
          ]
        : []),
    ],
    readouts: (p) => {
      const v = V1 / throat(p),
        dp = 0.5 * RHO * (v * v - V1 * V1);
      return [
        ["Speed at the inlet", V1 + " m/s"],
        ["Speed at the throat", v.toFixed(1) + " m/s"],
        ...(p.show === "pressure"
          ? [["Pressure drop to the throat", dp.toFixed(0) + " Pa"]]
          : [["Flow at both", "the same mass each second"]]),
      ];
    },
    init() {
      const r = D.random(5);
      return { r, list: Array.from({ length: 320 }, () => ({ q: r(), y: r() * 2 - 1 })) };
    },
    step(s, dt, p) {
      const k = sums(p);
      s.list.forEach((q) => {
        q.q += (dt * 0.12) / k.total;
        if (q.q > 1) {
          q.q -= 1;
          q.y = s.r() * 2 - 1;
        }
      });
    },
    draw(g, s, p, v) {
      const k = sums(p),
        tubes = p.show === "pressure",
        cy = v.h * (tubes ? 0.68 : 0.5),
        R = v.h * (tubes ? 0.21 : 0.32),
        X = (x) => x * v.w,
        edge = (x, m) => cy - m * R * area(p, x),
        wall = (m) => {
          const pts = [];
          for (let x = 0; x <= 1.001; x += 0.01) pts.push([X(x), edge(x, m)]);
          return pts;
        };
      [1, -1].forEach((m) => {
        const w = wall(m);
        D.path(
          g,
          w.concat([
            [v.w, cy - m * (R + 26)],
            [0, cy - m * (R + 26)],
          ]),
          { close: true, fill: C.body },
        );
        D.path(g, w, { color: C.solid, width: 2.4 });
      });
      s.list.forEach((q) => {
        const pts = [];
        for (let i = 4; i >= 0; i--) {
          const x = place(k, D.clamp(q.q - (i * 0.006) / k.total, 0, 1));
          pts.push([X(x), cy - q.y * R * 0.94 * area(p, x)]);
        }
        D.streak(g, pts, C.flow, 0.7, 2);
        D.dot(g, pts[4][0], pts[4][1], 2.1, C.flow);
      });
      [0.1, 0.5, 0.9].forEach((x) => {
        const u = V1 / area(p, x),
          L = u * v.w * 0.0052;
        D.arrow(g, X(x) - L / 2, cy, X(x) + L / 2, cy, C.solid, 3.5, 12);
        D.text(g, u.toFixed(0) + " m/s", X(x), cy + 20, { align: "center", weight: 600, view: v });
      });
      if (tubes) {
        const base = cy - R - 26,
          H = base - 44,
          most = 0.5 * RHO * V1 * V1 * (1 / 0.09 - 1),
          level = (x) => {
            const a = area(p, x),
              dp = 0.5 * RHO * V1 * V1 * (1 / (a * a) - 1);
            return base - H * (0.94 - 0.8 * Math.sqrt(dp / most));
          };
        D.line(g, 0, level(0), v.w, level(0), C.muted, 1.3, [6, 5]);
        [0.1, 0.3, 0.5, 0.7, 0.9].forEach((x) => {
          const y = level(x);
          g.fillStyle = D.rgba(C.high, 0.75);
          g.fillRect(X(x) - 9, y, 18, edge(x, 1) - y);
          D.line(g, X(x) - 9, base - H, X(x) - 9, edge(x, 1), C.solid, 1.6);
          D.line(g, X(x) + 9, base - H, X(x) + 9, edge(x, 1), C.solid, 1.6);
        });
        D.text(g, "Pressure tappings: a taller column means higher pressure (not to scale)", v.w / 2, 20, {
          align: "center",
          size: v.narrow ? 11 : 13,
          color: C.muted,
          view: v,
        });
      } else D.text(g, "Narrow passage, faster air", v.w / 2, 20, { align: "center", weight: 600, size: 15 });
    },
  });
})();
