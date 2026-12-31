/* A slotted trailing-edge flap: more camber, more lift, more drag. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    F = D.foil(0.13, 0.02, 0.4),
    HINGE = 0.72,
    deg = (p) => (p.flap * Math.PI) / 180;
  // Trend only: a straight climb that rounds over near the stall. The flap raises the line and the peak.
  const liftAt = (d, a) => {
    const zero = 0.25 + d * 1.35,
      bend = (1.5 + d * 0.95 - zero) / 5.2 - 0.06,
      x = Math.max(0, a - bend);
    return zero + 5.2 * a - 43 * Math.min(x, 0.13) ** 2 - Math.max(0, x - 0.13) * 11.2;
  };
  const flow = D.remember((p) => {
    const d = deg(p),
      mid = (x) =>
        x < HINGE
          ? 0.03 * Math.exp(-(((x - 0.3) / 0.4) ** 2)) * (1 + d * 2)
          : 0.03 * Math.exp(-1.1) * (1 + d * 2) -
            Math.min(x - HINGE, 0.34) * Math.tan(d) * 0.95 -
            0.1 * d * Math.max(0, x - 1.06);
    return {
      mid,
      ...D.around({
        middle: mid,
        top: (x) => (x > 0 && x < 1.02 ? Math.max(0.012, D.heightAt(F.up, Math.min(1, x))) : 0.01),
        bottom: (x) => (x > 0 && x < 1.02 ? Math.max(0.012, -D.heightAt(F.low, Math.min(1, x))) : 0.01),
        reach: 0.42,
        from: -2,
        to: 4,
      }),
    };
  });
  window.KuttaFigure.define("flap", {
    ratio: 0.52,
    narrow: 1.05,
    model: "concept",
    still: 3,
    warm: 2,
    note: "A sketch of a single slotted flap. The curves show the usual trend and carry no scale. Real gains depend on the flap type, its gap and the Reynolds number.",
    controls: () => [
      {
        key: "flap",
        label: "Flap setting",
        min: 0,
        max: 40,
        step: 1,
        value: 25,
        format: (v) => (v === 0 ? "retracted" : v < 18 ? "takeoff" : "landing") + ", " + v + "°",
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.low, "Fresh air passing through the slot"],
      [C.force, "Lift"],
      [C.muted, "Flap retracted", "dash"],
    ],
    init: () => ({ far: D.tracers(280, 4, { x0: -0.9, x1: 2.1, s0: -0.8, s1: 0.8 }), t: 0 }),
    step(s, dt, p) {
      s.t += dt;
      s.far.step(flow(p), dt, 0.5);
    },
    draw(g, s, p, v) {
      const side = v.narrow ? 0 : v.w * 0.3,
        W = v.w - side,
        H = v.narrow ? v.h * 0.62 : v.h,
        S = Math.min(W / 2.1, H / 1.1),
        X = (x) => W * 0.25 + x * S,
        Y = (y) => H * 0.5 - y * S,
        d = deg(p),
        f = flow(p),
        q = (l) => l.map((z) => [X(z[0]), Y(z[1])]);
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      s.far.draw(g, f, X, Y, C.flow, 0.16, 0.85, 2);
      const up = F.up.filter((z) => z[0] <= HINGE + 0.06),
        low = F.low.filter((z) => z[0] <= HINGE - 0.02);
      D.path(
        g,
        q(
          up
            .slice()
            .reverse()
            .concat(low.slice(1), [
              [HINGE - 0.02, 0.0],
              [HINGE + 0.02, 0.03],
            ]),
        ),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      const flapShape = D.foil(0.2, 0.02, 0.35, 24).outline.map((z) => {
        const x = z[0] * 0.33,
          y = z[1] * 0.33 - 0.0;
        return [
          HINGE + 0.0 + 0.05 * Math.min(1, d * 3) + x * Math.cos(d) + y * Math.sin(d),
          0.004 - 0.02 * Math.min(1, d * 3) - x * Math.sin(d) + y * Math.cos(d),
        ];
      });
      D.path(g, q(flapShape), { close: true, fill: C.body, color: C.solid, width: 2.2 });
      if (p.flap > 5)
        for (let i = 0; i < 7; i++) {
          const u = (s.t * 0.9 + i / 7) % 1,
            at = (t) => {
              const a = [HINGE - 0.12, -0.13],
                b = [HINGE + 0.02, -0.0],
                c = [HINGE + 0.15, 0.045 - 0.08 * d],
                e = [HINGE + 0.42, 0.03 - 0.4 * Math.tan(d)];
              const k = 1 - t;
              return [
                k ** 3 * a[0] + 3 * k * k * t * b[0] + 3 * k * t * t * c[0] + t ** 3 * e[0],
                k ** 3 * a[1] + 3 * k * k * t * b[1] + 3 * k * t * t * c[1] + t ** 3 * e[1],
              ];
            };
          D.streak(
            g,
            q([0.09, 0.06, 0.03, 0].map((b) => at(Math.max(0, u - b)))),
            C.low,
            0.95 * Math.sin(Math.PI * u),
            2.4,
          );
        }
      const L = (0.34 + 0.34 * d) * H * 0.62;
      D.arrow(g, X(0.36), Y(0.02), X(0.36), Y(0.02) - L, C.force, 4.5, 13);
      D.text(g, "Lift", X(0.36) + 12, Y(0.02) - L * 0.86, { color: C.force, weight: 600 });
      if (p.flap > 5) D.text(g, "Slot", X(HINGE - 0.12), Y(-0.24), { align: "center", color: C.low });
      D.text(g, "Flap", X(HINGE + 0.3), Y(-0.36 * Math.tan(d) - 0.14), { align: "center" });
      g.restore();
      const box = v.narrow
          ? { x: 34, y: H + 30, w: v.w - 54, h: v.h - H - 58 }
          : { x: W + 30, y: 50, w: side - 52, h: v.h - 100 },
        curve = (dd) =>
          Array.from({ length: 50 }, (_, i) => {
            const a = -0.05 + (i / 49) * 0.38;
            return [a, liftAt(dd, a)];
          }).filter((z) => z[1] > -0.1);
      D.plot(g, box, {
        x: [-0.05, 0.33],
        y: [0, 2.4],
        curves: [
          { points: curve(0), color: C.muted, dash: [5, 4] },
          { points: curve(d), color: C.force },
        ],
        xLabel: "Angle of attack",
        yLabel: "Lift, no scale",
      });
    },
  });
})();
