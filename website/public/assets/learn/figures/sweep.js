/* Wing sweep: the incoming velocity split along and across the leading edge. Top-down view. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    rad = (d) => (d * Math.PI) / 180;
  window.KuttaFigure.define("sweep", {
    ratio: 0.54,
    narrow: 1.35,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "The wind V∞ is split into V∞ cos Λ across the leading edge and V∞ sin Λ along it, so Mₙ = M∞ cos Λ, where Λ is the leading-edge sweep. It treats the wing as endless and swept, so it is a useful first idea and not a prediction of a real wing.",
    controls: () => [
      {
        key: "sweep",
        label: "Leading-edge sweep Λ",
        min: 0,
        max: 65,
        step: 1,
        value: 35,
        format: (v) => v + "°",
      },
      {
        key: "mach",
        label: "Freestream Mach number",
        min: 0.5,
        max: 2.5,
        step: 0.05,
        value: 0.85,
        format: (v) => v.toFixed(2),
      },
    ],
    legend: () => [
      [C.flow, "Incoming air"],
      [C.high, "Component across the leading edge"],
      [C.aux, "Component along the leading edge"],
      [C.solid, "Wing, seen from above", "area"],
    ],
    readouts: (p) => {
      const n = p.mach * Math.cos(rad(p.sweep));
      return [
        ["Unswept: normal Mach number", p.mach.toFixed(2)],
        ["Swept: normal Mach number Mₙ", n.toFixed(2)],
        ["Along the span", (p.mach * Math.sin(rad(p.sweep))).toFixed(2)],
      ];
    },
    init() {
      const r = D.random(8);
      return { r, list: Array.from({ length: 150 }, () => ({ x: r(), y: r() })) };
    },
    step(s, dt, p) {
      s.list.forEach((q) => {
        q.x += dt * (0.12 + 0.12 * p.mach);
        if (q.x > 1) {
          q.x -= 1;
          q.y = s.r();
        }
      });
    },
    draw(g, s, p, v) {
      const w = v.narrow ? v.w : v.w / 2,
        h = v.narrow ? v.h / 2 : v.h;
      [0, p.sweep].forEach((angle, i) => {
        const ox = v.narrow ? 0 : i * w,
          oy = v.narrow ? i * h : 0,
          a = rad(angle),
          span = h * 0.62,
          chord = Math.min(w * 0.17, 78),
          rx = ox + w * (0.46 - 0.2 * Math.sin(a)),
          ry = oy + h * 0.9,
          tip = Math.min(span, (w * 0.6) / Math.max(0.35, Math.tan(a))),
          lead = (y) => rx + (ry - y) * Math.tan(a);
        g.save();
        g.beginPath();
        g.rect(ox, oy, w, h);
        g.clip();
        s.list.forEach((q) => {
          const x = ox + q.x * w,
            y = oy + 40 + q.y * (h - 50),
            l = 22 * Math.sqrt(p.mach) + 6;
          D.streak(
            g,
            [
              [x - l, y],
              [x - l / 2, y],
              [x, y],
            ],
            C.flow,
            0.6,
            1.8,
          );
        });
        const ty = ry - tip;
        D.path(
          g,
          [
            [rx, ry],
            [lead(ty), ty],
            [lead(ty) + chord * 0.62, ty],
            [rx + chord, ry],
          ],
          { close: true, fill: C.body, color: C.solid, width: 2.2 },
        );
        g.fillStyle = C.body;
        g.fillRect(ox, ry, w, h * 0.1);
        D.line(g, ox, ry, ox + w, ry, C.solid, 2);
        D.text(g, "Fuselage", ox + w - 12, ry + (oy + h - ry) / 2, {
          align: "right",
          color: C.muted,
          plate: false,
        });
        // velocity triangle at mid span
        const my = ry - tip * 0.62,
          mx = lead(my),
          L = Math.min(w * 0.3 * (0.6 + 0.4 * p.mach), w * 0.42),
          sx = mx - L - 6,
          n = L * Math.cos(a),
          t = L * Math.sin(a),
          nx = Math.cos(a),
          ny = Math.sin(a); // normal points into the wing
        D.arrow(g, sx, my, sx + L, my, C.flow, 4, 13);
        if (angle > 0) {
          D.arrow(g, sx, my, sx + n * nx, my + n * ny, C.high, 4, 13);
          D.arrow(
            g,
            sx + n * nx,
            my + n * ny,
            sx + n * nx + t * Math.sin(a),
            my + n * ny - t * Math.cos(a),
            C.aux,
            4,
            13,
          );
          D.line(g, rx, ry, rx, Math.max(oy + 60, ty), C.muted, 1.4, [5, 5]);
          const R = tip * 0.24;
          g.strokeStyle = C.solid;
          g.lineWidth = 1.8;
          g.beginPath();
          g.arc(rx, ry, R, -Math.PI / 2, -Math.PI / 2 + a);
          g.stroke();
          D.text(g, "Λ " + angle + "°", rx + (R + 8) * Math.sin(a / 2) - 2, ry - (R + 14) * Math.cos(a / 2), {
            align: "center",
          });
        }
        D.text(g, i ? "Swept wing" : "Straight wing", ox + w / 2, oy + 20, {
          align: "center",
          weight: 600,
          size: 15,
        });
        const m = p.mach * Math.cos(a);
        D.text(
          g,
          i ? `M∞ ${p.mach.toFixed(2)},  Mₙ ${m.toFixed(2)}` : `Mₙ = M∞ = ${p.mach.toFixed(2)}`,
          ox + 12,
          my - 24,
          { color: i ? C.high : C.flow, view: { w: ox + w } },
        );
        g.restore();
      });
      if (v.narrow) D.line(g, 0, h, v.w, h, C.line, 1);
      else D.line(g, w, 0, w, v.h, C.line, 1);
    },
  });
})();
