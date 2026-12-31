/* Reynolds number on a logarithmic ruler, with typical flyers. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    NU = { air: 1.46e-5, water: 1.0e-6 },
    value = (p) => (Math.pow(10, p.speed) * Math.pow(10, p.size)) / NU[p.fluid];
  const FLYERS = [
      ["Fruit fly", 1e2],
      ["Dragonfly", 3e3],
      ["Small bird", 5e4],
      ["Model aircraft", 2e5],
      ["Light aircraft", 5e6],
      ["Airliner wing", 4e7],
    ],
    words = (v) =>
      v < 1e3
        ? v.toFixed(0)
        : v < 1e6
          ? (v / 1e3).toFixed(v < 1e4 ? 1 : 0) + " thousand"
          : (v / 1e6).toFixed(v < 1e7 ? 1 : 0) + " million";
  const F = D.foil(0.12, 0.02, 0.4),
    flow = D.around({
      top: (x) => (x > 0 && x < 1 ? D.heightAt(F.up, x) : 0),
      bottom: (x) => (x > 0 && x < 1 ? -D.heightAt(F.low, x) : 0),
      reach: 0.4,
      from: -2,
      to: 3,
    });
  window.KuttaFigure.define("reynolds", {
    ratio: 0.52,
    narrow: 1.0,
    model: "analytic",
    still: 4,
    warm: 2,
    note: "Re = VL/ν with ν = 1.46 × 10⁻⁵ m²/s for air and 1.0 × 10⁻⁶ m²/s for water. The marks on the ruler are rounded, typical orders of magnitude. The layer around the section is drawn thicker than life, following 1/√Re.",
    controls: () => [
      {
        key: "speed",
        label: "Speed",
        min: -1,
        max: 2.45,
        step: 0.05,
        value: 1.2,
        format: (v) => {
          const u = Math.pow(10, v);
          return (u < 10 ? u.toFixed(1) : u.toFixed(0)) + " m/s";
        },
      },
      {
        key: "size",
        label: "Length along the flow",
        min: -3,
        max: 1,
        step: 0.05,
        value: -0.5,
        format: (v) => {
          const u = Math.pow(10, v);
          return u < 0.1 ? (u * 1000).toFixed(0) + " mm" : u.toFixed(2) + " m";
        },
      },
      {
        key: "fluid",
        label: "Fluid",
        options: [
          ["air", "Air"],
          ["water", "Water"],
        ],
        value: "air",
      },
    ],
    legend: () => [
      [C.flow, "Flow"],
      [C.aux, "Region slowed by viscosity", "area"],
      [C.force, "Your Reynolds number", "dot"],
    ],
    readouts: (p) => [
      ["Reynolds number", words(value(p))],
      [
        "Viscosity matters",
        value(p) < 1e3
          ? "nearly everywhere"
          : value(p) < 5e5
            ? "in a thick layer near the surface"
            : "in a thin layer near the surface",
      ],
    ],
    init: () => ({ far: D.tracers(230, 3, { x0: -0.9, x1: 1.9, s0: -0.55, s1: 0.55 }) }),
    step(s, dt) {
      s.far.step(flow, dt, 0.45);
    },
    draw(g, s, p, v) {
      const H = v.h * 0.62,
        S = Math.min(v.w / 2.2, H / 0.72),
        X = (x) => v.w / 2 + (x - 0.5) * S,
        Y = (y) => H * 0.52 - y * S,
        Re = value(p),
        d = D.clamp(1.7 / Math.sqrt(Re), 0.002, 0.2);
      g.save();
      g.beginPath();
      g.rect(0, 0, v.w, H);
      g.clip();
      s.far.draw(g, flow, X, Y, C.flow, 0.16, 0.85, 1.9);
      const up = F.up.map(([x, y]) => [X(x), Y(y + d * Math.sqrt(x + 0.02))]),
        low = F.low.map(([x, y]) => [X(x), Y(y - d * Math.sqrt(x + 0.02))]),
        wake = [
          [X(1.9), Y(d * 1.15)],
          [X(1.9), Y(-d * 1.15)],
        ];
      D.path(g, up.concat(wake, low.reverse()), {
        close: true,
        fill: D.rgba(C.aux, 0.4),
        color: C.aux,
        width: 1.2,
      });
      D.path(
        g,
        F.outline.map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2 },
      );
      g.restore();
      const m = 24,
        w = v.w - m * 2,
        at = (r) => m + ((D.clamp(Math.log10(r), 1, 8.5) - 1) / 7.5) * w,
        y = H + (v.h - H) * 0.52;
      D.line(g, m, y, m + w, y, C.solid, 2);
      for (let i = 1; i <= 8; i++) {
        D.line(g, at(10 ** i), y - 5, at(10 ** i), y + 5, C.solid, 1.5);
        D.text(g, "10" + "⁰¹²³⁴⁵⁶⁷⁸"[i], at(10 ** i), y + 18, {
          align: "center",
          size: 11,
          mono: true,
          color: C.muted,
          plate: false,
        });
      }
      FLYERS.forEach(([n, r], i) => {
        if (v.narrow && i % 2) return;
        D.line(g, at(r), y, at(r), y - 16 - (i % 2) * 18, C.muted, 1);
        D.text(g, n, at(r), y - 24 - (i % 2) * 18, {
          align: "center",
          size: 11.5,
          color: C.muted,
          plate: false,
          view: v,
        });
      });
      D.dot(g, at(Re), y, 8, C.force, C.solid, 2);
      D.text(g, words(Re), at(Re), y + 40, { align: "center", color: C.force, weight: 600, view: v });
    },
  });
})();
