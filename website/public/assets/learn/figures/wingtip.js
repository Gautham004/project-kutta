/* Finite wing in a simple 3D view: pressure difference, tip vortices, downwash and the tilted force.
 * x runs downstream toward the viewer, y along the span, z up. Lengths are in half spans. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    CHORD = 0.42,
    END = 3.3,
    foil = D.foil(0.13, 0.03, 0.4, 16);
  const strength = (p) => (p.alpha + 1.5) / 11.5;
  function camera(v) {
    const S = v.narrow ? v.w / 3.5 : Math.min(v.w / 4.7, v.h / 2.15),
      cx = v.w * (v.narrow ? 0.4 : 0.34),
      cy = v.h * (v.narrow ? 0.24 : 0.36);
    return (x, y, z) => {
      const k = 1 + 0.1 * x;
      return [cx + (y * 0.98 * k + x * 0.24) * S, cy + (x * 0.31 - z * 0.95 * k + y * 0.035) * S];
    };
  }
  // Cross-stream motion of a vortex pair, with strength that builds up behind the wing.
  function cross(x, y, z, G) {
    const grow = D.smooth(-0.1, 1.1, x),
      drop = -0.055 * G * Math.max(0, x),
      core = 0.1 + 0.025 * Math.max(0, x);
    let v = 0,
      w = 0;
    [1, -1].forEach((side) => {
      const dy = y - side * 0.93,
        dz = z - drop,
        d2 = dy * dy + dz * dz + 1e-5,
        k = (side * 0.62 * G * grow * (1 - Math.exp(-d2 / (core * core)))) / d2;
      v -= k * dz;
      w += k * dy;
    });
    return [v * 0.42, w * 0.42];
  }
  window.KuttaFigure.define("wingtip", {
    ratio: 0.56,
    narrow: 1.25,
    model: "concept",
    still: 7,
    warm: 5,
    note: "A conceptual view for attached flow. The two trailing vortices follow an idealized vortex pair, and the tilt of the force is enlarged so that it can be seen.",
    controls: () => [
      {
        key: "alpha",
        label: "Angle of attack",
        min: 0,
        max: 10,
        step: 0.5,
        value: 6,
        format: (v) => v.toFixed(1).replace(".0", "") + "°",
      },
    ],
    legend: () => [
      [C.flow, "Air rolling up behind the wing"],
      [C.aux, "Downwash"],
      [C.high, "Higher pressure below", "dot"],
      [C.low, "Lower pressure above", "dot"],
      [C.force, "Force on the wing"],
    ],
    init() {
      const r = D.random(12),
        born = (q) => {
          const tip = r() < 0.72,
            side = r() < 0.5 ? -1 : 1;
          q.y = side * (tip ? 0.72 + 0.36 * Math.sqrt(r()) : 0.9 * r());
          q.z = (r() - 0.5) * (tip ? 0.16 : 0.05);
          q.x = CHORD * 0.5 + r() * 0.1;
          q.trail = [];
          q.bright = tip ? 1 : 0.5;
          return q;
        };
      const s = { t: 0, r, born, list: [] };
      s.list = Array.from({ length: 170 }, () => {
        const q = born({});
        q.wait = r() * 6;
        return q;
      });
      return s;
    },
    step(s, dt, p) {
      const G = strength(p);
      s.t += dt;
      s.list.forEach((q) => {
        if (q.wait > 0) {
          q.wait -= dt;
          return;
        }
        const n = 3;
        for (let i = 0; i < n; i++) {
          const [v, w] = cross(q.x, q.y, q.z, G);
          q.x += (0.55 * dt) / n;
          q.y += (v * dt) / n;
          q.z += (w * dt) / n;
        }
        q.trail.push([q.x, q.y, q.z]);
        if (q.trail.length > 26) q.trail.shift();
        if (q.x > END) s.born(q);
      });
    },
    draw(g, s, p, v) {
      const P = camera(v),
        G = strength(p),
        a = (p.alpha * Math.PI) / 180,
        tilt = (x, z) => [
          CHORD * ((x - 0.4) * Math.cos(a) + z * Math.sin(a)),
          CHORD * (z * Math.cos(a) - (x - 0.4) * Math.sin(a)),
        ],
        at = (x, z, y) => {
          const [X, Z] = tilt(x, z);
          return P(X, y, Z);
        };
      // incoming flow
      [-0.75, -0.25, 0.25, 0.75].forEach((y) => {
        const k = (s.t * 0.5 + y * 0.7 + 3) % 1;
        D.streak(
          g,
          Array.from({ length: 5 }, (_, i) => P(-1.15 + k * 0.7 + i * 0.05, y, 0.02)),
          C.flow,
          0.75,
          2.2,
        );
      });
      // wing: lower surface, upper surface, tips
      const low = foil.low,
        up = foil.up;
      D.path(
        g,
        up
          .map((q) => at(q[0], q[1], -1))
          .concat(
            up
              .slice()
              .reverse()
              .map((q) => at(q[0], q[1], 1)),
          ),
        { close: true, fill: "#2B3040", color: C.solid, width: 1.8 },
      );
      [-0.5, 0, 0.5].forEach((y) =>
        D.path(
          g,
          up.map((q) => at(q[0], q[1], y)),
          { color: C.line, width: 1 },
        ),
      );
      D.path(
        g,
        foil.outline.map((q) => at(q[0], q[1], 1)),
        { close: true, fill: C.body, color: C.solid, width: 2 },
      );
      // pressure markers and the leak around the tips
      const show = D.clamp(G * 1.2, 0.15, 1);
      for (let i = 0; i < 9; i++) {
        const y = -0.9 + (i * 1.8) / 8,
          A = at(0.32, 0.1, y),
          B = at(0.55, -0.075, y);
        D.dot(g, A[0], A[1] - 11, 2.2 + 1.6 * show, D.rgba(C.low, 0.35 + 0.6 * show));
        if (i % 2 === 0) D.dot(g, B[0], B[1] + 26, 2.2 + 1.8 * show, D.rgba(C.high, 0.35 + 0.6 * show));
      }
      s.list.forEach((q) => {
        if (q.trail.length > 2 && !(q.wait > 0))
          D.streak(
            g,
            q.trail.map((k) => P(k[0], k[1], k[2])),
            C.flow,
            0.85 * q.bright * D.smooth(END, END - 0.8, q.x),
            1.9,
          );
      });
      [1, -1].forEach((side) => {
        const c = P(0.26, side * 1.0, 0),
          R = 24,
          pts = [];
        for (let i = 0; i <= 14; i++) {
          const t = -0.75 * Math.PI + (i / 14) * 1.4 * Math.PI;
          pts.push([c[0] + side * R * 0.75 * Math.cos(t), c[1] - R * Math.sin(t)]);
        }
        g.globalAlpha = 0.35 + 0.65 * show;
        D.path(g, pts.slice(0, -1), { color: C.solid, width: 2 });
        D.arrow(g, ...pts[12], ...pts[14], C.solid, 2, 10);
        g.globalAlpha = 1;
      });
      // downwash
      [1.25, 1.95].forEach((x) =>
        [-0.5, -0.17, 0.17, 0.5].forEach((y) => {
          const [ax, ay] = P(x, y, 0),
            L = 8 + 46 * G;
          D.arrow(g, ax, ay - L * 0.4, ax, ay + L * 0.6, C.aux, 2.2, 9);
        }),
      );
      const m = P(2.2, 0, -0.36);
      D.text(g, "Downwash", m[0], m[1], { align: "center", color: C.aux });
      const R1 = at(0.5, 0, -1);
      D.text(g, "Air curls\naround the tip", R1[0] - 40, R1[1] - (v.narrow ? 62 : 8), {
        align: "right",
        view: v,
      });
      const hp = at(0.55, -0.075, 0.05);
      D.text(g, "Higher pressure below", hp[0], hp[1] + 48, { align: "center", color: C.high });
      const tr = P(2.6, 0.95, -0.42);
      D.text(g, "Trailing vortex", tr[0], tr[1], { align: "center", view: v });
      const u = at(0.3, 0.1, -0.3);
      D.text(g, "Lower pressure above", u[0], u[1] - 30, { align: "center", color: C.low });
      // inset: section view with the force tilted back
      const w = v.narrow ? v.w * 0.62 : v.w * 0.27,
        h = w * 0.82,
        ix = v.narrow ? v.w * 0.36 : v.w - w - 14,
        iy = v.narrow ? v.h - h - 12 : 14,
        c = [ix + w * 0.46, iy + h * 0.63],
        K = w * 0.42,
        e = 0.05 + 0.32 * G,
        F = h * 0.5 * (0.25 + 0.75 * G);
      g.fillStyle = "#101116";
      g.strokeStyle = C.line;
      g.lineWidth = 1;
      g.beginPath();
      g.rect(ix, iy, w, h);
      g.fill();
      g.stroke();
      D.path(
        g,
        foil.outline.map((q) => {
          const [X, Z] = [
            (q[0] - 0.3) * Math.cos(a * 1.4) + q[1] * Math.sin(a * 1.4),
            q[1] * Math.cos(a * 1.4) - (q[0] - 0.3) * Math.sin(a * 1.4),
          ];
          return [c[0] + X * K, c[1] - Z * K];
        }),
        { close: true, fill: C.body, color: C.solid, width: 1.8 },
      );
      D.line(g, c[0], c[1], c[0], c[1] - F, C.muted, 1.5, [4, 4]);
      const tx = c[0] + F * Math.sin(e),
        ty = c[1] - F * Math.cos(e);
      D.arrow(g, c[0], c[1], tx, ty, C.force, 3, 11);
      D.arrow(g, c[0], ty, tx, ty, C.high, 2.5, 8);
      D.arrow(g, ix + 8, c[1] - Math.tan(0.0) * 40, c[0] - 0.36 * K, c[1], D.rgba(C.flow, 0.45), 1.6, 7);
      D.arrow(
        g,
        ix + 8,
        c[1] - Math.tan(e) * (c[0] - 0.36 * K - ix - 8),
        c[0] - 0.36 * K,
        c[1],
        C.flow,
        2.2,
        8,
      );
      D.text(g, "Side view", ix + 10, iy + 14, { color: C.muted, plate: false });
      D.text(g, "Induced\ndrag", tx + 8, ty, { color: C.high, plate: false, size: 12 });
      D.text(g, "The local wind slopes down,\nso the force leans back", ix + w / 2, iy + h - 22, {
        align: "center",
        size: 12,
        plate: false,
      });
    },
  });
})();
