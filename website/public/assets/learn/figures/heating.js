/* Aerodynamic heating: stagnation temperature against Mach number. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    total = (p, M = p.mach) => (p.air + 273.15) / P.isentropic(M).T,
    celsius = (T) => String(Math.round(T - 273.15)).replace("-", "−") + " °C";
  window.KuttaFigure.define("heating", {
    ratio: 0.52,
    narrow: 1.1,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "Stagnation temperature from T₀ = T(1 + 0.2M²) for a perfect gas. It is the temperature of air brought to rest, not the skin temperature, which also depends on radiation, materials and time. Above roughly Mach 5, real air absorbs energy in other ways and the formula overestimates.",
    controls: () => [
      {
        key: "mach",
        label: "Mach number",
        min: 0.5,
        max: 6,
        step: 0.1,
        value: 3,
        format: (v) => v.toFixed(1),
      },
      {
        key: "air",
        label: "Air temperature",
        min: -70,
        max: 30,
        step: 1,
        value: -56,
        format: (v) => String(v).replace("-", "−") + " °C",
      },
    ],
    legend: () => [
      [C.flow, "Incoming air"],
      [C.high, "Hot air near the nose", "area"],
      [C.solid, "Stagnation temperature"],
    ],
    readouts: (p) => [
      ["Air brought to rest", celsius(total(p))],
      ["Rise above the surrounding air", Math.round(total(p) - p.air - 273.15) + " °C"],
    ],
    init() {
      const r = D.random(3);
      return { t: 0, r, list: Array.from({ length: 170 }, () => ({ x: r() * 2 - 1.5, y: r() * 2 - 1 })) };
    },
    step(s, dt, p) {
      s.t += dt;
      s.list.forEach((q) => {
        q.x += dt * (0.35 + 0.12 * p.mach) * (q.slow || 1);
        if (q.x > 0.75) {
          q.x = -1.5;
          q.y = s.r() * 2 - 1;
        }
      });
    },
    draw(g, s, p, v) {
      const W = v.narrow ? v.w : v.w * 0.52,
        H = v.narrow ? v.h * 0.52 : v.h,
        S = Math.min(W / 1.9, H / 1.25),
        cx = W * 0.72,
        cy = H * 0.52,
        X = (x) => cx + x * S,
        Y = (y) => cy - y * S,
        heat = D.clamp((total(p) - 250) / 1100, 0.04, 1),
        R = 0.32,
        gap = p.mach > 1 ? 0.07 + 0.16 / (p.mach * p.mach) : 0.3,
        front = (y) => -R - gap + (0.85 * y * y) / (1 + 0.35 * p.mach);
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      [0.24, 0.16, 0.09].forEach((d, i) => {
        g.strokeStyle = D.rgba(C.high, heat * (0.16 + 0.22 * i));
        g.lineWidth = d * S * 0.8;
        g.beginPath();
        g.arc(cx, cy, (R + 0.05) * S, Math.PI * 0.62, Math.PI * 1.38);
        g.stroke();
      });
      s.list.forEach((q) => {
        const near = Math.hypot(q.x, q.y),
          ahead = q.x < front(q.y) || p.mach <= 1,
          y =
            q.x < -R - gap
              ? q.y
              : Math.sign(q.y || 1) *
                Math.max(
                  Math.abs(q.y),
                  Math.sqrt(
                    q.y * q.y +
                      (q.x < 0 ? Math.max(0, (R + 0.03) ** 2 - q.x * q.x) : (R + 0.03) ** 2) *
                        Math.exp(-Math.abs(q.y) * 1.4),
                  ),
                );
        q.slow = ahead ? 1 : D.clamp(0.25 + near - R, 0.25, 0.9);
        const l = 0.09 * q.slow + 0.02;
        D.streak(
          g,
          [
            [X(q.x - l), Y(y)],
            [X(q.x), Y(y)],
          ],
          ahead ? C.flow : C.high,
          0.85,
          2,
        );
      });
      D.path(
        g,
        Array.from({ length: 25 }, (_, i) => {
          const a = Math.PI / 2 + (i / 24) * Math.PI;
          return [X(R * Math.cos(a)), Y(R * Math.sin(a))];
        }).concat([
          [W + 10, Y(-R * 1.25)],
          [W + 10, Y(R * 1.25)],
        ]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      if (p.mach > 1) {
        const pts = [];
        for (let y = -1.1; y <= 1.1; y += 0.05) pts.push([X(front(y)), Y(y)]);
        D.path(g, pts, { color: C.high, width: 3 });
        D.text(g, "Bow shock", X(front(0.46)) - 10, Y(0.46), { align: "right", color: C.high, view: v });
      }
      D.text(g, celsius(total(p)), X(-R - 0.03), cy + S * 0.02, { align: "right", weight: 600, size: 15 });
      D.text(g, "at the nose", X(-R - 0.03), cy + S * 0.02 + 20, { align: "right", color: C.muted });
      D.arrow(g, 14, 24, 70, 24, C.flow, 2.5);
      D.text(g, "Air at " + celsius(p.air + 273.15), 78, 24, { color: C.muted });
      g.restore();
      if (!v.narrow) D.line(g, W, 0, W, v.h, C.line, 1);
      const box = v.narrow
          ? { x: 56, y: H + 34, w: v.w - 76, h: v.h - H - 84 }
          : { x: W + 66, y: 46, w: v.w - W - 90, h: v.h - 104 },
        most = total(p, 6) - 273.15,
        ticks = [0, 500, 1000, 1500, 2000].filter((t) => t < most);
      D.plot(g, box, {
        x: [0, 6],
        y: [-100, most],
        xTicks: [0, 1, 2, 3, 4, 5, 6],
        yTicks: ticks,
        curves: [
          {
            points: Array.from({ length: 61 }, (_, i) => [i / 10, total(p, i / 10) - 273.15]),
            color: C.solid,
          },
          {
            points: [
              [0, p.air],
              [6, p.air],
            ],
            color: C.flow,
            dash: [5, 5],
          },
        ],
        mark: [p.mach, total(p) - 273.15],
        xLabel: "Mach number",
        yLabel: "Stagnation temperature, °C",
      });
    },
  });
})();
