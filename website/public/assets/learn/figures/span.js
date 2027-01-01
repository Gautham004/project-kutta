/* Lifting-line theory: how lift spreads along a wing, and what the tips cost. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    RAD = Math.PI / 180,
    slope = 2 * Math.PI;
  // Every wing is compared at the same lift coefficient. The solution is linear in the angle of attack.
  const solve = D.remember((p) => {
    const base = { aspect: p.aspect, taper: p.taper / 100, washout: p.washout * RAD, slope },
      a = P.liftingLine({ ...base, alpha: 0 }),
      b = P.liftingLine({ ...base, alpha: 0.1 }),
      alpha = (0.1 * (0.5 - a.CL)) / (b.CL - a.CL),
      k = P.liftingLine({ ...base, alpha });
    const ys = Array.from({ length: 81 }, (_, i) => -0.99 + (i * 1.98) / 80);
    return { k, alpha, ys, gamma: ys.map(k.circulation), local: ys.map(k.sectionLift) };
  });
  window.KuttaFigure.define("span", {
    ratio: 0.56,
    narrow: 1.15,
    model: "analytic",
    still: 3,
    warm: 1,
    note: "Prandtl’s lifting-line theory for a straight wing, solved at a wing lift coefficient of 0.5. It covers unswept wings of moderate to high aspect ratio with attached flow, and it leaves out friction and the fuselage. It shows where local cl is highest. It does not predict where stall begins, which also depends on the largest cl of each section.",
    controls: (p) => [
      { key: "aspect", label: "Aspect ratio", min: 4, max: 24, step: 1, value: 8, format: (v) => String(v) },
      {
        key: "taper",
        label: "Tip chord, as a share of the root",
        min: 20,
        max: 100,
        step: 5,
        value: p.taper0 ?? 60,
        format: (v) => v + "%",
      },
      {
        key: "washout",
        label: "Washout at the tip",
        min: 0,
        max: 6,
        step: 0.5,
        value: p.washout0 ?? 0,
        format: (v) => v.toFixed(1) + "°",
      },
    ],
    legend: () => [
      [C.force, "Lift carried at each point of the span"],
      [C.muted, "Elliptical distribution, the ideal", "dash"],
      [C.aux, "Local section cl"],
      [C.flow, "Trailing vortices"],
    ],
    readouts: (p) => {
      const { k } = solve(p);
      return [
        ["Induced drag coefficient at CL 0.50", k.CDi.toFixed(4)],
        ["Span efficiency e", k.e.toFixed(3)],
        ["Highest local cl", Math.max(...solve(p).local).toFixed(2)],
      ];
    },
    init: () => ({ t: 0 }),
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      const r = solve(p),
        m = v.narrow ? 14 : 60,
        B = v.w - m * 2,
        X = (y) => m + ((y + 1) / 2) * B,
        ly = v.h * 0.42,
        scale = v.h * 0.3,
        peak = (0.5 * 2) / Math.PI / p.aspect,
        chord = (y) => D.clamp(r.k.chord(y) * B, 3, 200),
        wy = v.h * 0.56;
      const lift = r.ys.map((y, i) => [X(y), ly - (r.gamma[i] / peak) * scale * 0.86]);
      D.path(g, [[X(-1), ly], ...lift, [X(1), ly]], {
        fill: D.rgba(C.force, 0.16),
        color: C.force,
        width: 2.6,
      });
      D.path(
        g,
        r.ys.map((y) => [X(y), ly - Math.sqrt(1 - y * y) * scale * 0.86]),
        { color: C.muted, width: 1.6, dash: [6, 5] },
      );
      D.path(
        g,
        r.ys.map((y, i) => [X(y), ly - (r.local[i] / 0.8) * scale]),
        { color: C.aux, width: 2 },
      );
      D.line(g, m, ly, v.w - m, ly, C.line, 1.5);
      for (let i = 4; i < 80; i += 6)
        D.arrow(g, lift[i + 1][0], ly - 2, lift[i + 1][0], lift[i + 1][1] + 3, D.rgba(C.force, 0.7), 1.6, 7);
      const cr = chord(0),
        ct = chord(1);
      D.path(
        g,
        [
          [X(-1), wy + (cr - ct) * 0.25],
          [X(0), wy],
          [X(1), wy + (cr - ct) * 0.25],
          [X(1), wy + (cr - ct) * 0.25 + ct],
          [X(0), wy + cr],
          [X(-1), wy + (cr - ct) * 0.25 + ct],
        ],
        { close: true, fill: C.body, color: C.solid, width: 2 },
      );
      const strength = 0.4 + (4 * 6) / p.aspect / 3;
      [-1, 1].forEach((q) => {
        const x0 = X(q),
          y0 = wy + (cr - ct) * 0.25 + ct,
          pts = [];
        for (let y = 0; y < v.h - y0; y += 2) {
          const a = y / 13 - s.t * 5;
          pts.push([x0 + Math.sin(a) * q * Math.min(12, 3 + y * 0.12) * strength - q * 4, y0 + y]);
        }
        D.path(g, pts, { color: C.flow, width: 0.8 + strength });
      });
      for (let i = 8; i < 73; i += 8) {
        const y = r.ys[i],
          x = X(y),
          y0 = wy + cr * 0.98,
          ph = (s.t * 0.6 + i * 0.37) % 1;
        D.streak(
          g,
          [
            [x, y0 + ph * (v.h - y0) - 14],
            [x, y0 + ph * (v.h - y0)],
          ],
          C.flow,
          0.6,
          1.8,
        );
      }
      D.text(g, "Lift along the span", m, 20, { weight: 600, size: 15 });
      D.text(g, "Wing from above", m + 4, wy + cr / 2 + 1, { size: 11.5, color: C.muted, plate: false });
      D.text(g, "Tip", X(-1), wy - 14, { align: "center", color: C.muted, view: v });
      D.text(g, "Tip", X(1), wy - 14, { align: "center", color: C.muted, view: v });
      D.text(g, "Root", X(0), wy - 14, { align: "center", color: C.muted });
    },
  });
})();
