/* Stationary normal shock in a straight duct, ideal-gas relations. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    f2 = (v) => v.toFixed(2);
  const MOLECULES = 260;
  window.KuttaFigure.define("shock", {
    ratio: 0.5,
    narrow: 1.15,
    model: "analytic",
    still: 5,
    warm: 3,
    note: "Normal-shock relations for a calorically perfect gas with γ = 1.4, as tabulated in NACA Report 1135. The dots slow down and crowd together by the calculated ratios. A real shock is far thinner than the line.",
    controls: (p) => [
      {
        key: "mach",
        label: "Upstream Mach number",
        min: 1.05,
        max: 5,
        step: 0.05,
        value: p.start || 2,
        format: f2,
      },
    ],
    legend: () => [
      [C.flow, "Air, moving left to right", "dot"],
      [C.high, "Shock wave"],
      [C.muted, "Upstream value", "area"],
      [C.aux, "Downstream value", "area"],
    ],
    readouts: (p) => {
      const s = P.normalShock(p.mach);
      return [
        ["Mach number after", f2(s.M2)],
        ["Static pressure", "× " + f2(s.p)],
        ["Density", "× " + f2(s.rho)],
        ["Static temperature", "× " + f2(s.T)],
        ["Total pressure kept", (s.p0 * 100).toFixed(1) + "%"],
      ];
    },
    init() {
      const r = D.random(2);
      return { r, list: Array.from({ length: MOLECULES }, () => ({ m: r(), y: r() })) };
    },
    step(s, dt, p) {
      const k = P.normalShock(p.mach),
        total = 0.5 + 0.5 * k.rho;
      s.list.forEach((q) => {
        q.m += (dt * 0.3 * Math.sqrt(p.mach)) / total;
        if (q.m > 1) {
          q.m -= 1;
          q.y = s.r();
        }
      });
    },
    draw(g, s, p, v) {
      const k = P.normalShock(p.mach),
        H = v.h * (v.narrow ? 0.4 : 0.5),
        top = 40,
        X0 = 0,
        W = v.w,
        sx = W * 0.5,
        total = 0.5 + 0.5 * k.rho,
        up = 0.5 / total,
        at = (m) => (m < up ? (m / up) * 0.5 : 0.5 + ((m - up) / (1 - up)) * 0.5) * W;
      g.fillStyle = D.rgba(C.aux, 0.08);
      g.fillRect(sx, top, W - sx, H);
      D.wall(g, X0, top, W, false);
      D.wall(g, X0, top + H, W);
      const speed = 0.3 * Math.sqrt(p.mach);
      s.list.forEach((q) => {
        const y = top + 8 + q.y * (H - 16),
          pts = [];
        for (let i = 5; i >= 0; i--)
          pts.push([at(Math.max(0, q.m - ((i * 0.022 * speed) / total) * 2.6)), y]);
        D.streak(g, pts, C.flow, 0.6, 1.6);
        D.dot(g, pts[5][0], y, 2.4, C.flow);
      });
      D.line(g, sx, top, sx, top + H, C.high, 5);
      D.text(g, "Shock wave", sx, 20, { align: "center", color: C.high, weight: 600 });
      D.text(g, `Upstream: Mach ${f2(p.mach)}\nsupersonic, fast`, W * 0.25, top + 28, { align: "center" });
      D.text(g, `Downstream: Mach ${f2(k.M2)}\nsubsonic, slower`, W * 0.75, top + 28, { align: "center" });
      const L = W * 0.2;
      D.arrow(g, W * 0.25 - L / 2, top + H - 20, W * 0.25 + L / 2, top + H - 20, C.solid, 3, 11);
      D.arrow(
        g,
        W * 0.75 - L / k.rho / 2,
        top + H - 20,
        W * 0.75 + L / k.rho / 2,
        top + H - 20,
        C.solid,
        3,
        11,
      );
      // bars: value before and after
      const rows = [
          ["Mach number", p.mach, k.M2],
          ["Static pressure", 1, k.p],
          ["Density", 1, k.rho],
          ["Static temperature", 1, k.T],
          ["Total pressure", 1, k.p0],
        ],
        y0 = top + H + 34,
        hh = v.h - y0 - 10,
        cols = v.narrow ? 1 : 5;
      rows.forEach(([label, a, b], i) => {
        if (v.narrow) {
          const rh = hh / 5,
            y = y0 + i * rh,
            m = Math.max(a, b),
            w = v.w * 0.5,
            x = v.w * 0.42;
          D.text(g, label, 12, y + rh * 0.36, { size: 12, plate: false });
          g.fillStyle = C.muted;
          g.fillRect(x, y + 3, (w * a) / m, rh * 0.28);
          g.fillStyle = C.aux;
          g.fillRect(x, y + 3 + rh * 0.34, (w * b) / m, rh * 0.28);
          return;
        }
        const cw = (v.w - 40) / cols,
          x = 20 + i * cw,
          m = Math.max(a, b),
          bh = hh - 40;
        g.fillStyle = C.muted;
        g.fillRect(x + cw * 0.22, y0 + 18 + bh * (1 - a / m), cw * 0.2, (bh * a) / m);
        g.fillStyle = C.aux;
        g.fillRect(x + cw * 0.5, y0 + 18 + bh * (1 - b / m), cw * 0.2, (bh * b) / m);
        D.line(g, x + cw * 0.14, y0 + 18 + bh, x + cw * 0.78, y0 + 18 + bh, C.muted, 1);
        D.text(g, label, x + cw * 0.46, y0 + 2, { align: "center", size: 12, plate: false });
        D.text(g, b > a ? "rises" : "falls", x + cw * 0.46, y0 + 32 + bh, {
          align: "center",
          size: 12,
          color: C.muted,
          plate: false,
        });
      });
    },
  });
})();
