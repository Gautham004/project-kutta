/* Shock-boundary-layer interaction: a shock meets the slow air next to a wall. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    swirl = D.swirls(41, 8, 0.08, 0.35, 1.5);
  const bubble = (p, x) => {
      const s = D.smooth(0.3, 1, p.strength),
        w = 0.2 + 0.32 * s;
      return 0.17 * s * Math.exp(-(((x - 0.02) / w) ** 2));
    },
    layer = (p, x) =>
      0.075 + 0.02 * (x + 1) + 0.06 * p.strength * D.smooth(-0.35, 0.4, x) + bubble(p, x) * 1.0;
  window.KuttaFigure.define("sbli", {
    ratio: 0.52,
    narrow: 0.95,
    model: "concept",
    still: 4,
    warm: 3,
    note: "A sketch of the main features. Real interactions depend on Mach number, Reynolds number and whether the layer is laminar or turbulent, and they are often unsteady.",
    controls: () => [
      {
        key: "strength",
        label: "Shock strength",
        min: 0.05,
        max: 1,
        step: 0.05,
        value: 0.75,
        format: (v) => (v < 0.3 ? "weak" : v < 0.65 ? "moderate" : "strong"),
      },
    ],
    legend: () => [
      [C.flow, "Supersonic stream"],
      [C.aux, "Slow air in the boundary layer"],
      [C.high, "Shock waves"],
      [C.muted, "Edge of the boundary layer", "dash"],
    ],
    init() {
      const r = D.random(19);
      return {
        r,
        t: 0,
        far: Array.from({ length: 170 }, () => ({ x: r() * 2.6 - 1.2, y: r() })),
        near: Array.from({ length: 190 }, () => ({ x: r() * 2.6 - 1.2, e: r(), trail: [] })),
      };
    },
    step(s, dt, p) {
      s.t += dt;
      s.far.forEach((q) => {
        q.x += dt * 0.75;
        if (q.x > 1.45) {
          q.x = -1.2;
          q.y = s.r();
        }
      });
      s.near.forEach((q) => {
        const b = bubble(p, q.x),
          h = layer(p, q.x),
          inside = q.e * h < b * 0.85,
          k = swirl(q.x, q.e * h, s.t),
          u = inside ? -0.09 + (0.2 * (q.e * h)) / Math.max(b, 0.01) : 0.62 * Math.pow(q.e, 0.45);
        q.x += dt * (u + 0.1 * k[0]);
        q.e = D.clamp(q.e + dt * 0.5 * k[1], 0.02, 1);
        q.trail.push([q.x, q.e * h]);
        if (q.trail.length > 9) q.trail.shift();
        if (q.x > 1.45 || s.r() < dt * 0.1) {
          q.x = q.x > 1.45 ? -1.2 : s.r() * 2.6 - 1.2;
          q.e = s.r();
          q.trail = [];
        }
      });
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w / 2.4, v.h / 1.12),
        fx = v.w * 0.47,
        fy = v.h * 0.86,
        X = (x) => fx + x * S,
        Y = (y) => fy - y * S,
        turn = 0.05 + 0.13 * p.strength,
        foot = -0.12 - 0.3 * D.smooth(0.3, 1, p.strength),
        top = 1.05,
        h0 = layer(p, 0);
      const inc = (y) => 0.02 - (y - h0) * 0.95,
        sep = (y) => foot + (y - layer(p, foot)) * 1.25,
        ref = (y) => 0.16 + 0.28 * p.strength + (y - layer(p, 0.3)) * 1.3,
        bend = (x, y) => (x < Math.min(inc(y), 9) ? 0 : x < sep(y) || x < ref(y) ? -turn : 0);
      s.far.forEach((q) => {
        const y = 0.16 + q.y * 0.95,
          l = 0.09,
          lift = D.smooth(sep(y), ref(y) + 0.4, q.x) * (0.04 + bubble(p, 0) * 0.2),
          a = bend(q.x, y);
        if (y + lift < layer(p, q.x)) return;
        D.streak(
          g,
          [
            [X(q.x - l), Y(y + lift - a * l * 0.6)],
            [X(q.x), Y(y + lift)],
          ],
          C.flow,
          0.85,
          2,
        );
      });
      s.near.forEach((q) => {
        if (q.trail.length > 2)
          D.streak(
            g,
            q.trail.map((k) => [X(k[0]), Y(k[1])]),
            C.aux,
            0.85,
            1.9,
          );
      });
      const edge = [];
      for (let x = -1.25; x <= 1.45; x += 0.03) edge.push([X(x), Y(layer(p, x))]);
      D.path(g, edge, { color: C.muted, width: 1.8, dash: [6, 5] });
      D.wall(g, 0, fy, v.w);
      const w = 2 + 3 * p.strength,
        seg = (f, a, b, k = 1) => D.line(g, X(f(a)), Y(a), X(f(b)), Y(b), D.rgba(C.high, k), w);
      seg(inc, h0, top);
      seg(sep, layer(p, foot), top, D.clamp(p.strength * 1.3, 0.2, 1));
      seg(ref, layer(p, 0.3), top, 0.9);
      D.text(g, "Incoming shock", X(inc(0.88)) - 12, Y(0.88), { align: "right", color: C.high, view: v });
      D.text(g, "Reflected", X(ref(0.7)) + 12, Y(0.7), { color: C.high, view: v });
      if (p.strength > 0.45) {
        D.text(g, "Separated pocket", X(0.02), fy + 26, { align: "center", color: C.aux });
        D.arrow(g, X(0.02), fy + 14, X(0.02), Y(bubble(p, 0) * 0.45), C.aux, 1.6, 7);
      }
      D.arrow(g, 14, 24, 72, 24, C.flow, 2.5);
      D.text(g, "Supersonic flow", 80, 24, { color: C.muted });
    },
  });
})();
