/* Critical Mach number: local speed-up over a symmetric section, pocket of supersonic flow, shock. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics;
  const STAGES = [
    "All of the flow is subsonic",
    "One spot reaches Mach 1",
    "A supersonic pocket forms",
    "A shock ends the pocket",
    "Drag climbs quickly",
  ];
  // The critical Mach number is calculated. How the pocket grows beyond it is a sketch.
  const state = D.remember((p) => {
    const Mc = P.criticalMach(p.cp),
      e = D.clamp((p.mach - Mc) / (1 - Mc), 0, 1),
      stage = p.mach < Mc - 0.006 ? 0 : e < 0.05 ? 1 : e < 0.2 ? 2 : e < 0.5 ? 3 : 4,
      t = 0.075 + 0.12 * (-p.cp - 0.25),
      foil = D.foil(t, 0, 0.4, 50);
    return {
      Mc,
      e,
      stage,
      foil,
      flow: D.around({
        top: (x) => (x < 0 ? 0.03 * Math.exp(-((x / 0.1) ** 2)) : x < 1 ? D.heightAt(foil.up, x) : 0.004),
        bottom: (x) => (x < 0 ? 0.03 * Math.exp(-((x / 0.1) ** 2)) : x < 1 ? D.heightAt(foil.up, x) : 0.004),
        reach: 0.38,
        from: -1.5,
        to: 3,
      }),
    };
  });
  window.KuttaFigure.define("transonic", {
    ratio: 0.52,
    narrow: 1.2,
    model: "analytic",
    still: 4,
    warm: 3,
    note: "The critical Mach number is estimated with the Prandtl–Glauert rule and the isentropic sonic pressure, for the lowest pressure you choose. The size of the pocket, the shock position and the drag steps are a sketch.",
    controls: (p) => [
      {
        key: "mach",
        label: "Freestream Mach number",
        min: 0.5,
        max: 0.95,
        step: 0.01,
        value: p.start || 0.8,
        format: (v) => v.toFixed(2),
      },
      {
        key: "cp",
        label: "Lowest pressure coefficient at low speed",
        min: -1.1,
        max: -0.25,
        step: 0.01,
        value: -0.43,
        format: (v) =>
          v.toFixed(2).replace("-", "−") + (v > -0.4 ? " (thin)" : v > -0.7 ? " (medium)" : " (thick)"),
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.aux, "Locally supersonic pocket", "area"],
      [C.high, "Shock wave"],
      [C.solid, "Airfoil", "area"],
    ],
    readouts: (p) => {
      const s = state(p);
      return [
        ["Critical Mach number, estimated", s.Mc.toFixed(2)],
        ["Freestream", p.mach.toFixed(2) + (p.mach < s.Mc ? ", below critical" : ", above critical")],
        ["Stage", STAGES[s.stage].toLowerCase()],
      ];
    },
    init: () => ({ far: D.tracers(300, 5, { x0: -0.75, x1: 1.75, s0: -0.95, s1: 0.95 }), t: 0 }),
    step(s, dt, p) {
      s.t += dt;
      s.far.step(state(p).flow, dt, 0.35 + 0.3 * p.mach);
    },
    draw(g, s, p, v) {
      const k = state(p),
        side = v.narrow ? 0 : v.w * 0.33,
        W = v.w - side,
        H = v.narrow ? v.h * 0.52 : v.h,
        S = Math.min(W / 1.75, H / 1.05),
        X = (x) => W * 0.2 + x * S * 0.98,
        Y = (y) => H * 0.52 - y * S;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      s.far.draw(g, k.flow, X, Y, C.flow, 0.12, 0.85, 2);
      const tone = (list, close, o) =>
        D.path(
          g,
          list.map((q) => [X(q[0]), Y(q[1])]),
          { close, ...o },
        );
      if (k.stage >= 1) {
        const a = 0.3 - 0.2 * Math.min(1, k.e * 2.2),
          b = 0.36 + 0.56 * Math.sqrt(k.e),
          h = 0.02 + 0.52 * Math.pow(k.e, 0.75);
        [1, -1].forEach((m) => {
          const pts = [];
          for (let i = 0; i <= 24; i++) {
            const x = a + ((b - a) * i) / 24;
            pts.push([x, m * D.heightAt(k.foil.up, x)]);
          }
          const c = pts.slice();
          for (let i = 24; i >= 0; i--) {
            const f = i / 24,
              x = a + (b - a) * f;
            c.push([
              x,
              m *
                (D.heightAt(k.foil.up, x) +
                  h *
                    Math.pow(Math.sin(Math.PI * Math.min(0.5, f * 0.62)), 0.8) *
                    (k.stage >= 3 ? 1 : Math.sin(Math.PI * Math.max(0.0, 1 - f)) ** 0.5)),
            ]);
          }
          tone(c, true, { fill: D.rgba(C.aux, 0.3), color: C.aux, width: 1.5 });
          if (k.stage >= 3) {
            const y0 = D.heightAt(k.foil.up, b),
              top = h * Math.pow(Math.sin(Math.PI * Math.min(0.5, 0.62)), 0.8);
            D.line(g, X(b), Y(m * y0), X(b), Y(m * (y0 + top * 1.05)), C.high, 4);
          }
        });
        const l = [(a + b) / 2, k.foil.up[20][1] + h * 0.45];
        if (k.e > 0.16)
          D.text(g, "Mach above 1", X(l[0]), Y(l[1]), { align: "center", color: C.aux, view: { w: W } });
        if (k.stage >= 3)
          D.text(g, "Shock", X(b) + 10, Y(k.foil.up[20][1] + h * 0.8), { color: C.high, view: { w: W } });
        if (k.stage === 1)
          D.text(g, "Mach 1 reached here", X(0.32), Y(0.24), { align: "center", color: C.aux });
      }
      tone(k.foil.outline, true, { fill: C.body, color: C.solid, width: 2.2 });
      D.arrow(g, 14, H - 24, 70, H - 24, C.flow, 2.5);
      D.text(g, `Freestream Mach ${p.mach.toFixed(2)}`, 78, H - 24, { weight: 600 });
      D.text(g, "The air speeds up over the thickest part", W / 2, 20, {
        align: "center",
        size: 14,
        weight: 600,
        view: { w: W },
      });
      g.restore();
      if (!v.narrow) D.line(g, W, 0, W, v.h, C.line, 1);
      const box = v.narrow
          ? { x: 44, y: H + 38, w: v.w - 64, h: v.h * 0.2 }
          : { x: W + 46, y: 42, w: side - 66, h: v.h * 0.36 },
        xs = Array.from({ length: 46 }, (_, i) => 0.5 + i * 0.01),
        lowest = Math.max(-2.2, P.glauert(p.cp, 0.95));
      const q = D.plot(g, box, {
        x: [0.5, 0.95],
        y: [0, Math.max(1.6, -lowest)],
        xTicks: [0.5, 0.6, 0.7, 0.8, 0.9],
        curves: [
          { points: xs.map((m) => [m, -P.glauert(p.cp, m)]), color: C.solid },
          { points: xs.map((m) => [m, -P.criticalCp(m)]), color: C.aux, dash: [6, 4] },
        ],
        mark: [p.mach, -P.glauert(p.cp, p.mach)],
        xLabel: "Freestream Mach number",
        yLabel: "Suction, −Cp",
      });
      D.dot(g, q.X(k.Mc), q.Y(-P.criticalCp(k.Mc)), 5, C.back, C.aux, 2);
      D.text(g, "needed for\nMach 1", q.X(0.64), box.y + 12, { size: 11, color: C.aux, plate: false });
      const ly = v.narrow ? box.y + box.h + 58 : box.y + box.h + 64,
        gap = Math.min(28, (v.h - ly - 6) / 5);
      STAGES.forEach((t, i) => {
        if (v.narrow && i !== k.stage) return;
        const y = v.narrow ? v.h - 18 : ly + i * gap,
          on = i === k.stage;
        if (y > v.h - 4) return;
        D.dot(g, box.x - 20 + (v.narrow ? 0 : 0), y, on ? 6 : 4, on ? C.force : C.line);
        D.text(g, t, box.x - 6, y, {
          size: 12.5,
          color: on ? C.text : C.muted,
          weight: on ? 600 : 400,
          plate: false,
        });
      });
    },
  });
})();
