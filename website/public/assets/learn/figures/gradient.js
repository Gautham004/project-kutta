/* Pressure gradient reshaping a laminar boundary layer (Pohlhausen profile family). */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    u = (L, e) => (e >= 1 ? 1 : 2 * e - 2 * e ** 3 + e ** 4 + (L / 6) * e * (1 - e) ** 3),
    state = (L) =>
      L > 2
        ? "favorable: pressure falls along the surface"
        : L > -2
          ? "almost none"
          : L > -12
            ? "adverse: pressure rises along the surface"
            : L > -12.5
              ? "separation point"
              : "reversed flow at the wall";
  window.KuttaFigure.define("gradient", {
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 3,
    warm: 1,
    note: "Pohlhausen’s fourth-order approximation for a laminar layer. Λ is its pressure-gradient parameter, and separation is predicted at Λ = −12. A turbulent layer resists much stronger gradients.",
    controls: () => [
      {
        key: "gradient",
        label: "Pressure gradient Λ",
        min: -20,
        max: 10,
        step: 1,
        value: -6,
        format: (v) => String(v).replace("-", "−"),
      },
    ],
    legend: () => [
      [C.flow, "Air moving forward"],
      [C.aux, "Air moving backward"],
      [C.high, "Pressure along the surface, brighter is higher", "area"],
    ],
    readouts: (p) => [
      ["Pressure gradient", state(p.gradient)],
      [
        "Pull on the wall, against a flat plate",
        (((2 + p.gradient / 6) / 2) * 100).toFixed(0).replace("-", "−") + "%",
      ],
    ],
    init() {
      const r = D.random(18);
      return { r, list: Array.from({ length: 210 }, () => ({ x: r(), e: 1.35 * r() ** 1.2 })) };
    },
    step(s, dt, p) {
      s.list.forEach((q) => {
        q.x += dt * 0.26 * u(p.gradient, q.e);
        if (q.x > 1) q.x -= 1;
        if (q.x < 0) q.x += 1;
      });
    },
    draw(g, s, p, v) {
      const y0 = v.h * 0.8,
        H = v.h * 0.5,
        Y = (e) => y0 - e * H,
        L = p.gradient;
      g.fillStyle = C.body;
      g.fillRect(0, y0, v.w, v.h - y0);
      for (let i = 0; i < 60; i++) {
        const x = i / 60,
          f = 0.5 + D.clamp(-L / 20, -0.5, 1) * (x - 0.5);
        g.fillStyle = D.rgba(C.high, D.clamp(0.08 + 0.85 * f, 0.06, 0.95));
        const l = Math.round(x * v.w);
        g.fillRect(l, y0 + 3, Math.round(((i + 1) / 60) * v.w) - l, 13);
      }
      D.line(g, 0, y0, v.w, y0, C.solid, 2.4);
      D.text(g, L > 0 ? "higher pressure" : "lower pressure", 12, y0 + 32, {
        size: 12,
        color: C.muted,
        plate: false,
      });
      D.text(g, L > 0 ? "lower pressure" : "higher pressure", v.w - 12, y0 + 32, {
        align: "right",
        size: 12,
        color: C.muted,
        plate: false,
      });
      s.list.forEach((q) => {
        const k = u(L, q.e),
          x = q.x * v.w,
          l = k * 44;
        D.streak(
          g,
          [
            [x - l, Y(q.e)],
            [x - l / 2, Y(q.e)],
            [x, Y(q.e)],
          ],
          k < 0 ? C.aux : C.flow,
          0.6,
          2.2,
        );
        D.dot(g, x, Y(q.e), 2, k < 0 ? C.aux : C.flow);
      });
      D.line(g, 0, Y(1), v.w, Y(1), C.muted, 1.3, [6, 5]);
      D.text(g, "Edge of the boundary layer", v.w - 12, Y(1) - 13, { align: "right", color: C.muted });
      const px = v.w * 0.4,
        scale = v.w * 0.24,
        prof = Array.from({ length: 41 }, (_, i) => [px + u(L, (i / 40) * 1.25) * scale, Y((i / 40) * 1.25)]);
      D.path(g, [[px, y0], ...prof.slice(1), [px, Y(1.25)]], { close: true, fill: D.rgba(C.back, 0.72) });
      D.line(g, px, y0, px, Y(1.25), C.muted, 1.2);
      D.path(g, prof, { color: C.solid, width: 2.6 });
      for (let i = 1; i <= 10; i++) {
        const e = i / 9,
          k = u(L, e);
        if (Math.abs(k) * scale > 5)
          D.arrow(g, px, Y(e), px + k * scale, Y(e), k < 0 ? C.aux : C.flow, 2.2, 8);
      }
      D.text(
        g,
        L > 2
          ? "Falling pressure helps the slow air along"
          : L > -4
            ? "Nearly flat pressure"
            : L > -12
              ? "Rising pressure slows the air near the wall"
              : "The air at the wall has turned around",
        v.w / 2,
        22,
        { align: "center", weight: 600, size: v.narrow ? 12 : 15, view: v },
      );
    },
  });
})();
