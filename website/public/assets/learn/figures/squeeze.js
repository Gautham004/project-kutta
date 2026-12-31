/* Compressibility: air brought to rest at a nose, density from the isentropic relations. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    ratio = (M) => 1 / P.isentropic(M).rho,
    at = (M) => ratio(M);
  window.KuttaFigure.define("squeeze", {
    ratio: 0.52,
    narrow: 1.1,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "Isentropic relation ρ₀/ρ = (1 + 0.2M²)^2.5 for air slowed to rest without a shock, so the control stops at Mach 1. The blocks each hold the same mass of air.",
    controls: () => [
      {
        key: "mach",
        label: "Mach number",
        min: 0.05,
        max: 1,
        step: 0.05,
        value: 0.6,
        format: (v) => v.toFixed(2),
      },
    ],
    legend: () => [
      [C.flow, "Blocks of air with equal mass", "area"],
      [C.high, "Squeezed air near the nose", "area"],
      [C.muted, "5% change in density", "dash"],
    ],
    readouts: (p) => [
      ["Density where the air stops", "× " + at(p.mach).toFixed(3)],
      ["Change from the free stream", "+" + (100 * (at(p.mach) - 1)).toFixed(1) + "%"],
      ["Treating density as constant", p.mach <= 0.3 ? "a fair approximation" : "increasingly wrong"],
    ],
    init: () => ({ t: 0 }),
    step(s, dt, p) {
      s.t += dt * (0.25 + 0.75 * p.mach);
    },
    draw(g, s, p, v) {
      const W = v.narrow ? v.w : v.w * 0.55,
        H = v.narrow ? v.h * 0.48 : v.h,
        cy = H * 0.52,
        nx = W * 0.82,
        R = H * 0.24;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      g.fillStyle = C.body;
      g.strokeStyle = C.solid;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(nx + R * 0.9, cy, R, 0, 6.2832);
      g.fill();
      g.stroke();
      g.fillRect(nx + R * 0.9, cy - R + 1, W, R * 2 - 2);
      const face = nx - R * 0.1,
        u = (d) => 1 - 1 / (1 + d / (R * 0.55)) ** 2,
        M = p.mach;
      const pos = [0];
      let d = 0;
      const list = [];
      let q = -((s.t * 0.9) % 1);
      for (let i = 0; i < 1600 && d < W; i++) {
        const h = 1.2,
          k = u(d + 0.6);
        d += h;
        q += h / 46 / Math.max(0.12, k);
        if (q >= list.length) {
          const m = M * k,
            r = Math.min(ratio(M) / ratio(m), ratio(M));
          list.push([d, r, k]);
        }
      }
      void pos;
      list.forEach(([dist, r]) => {
        const w = 30 / Math.sqrt(r) ** 1.0 / (r > 1 ? Math.sqrt(r) : 1),
          x = face - dist,
          f = D.clamp((r - 1) / 0.5, 0, 1);
        if (x < -40 || dist < w * 0.4) return;
        const hgt = 46;
        g.fillStyle = f > 0.12 ? D.rgba(C.high, 0.25 + 0.55 * f) : D.rgba(C.flow, 0.3);
        g.strokeStyle = f > 0.12 ? C.high : C.flow;
        g.lineWidth = 1.6;
        g.fillRect(x - w / 2, cy - hgt / 2, w, hgt);
        g.strokeRect(x - w / 2, cy - hgt / 2, w, hgt);
      });
      D.arrow(g, 14, 24, 70, 24, C.flow, 2.5);
      D.text(g, "Air flow", 78, 24, { color: C.muted });
      D.text(g, "Air stops here", face - 4, cy + 52, { align: "right", color: C.high });
      D.text(g, "Nose", nx + R * 0.95, cy, { align: "center", color: C.muted, plate: false });
      g.restore();
      const box = v.narrow
        ? { x: 54, y: H + 30, w: v.w - 74, h: v.h - H - 72 }
        : { x: W + 60, y: 46, w: v.w - W - 84, h: v.h - 98 };
      D.plot(g, box, {
        x: [0, 1],
        y: [1, 1.65],
        xTicks: [0, 0.3, 0.6, 1],
        yTicks: [1, 1.2, 1.4, 1.6],
        curves: [
          { points: Array.from({ length: 51 }, (_, i) => [i / 50, at(i / 50)]), color: C.solid },
          {
            points: [
              [0, 1.05],
              [1, 1.05],
            ],
            color: C.muted,
            dash: [5, 4],
          },
        ],
        mark: [p.mach, at(p.mach)],
        xLabel: "Mach number",
        yLabel: "Density at the nose, ÷ free stream",
      });
    },
  });
})();
