/* Area rule: cross-sectional area along an aircraft, with a waist control. Areas are measured from the drawn shape. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    N = 160,
    RADIUS = 0.058;
  const wingHalf = (x) =>
      x < 0.42 || x > 0.76 ? 0 : x < 0.68 ? ((x - 0.42) / 0.26) * 0.27 : 0.27 * (1 - (x - 0.68) / 0.08),
    tailHalf = (x) =>
      x < 0.87 || x > 0.985 ? 0 : x < 0.95 ? ((x - 0.87) / 0.08) * 0.1 : 0.1 * (1 - (x - 0.95) / 0.035);
  const thick = 0.0155,
    wingArea = (x) => 2 * wingHalf(x) * thick + 2 * tailHalf(x) * thick * 0.8;
  const shape = D.remember((p) => {
    const plain = (x) =>
        RADIUS *
        Math.pow(
          D.clamp(x < 0.36 ? 1 - ((0.36 - x) / 0.36) ** 2 : 1 - 0.55 * D.smooth(0.72, 1.0, x) ** 1.4, 0, 1),
          0.75,
        ),
      xs = Array.from({ length: N + 1 }, (_, i) => i / N);
    const radius = (x) => {
      const r = plain(x),
        a = Math.PI * r * r - p.waist * 0.92 * wingArea(x);
      return Math.sqrt(Math.max(a, 0.12 * Math.PI * RADIUS * RADIUS * D.smooth(0.25, 0.4, x)) / Math.PI);
    };
    const smoothR = xs.map((x, i) => {
      let s = 0,
        n = 0;
      const w = Math.min(i, 3);
      for (let k = -w; k <= w; k++) {
        const j = i + k;
        if (j >= 0 && j <= N) {
          s += radius(j / N);
          n++;
        }
      }
      return i === 0 ? 0 : s / n;
    });
    const body = smoothR.map((r) => Math.PI * r * r),
      total = body.map((a, i) => a + wingArea(xs[i])),
      volume = total.reduce((s, a) => s + a / N, 0),
      haack = xs.map((x) => (volume / 0.58905) * Math.pow(4 * x * (1 - x), 1.5));
    const bend = total.map((_, i) =>
      i < 4 || i > N - 4 ? 0 : (total[i + 4] - 2 * total[i] + total[i - 4]) * 900,
    );
    return { xs, r: smoothR, body, total, haack, bend, bump: Math.max(...total) / Math.max(...haack) - 1 };
  });
  window.KuttaFigure.define("area", {
    ratio: 0.62,
    narrow: 1.15,
    model: "concept",
    still: 4.6,
    warm: 1,
    note: "The areas are measured from this generic drawing. The dashed curve is the Sears–Haack shape with the same length and volume, a classic smooth reference from linear theory for slender bodies. No drag value is predicted.",
    controls: () => [
      {
        key: "waist",
        label: "Fuselage waist",
        min: 0,
        max: 1,
        step: 0.05,
        value: 0,
        format: (v) => (v < 0.1 ? "none" : v < 0.5 ? "slight" : v < 0.9 ? "strong" : "full area ruling"),
      },
    ],
    legend: () => [
      [C.solid, "Total cross-section area"],
      [C.aux, "Added by the wing and tail", "area"],
      [C.low, "Smooth reference", "dash"],
      [C.high, "Abrupt change, stronger disturbance"],
    ],
    readouts: (p) => {
      const b = shape(p).bump * 100;
      return [
        ["Peak area against the smooth reference", (b >= 0 ? "+" : "−") + Math.abs(b).toFixed(0) + "%"],
      ];
    },
    init: () => ({ t: 0 }),
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      const k = shape(p),
        m = v.narrow ? 16 : 70,
        L = v.w - m - (v.narrow ? 12 : 40),
        top = v.h * 0.53,
        cy = top * 0.54,
        S = Math.min(L, (top - 40) / 0.56),
        X = (x) => m + x * L,
        Y = (y) => cy - y * S,
        scan = 0.5 - 0.5 * Math.cos(s.t * 0.55);
      k.bend.forEach((b, i) => {
        if (i % 2 || Math.abs(b) < 0.35) return;
        const a = D.clamp((Math.abs(b) - 0.35) * 0.5, 0, 0.75);
        D.line(g, X(k.xs[i]), 34, X(k.xs[i]), top - 6, D.rgba(C.high, a), 2.4);
      });
      const half = (f) => k.xs.map((x) => [X(x), Y(f(x))]),
        fill = (f, color) =>
          D.path(
            g,
            half(f).concat(
              k.xs
                .slice()
                .reverse()
                .map((x) => [X(x), Y(-f(x))]),
            ),
            { close: true, fill: color, color: C.solid, width: 1.8 },
          );
      [
        [0.42, 0.68, 0.76, 0.27],
        [0.87, 0.95, 0.985, 0.1],
      ].forEach(([a, b, c, h]) =>
        [1, -1].forEach((q) =>
          D.path(
            g,
            [
              [a, 0],
              [b, q * h],
              [b + 0.05 * (h > 0.2 ? 1 : 0.5), q * h],
              [c, 0],
            ].map((z) => [X(z[0]), Y(z[1])]),
            { close: true, fill: D.rgba(C.aux, 0.35), color: C.aux, width: 1.8 },
          ),
        ),
      );
      const at = (x) => {
        const i = D.clamp(Math.round(x * N), 0, N);
        return k.r[i];
      };
      fill(at, C.body);
      D.line(g, X(scan), 34, X(scan), v.h - 34, C.force, 2);
      if (!v.narrow) D.text(g, "Seen from above", 14, 18, { color: C.muted });
      D.text(
        g,
        p.waist < 0.25
          ? "The wing adds a sudden bump"
          : p.waist < 0.75
            ? "The bump is shrinking"
            : "The body narrows where the wing adds area",
        v.w / 2,
        18,
        { align: "center", weight: 600, size: v.narrow ? 12.5 : 15, view: v },
      );
      const py = top + 28,
        ph = v.h - py - 38,
        M = 0.0205,
        A = (a) => py + ph - (a / M) * ph;
      D.path(
        g,
        k.xs
          .map((x, i) => [X(x), A(k.total[i])])
          .concat(
            k.xs
              .slice()
              .reverse()
              .map((x, i) => [X(x), A(k.body[N - i])]),
          ),
        { close: true, fill: D.rgba(C.aux, 0.35) },
      );
      D.line(g, X(0), py, X(0), py + ph, C.muted, 1);
      D.line(g, X(0), py + ph, X(1), py + ph, C.muted, 1);
      D.path(
        g,
        k.haack.map((a, i) => [X(k.xs[i]), A(a)]),
        { color: C.low, width: 2, dash: [7, 5] },
      );
      D.path(
        g,
        k.body.map((a, i) => [X(k.xs[i]), A(a)]),
        { color: C.muted, width: 1.2 },
      );
      D.path(
        g,
        k.total.map((a, i) => [X(k.xs[i]), A(a)]),
        { color: C.solid, width: 2.6 },
      );
      const i = Math.round(scan * N);
      D.dot(g, X(scan), A(k.total[i]), 5.5, C.force, C.solid, 1.5);
      D.text(g, "Cross-section area", X(0), py - 12, { size: 12, color: C.muted, plate: false });
      D.text(g, "Position along the aircraft", X(0.5), py + ph + 18, {
        align: "center",
        size: 12,
        color: C.muted,
        plate: false,
      });
    },
  });
})();
