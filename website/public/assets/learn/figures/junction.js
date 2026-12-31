/* Interference drag at a wing-body junction, with and without a fairing. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    swirl = D.swirls(31, 9, 0.08, 0.4, 1.4),
    F = D.foil(0.2, 0, 0.4),
    half = (x) => (x < 0 || x > 1 ? 0 : D.heightAt(F.up, x)),
    full = (p, x) => {
      const f = p.fairing / 100;
      return Math.max(
        half(x),
        f * 0.115 * Math.exp(-(((x - 0.25) / 0.26) ** 2)),
        x > 0.3 && x < 1.75 ? f * 0.111 * (1 - (x - 0.3) / 1.45) ** 1.2 : 0,
      );
    };
  const flow = D.remember((p) =>
      D.around({ top: (x) => full(p, x), bottom: (x) => full(p, x), reach: 0.42, from: -2, to: 4 }),
    ),
    size = (p) => 0.05 + 0.27 * (1 - p.fairing / 100) ** 1.3;
  window.KuttaFigure.define("junction", {
    ratio: 0.5,
    narrow: 0.95,
    model: "concept",
    still: 4,
    warm: 3,
    note: "A sketch of one common case. The view is a slice just above the wing-body corner. No drag value is implied, and real interference can be positive or, with careful shaping, even favorable.",
    controls: () => [
      {
        key: "fairing",
        label: "Corner fairing",
        min: 0,
        max: 100,
        step: 5,
        value: 0,
        format: (v) => (v < 10 ? "none" : v < 60 ? "small" : "full"),
      },
    ],
    legend: () => [
      [C.flow, "Air close to the body"],
      [C.aux, "Slow, separated air in the corner"],
      [C.low, "Fairing", "area"],
      [C.solid, "Wing root, seen from above", "area"],
    ],
    init() {
      const r = D.random(26);
      return {
        r,
        t: 0,
        far: D.tracers(260, 8, { x0: -1, x1: 2.4, s0: -0.85, s1: 0.85 }),
        slow: Array.from({ length: 170 }, () => ({ x: 9, y: 0, age: 9, trail: [] })),
      };
    },
    step(s, dt, p) {
      s.t += dt;
      s.far.step(flow(p), dt, 0.55);
      const w = size(p);
      s.slow.forEach((q) => {
        q.age += dt;
        const k = swirl(q.x, q.y, s.t);
        const calm = D.clamp(size(p) * 3.5, 0.25, 1);
        q.x += dt * (0.16 + 0.22 * Math.max(0, q.x - 0.9) + 0.25 * k[0]);
        q.y += dt * 0.32 * calm * k[1];
        q.trail.push([q.x, q.y]);
        if (q.trail.length > 9) q.trail.shift();
        if (q.age > 2.6 || q.x > 2.4) {
          const m = s.r() < 0.5 ? 1 : -1,
            x = 0.62 + s.r() * 0.75;
          q.x = x;
          q.y = m * (full(p, x) + s.r() * w * (x < 1 ? (x - 0.55) / 0.45 : 1) * 0.8);
          q.age = s.r() * 0.6;
          q.trail = [];
        }
      });
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w / 3, v.h / 1.35),
        X = (x) => v.w * 0.3 + x * S,
        Y = (y) => v.h * 0.52 - y * S,
        f = flow(p);
      s.far.draw(
        g,
        {
          ...f,
          y: (x, q) => {
            const y = f.y(x, q),
              w = size(p) * D.smooth(0.6, 1.1, x) * (1 - 0.35 * D.smooth(1.4, 2.4, x));
            return y + Math.sign(q || 1) * w * Math.exp(-Math.abs(q) / 0.5) * 0.9;
          },
        },
        X,
        Y,
        C.flow,
        0.16,
        0.85,
        2,
      );
      s.slow.forEach((q, i) => {
        if (
          q.trail.length > 2 &&
          i < 170 * D.clamp(size(p) * 3.4, 0, 1) &&
          Math.abs(q.y) > full(p, q.x) * 0.98
        )
          D.streak(
            g,
            q.trail.map((k) => [X(k[0]), Y(k[1])]),
            C.aux,
            0.85 * Math.min(1, (2.6 - q.age) * 2),
            1.9,
          );
      });
      if (p.fairing > 4) {
        const pts = [];
        for (let x = -0.45; x <= 1.75; x += 0.03) pts.push([x, full(p, x)]);
        D.path(
          g,
          pts
            .map((q) => [X(q[0]), Y(q[1])])
            .concat(
              pts
                .slice()
                .reverse()
                .map((q) => [X(q[0]), Y(-q[1])]),
            ),
          { close: true, fill: D.rgba(C.low, 0.28), color: C.low, width: 1.8 },
        );
      }
      D.path(
        g,
        F.outline.map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      D.text(g, "Wing root", X(0.42), Y(0), { align: "center", plate: false });
      D.text(
        g,
        p.fairing < 30
          ? "Two slow layers meet in the corner and the flow lets go early"
          : p.fairing < 70
            ? "The fairing gives the air a gentler path"
            : "The air follows the filled corner almost to the end",
        v.w / 2,
        20,
        { align: "center", weight: 600, size: v.narrow ? 11.5 : 15, view: v },
      );
      D.arrow(g, 14, v.h - 22, 70, v.h - 22, C.flow, 2.5);
      D.text(g, "Air flow along the fuselage side", 80, v.h - 22, { color: C.muted });
    },
  });
})();
