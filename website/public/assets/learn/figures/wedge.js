/* Oblique shock on a compression corner: weak attached solution, or detachment when none exists. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    deg = (r) => (r * 180) / Math.PI,
    rad = (d) => (d * Math.PI) / 180,
    one = (v) => v.toFixed(1) + "°";
  const solve = D.remember((p) => P.obliqueShock(p.mach, rad(p.theta)));
  window.KuttaFigure.define("wedge", {
    ratio: 0.54,
    narrow: 1.0,
    model: "analytic",
    still: 5,
    warm: 3,
    note: "Weak solution of the θ-β-M relation for a perfect gas with γ = 1.4. When the turn is too steep for this Mach number no attached solution exists, so the curved shock is only a sketch and carries no numbers.",
    controls: (p) => [
      {
        key: "mach",
        label: "Upstream Mach number",
        min: 1.1,
        max: 5,
        step: 0.05,
        value: p.mach0 || 2,
        format: (v) => v.toFixed(2),
      },
      {
        key: "theta",
        label: "Wedge angle θ",
        min: 0,
        max: 45,
        step: 0.5,
        value: p.theta0 || 12,
        format: one,
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.high, "Shock wave"],
      [C.aux, "Shock angle β, from the original flow direction"],
      [C.low, "Flow-deflection angle θ, set by the wedge"],
    ],
    readouts: (p) => {
      const s = solve(p),
        m = P.maxDeflection(p.mach);
      return s
        ? [
            ["Shock angle β", one(deg(s.beta))],
            ["Mach number after", s.M2.toFixed(2)],
            ["Static pressure", "× " + s.p.toFixed(2)],
            ["Total pressure kept", (100 * s.p0).toFixed(1) + "%"],
            ["Steepest attached turn", one(deg(m.theta))],
          ]
        : [
            ["Shock angle β", "no attached solution"],
            ["Steepest attached turn at this Mach", one(deg(m.theta))],
            ["What to try", "a gentler wedge or a higher Mach number"],
          ];
    },
    init() {
      const r = D.random(7);
      return { r, list: Array.from({ length: 170 }, () => ({ d: r() * 3.4 - 1.25, h: r() * 1.7 })) };
    },
    step(s, dt, p) {
      const k = solve(p),
        slow = k ? 1 / k.rho : 0.4;
      s.list.forEach((q) => {
        q.d += dt * 0.55 * (q.after ? D.clamp(slow * 1.25, 0.35, 1) : 1);
        if (q.d > 2.2) {
          q.d = -1.25 - s.r() * 0.1;
          q.h = s.r() * 1.7;
        }
      });
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w / 2.9, v.h / 1.5),
        ox = v.w * 0.36,
        oy = v.h * 0.83,
        X = (x) => ox + x * S,
        Y = (y) => oy - y * S,
        k = solve(p),
        th = rad(p.theta),
        T = Math.tan(th),
        edge = (v.w - ox) / S;
      const hit = k
        ? (h) => h / Math.tan(k.beta)
        : (h) => -0.16 + (0.5 * h * h) / (1 + 0.25 * h * h) + 0.18 * h; // the second form is the schematic bow shock
      const place = (d, h) => {
        const xs = hit(h);
        if (d <= xs) return [d, h, false];
        if (k) return [xs + (d - xs) * Math.cos(th), h + (d - xs) * Math.sin(th), true];
        const x = xs + (d - xs) * 0.9,
          near = Math.exp(-h / 0.5),
          base = Math.max(0, x) * T,
          lift = D.lerp(0.45, 1, near) * base * Math.exp(-h * 0.25);
        return [x, h + lift * D.smooth(xs, xs + 0.5, d) + 0.0, true];
      };
      s.list.forEach((q) => {
        const pts = [];
        for (let i = 5; i >= 0; i--) {
          const a = place(q.d - i * 0.03, q.h);
          pts.push([X(a[0]), Y(a[1])]);
        }
        q.after = place(q.d, q.h)[2];
        D.streak(g, pts, C.flow, 0.9, 2);
      });
      const far = edge + 0.2;
      D.path(
        g,
        [
          [-5, 0],
          [0, 0],
          [far, far * T],
          [far, -2],
          [-5, -2],
        ].map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      const shock = [];
      for (let h = 0; h <= 2.4; h += 0.04) shock.push([X(hit(h)), Y(h)]);
      D.path(g, shock, { color: C.high, width: 4, dash: k ? [] : [10, 7] });
      D.line(g, X(0), Y(0), X(far), Y(0), C.muted, 1.3, [5, 5]);
      const arc = (r, a, color, label, dx) => {
        g.strokeStyle = color;
        g.lineWidth = 2.4;
        g.beginPath();
        g.arc(X(0), Y(0), r * S, -a, 0);
        g.stroke();
        D.text(
          g,
          label,
          X(0) + (r * S + 12) * Math.cos(a / 2) + (dx || 0),
          Y(0) - (r * S + 12) * Math.sin(a / 2),
          { color, view: v },
        );
      };
      if (p.theta > 0) arc(0.95, th, C.low, "θ " + one(p.theta));
      if (k) arc(0.42, k.beta, C.aux, "β " + one(deg(k.beta)));
      const M = v.narrow ? 12 : 13;
      D.text(g, `Mach ${p.mach.toFixed(2)}`, 14, Y(0.55), { size: M + 2, weight: 600 });
      D.arrow(g, 14, Y(0.42), 74, Y(0.42), C.flow, 2.5);
      if (k) {
        const m = hit(0.95) + 0.55;
        D.text(
          g,
          `Mach ${k.M2.toFixed(2)}\npressure × ${k.p.toFixed(2)}`,
          X(Math.min(m, edge - 0.55)),
          Y(Math.min(1.12, 0.62 + 0.6 * T + 0.2)),
          { view: v },
        );
        D.text(g, "Attached shock", v.w / 2, 20, { align: "center", weight: 600, size: 15 });
      } else {
        D.text(g, "The shock has detached", v.w / 2, 20, {
          align: "center",
          weight: 600,
          size: 15,
          color: C.high,
        });
        D.text(
          g,
          "Sketch: the shock stands ahead of the corner,\nwith a pocket of subsonic flow behind it",
          v.w / 2,
          48,
          { align: "center", color: C.muted },
        );
      }
    },
  });
})();
