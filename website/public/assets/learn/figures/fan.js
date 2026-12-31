/* Prandtl-Meyer expansion around a convex corner. The whole field is evaluated from the exact simple-wave solution. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    deg = (r) => (r * 180) / Math.PI,
    rad = (d) => (d * Math.PI) / 180;
  const solve = D.remember((p) => {
    const theta = rad(p.turn),
      nu1 = P.prandtlMeyer(p.mach),
      e = P.expansion(p.mach, theta),
      rays = [],
      n = 24;
    for (let i = 0; i <= n; i++) {
      const turned = (theta * i) / n,
        M = P.machFromPrandtlMeyer(nu1 + turned);
      rays.push({ phi: P.machAngle(M) - turned, M, turned });
    }
    return { theta, e, rays, base: p.mach * Math.sqrt(P.isentropic(p.mach).T) };
  });
  // Local state at a point, from its angle around the corner.
  function local(k, x, y) {
    const phi = Math.atan2(y, x);
    let a = k.rays[0];
    if (phi >= a.phi) return a;
    const z = k.rays[k.rays.length - 1];
    if (phi <= z.phi) return z;
    for (let i = 1; i < k.rays.length; i++)
      if (phi >= k.rays[i].phi) {
        const b = k.rays[i],
          c = k.rays[i - 1],
          t = (c.phi - phi) / (c.phi - b.phi || 1);
        return { M: D.lerp(c.M, b.M, t), turned: D.lerp(c.turned, b.turned, t) };
      }
    return z;
  }
  window.KuttaFigure.define("fan", {
    ratio: 0.54,
    narrow: 1.05,
    model: "analytic",
    still: 5,
    warm: 3,
    note: "Prandtl–Meyer function and isentropic relations for a perfect gas with γ = 1.4. The turn is smooth and spread over the fan, so total pressure is kept.",
    controls: () => [
      {
        key: "mach",
        label: "Upstream Mach number",
        min: 1.05,
        max: 4,
        step: 0.05,
        value: 1.8,
        format: (v) => v.toFixed(2),
      },
      {
        key: "turn",
        label: "Turn away from the flow",
        min: 1,
        max: 35,
        step: 0.5,
        value: 18,
        format: (v) => v.toFixed(1) + "°",
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.low, "Expansion waves"],
      [C.solid, "Wall", "area"],
    ],
    readouts: (p) => {
      const e = solve(p).e;
      return [
        ["Mach number after", e.M2.toFixed(2)],
        ["Static pressure", "× " + e.p.toFixed(2)],
        ["Density", "× " + e.rho.toFixed(2)],
        ["Static temperature", "× " + e.T.toFixed(2)],
        [
          "Fan spreads between",
          deg(e.mu1).toFixed(0) + "° and " + String((deg(e.mu2) - p.turn).toFixed(0)).replace("-", "−") + "°",
        ],
      ];
    },
    init() {
      const r = D.random(17);
      return {
        r,
        list: Array.from({ length: 280 }, () => ({ x: r() * 3 - 1.3, y: r() * 2, trail: [], fresh: true })),
      };
    },
    step(s, dt, p) {
      const k = solve(p);
      s.list.forEach((q) => {
        const n = 2;
        for (let i = 0; i < n; i++) {
          const a = local(k, q.x, q.y),
            V = (a.M * Math.sqrt(P.isentropic(a.M).T)) / k.base;
          q.x += ((dt * 0.6) / n) * V * Math.cos(a.turned);
          q.y -= ((dt * 0.6) / n) * V * Math.sin(a.turned);
        }
        if (q.fresh && q.x > 0) {
          q.y -= 0;
        }
        q.fresh = false;
        q.trail.push([q.x, q.y]);
        if (q.trail.length > 8) q.trail.shift();
        if (q.x > 2.1 || q.y < -1.6 || (q.x > 0 && q.y < -q.x * Math.tan(k.theta) - 0.002)) {
          q.x = -1.35 - s.r() * 0.12;
          q.y = s.r() * 2;
          q.trail = [];
        }
      });
    },
    draw(g, s, p, v) {
      const k = solve(p),
        S = Math.min(v.w / 2.9, v.h / 1.55),
        ox = v.w * 0.4,
        oy = v.h * (v.narrow ? 0.55 : 0.58),
        X = (x) => ox + x * S,
        Y = (y) => oy - y * S,
        R = 3;
      const shown = k.rays.filter((_, i) => i % 3 === 0);
      shown.forEach((q, i) =>
        D.line(
          g,
          X(0),
          Y(0),
          X(R * Math.cos(q.phi)),
          Y(R * Math.sin(q.phi)),
          C.low,
          i === 0 || i === shown.length - 1 ? 2.6 : 1.3,
        ),
      );
      s.list.forEach((q) => {
        if (q.trail.length > 2)
          D.streak(
            g,
            q.trail.map((a) => [X(a[0]), Y(a[1])]),
            C.flow,
            0.9,
            2,
          );
      });
      D.path(
        g,
        [
          [-4, 0],
          [0, 0],
          [R, -R * Math.tan(k.theta)],
          [R, -5],
          [-4, -5],
        ].map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      D.line(g, X(0), Y(0), X(1.2), Y(0), C.muted, 1.3, [5, 5]);
      g.strokeStyle = C.solid;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(X(0), Y(0), S * 0.6, 0, k.theta);
      g.stroke();
      if (!v.narrow)
        D.text(g, p.turn.toFixed(1) + "° turn", X(0.66), Y(-0.33 * Math.tan(k.theta) - 0.04), {});
      D.text(g, `Mach ${p.mach.toFixed(2)}\npressure 1`, X(-0.95), Y(0.62), { size: 14 });
      D.text(g, `Mach ${k.e.M2.toFixed(2)}\npressure × ${k.e.p.toFixed(2)}`, v.w - 14, Y(-0.12), {
        align: "right",
        size: 14,
      });
      D.text(
        g,
        "Expansion fan",
        X(1.0 * Math.cos(k.rays[8].phi)),
        Math.max(24, Y(1.0 * Math.sin(k.rays[8].phi)) - 6),
        { align: "center", color: C.low, weight: 600, view: v },
      );
      const by = v.h - 24,
        bx = 16;
      D.text(g, "Faster, and lower pressure, density and temperature: the opposite of a shock", bx, by, {
        color: C.text,
        size: v.narrow ? 11 : 13,
        view: v,
      });
    },
  });
})();
