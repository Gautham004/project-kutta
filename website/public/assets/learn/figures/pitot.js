/* Dynamic pressure: a paddle in the wind, by speed and altitude. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    rho = (p) => P.atmosphere(p.altitude * 1000).rho ?? P.atmosphere(p.altitude * 1000).density,
    q = (p, V = p.speed) => 0.5 * rho(p) * V * V;
  window.KuttaFigure.define("pitot", {
    ratio: 0.5,
    narrow: 1.05,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "q = ½ρV² with air density from the International Standard Atmosphere. It leaves out compressibility, which starts to matter above roughly Mach 0.3.",
    controls: () => [
      { key: "speed", label: "Airspeed", min: 5, max: 100, step: 1, value: 40, format: (v) => v + " m/s" },
      { key: "altitude", label: "Altitude", min: 0, max: 11, step: 0.5, value: 0, format: (v) => v + " km" },
    ],
    legend: () => [
      [C.flow, "Air: denser near the ground, thinner high up"],
      [C.high, "Pressure on the paddle where air is stopped"],
    ],
    readouts: (p) => [
      ["Dynamic pressure", q(p) < 1000 ? q(p).toFixed(0) + " Pa" : (q(p) / 1000).toFixed(2) + " kPa"],
      ["Air density", rho(p).toFixed(3) + " kg/m³"],
      ["At twice this speed", "4 × the dynamic pressure"],
    ],
    init() {
      const r = D.random(6);
      return { r, list: Array.from({ length: 260 }, () => ({ x: r(), y: r() })) };
    },
    step(s, dt, p) {
      s.list.forEach((k) => {
        k.x += dt * (0.05 + 0.0062 * p.speed);
        if (k.x > 1) {
          k.x -= 1;
          k.y = s.r();
        }
      });
    },
    draw(g, s, p, v) {
      const W = v.narrow ? v.w : v.w * 0.55,
        H = v.narrow ? v.h * 0.5 : v.h,
        n = Math.round((260 * rho(p)) / 1.225),
        px = W * 0.62,
        cy = H * 0.52,
        h = H * 0.17,
        lean = D.clamp(q(p) / 6200, 0, 1) * 0.75;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      s.list.slice(0, n).forEach((k) => {
        const at = (x) => {
            const y = (k.y - 0.52) * H,
              near = D.smooth(px - 90, px + 6, x) * (1 - 0.55 * D.smooth(px + 40, px + 210, x)),
              push = Math.sign(y || 1) * Math.max(0, h * 1.12 - Math.abs(y) * 0.9) * near;
            return cy + y + push;
          },
          x = k.x * W,
          l = 6 + p.speed * 0.42;
        D.streak(
          g,
          [
            [x - l, at(x - l)],
            [x - l / 2, at(x - l / 2)],
            [x, at(x)],
          ],
          C.flow,
          0.8,
          2,
        );
      });
      const top = [px + Math.sin(lean) * h * 2, cy + h - Math.cos(lean) * h * 2];
      D.line(g, px, cy + h, px, H, C.solid, 4);
      D.line(g, px, cy + h, top[0], top[1], C.solid, 9);
      D.dot(g, px, cy + h, 6, C.body, C.solid, 2);
      const L = 14 + 120 * D.clamp(Math.sqrt(q(p) / 6200), 0, 1);
      [0.35, 0.7].forEach((f) => {
        const x = D.lerp(px, top[0], f) - 8,
          y = D.lerp(cy + h, top[1], f);
        D.arrow(g, x - L, y, x, y, C.high, 4, 11);
      });
      D.arrow(g, 14, 22, 70, 22, C.flow, 2.5);
      D.text(g, "Air flow", 78, 22, { color: C.muted });
      g.restore();
      const box = v.narrow
        ? { x: 54, y: H + 32, w: v.w - 74, h: v.h - H - 74 }
        : { x: W + 62, y: 46, w: v.w - W - 86, h: v.h - 98 };
      D.plot(g, box, {
        x: [0, 100],
        y: [0, 6.2],
        xTicks: [0, 25, 50, 75, 100],
        yTicks: [0, 2, 4, 6],
        curves: [
          {
            points: Array.from({ length: 51 }, (_, i) => [i * 2, (0.6125 * (i * 2) ** 2) / 1000]),
            color: C.muted,
            dash: [5, 4],
          },
          { points: Array.from({ length: 51 }, (_, i) => [i * 2, q(p, i * 2) / 1000]), color: C.solid },
        ],
        mark: [p.speed, q(p) / 1000],
        xLabel: "Airspeed, m/s",
        yLabel: "Dynamic pressure, kPa (dashed: sea level)",
      });
    },
  });
})();
