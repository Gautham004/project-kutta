/* A pair of trailing vortices seen from behind, with an optional ground plane (image vortices). */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    CORE = 0.09,
    G = 1.5;
  const pull = (x, y, q) => {
    const dx = x - q[0],
      dy = y - q[1],
      d = dx * dx + dy * dy,
      k = q[2] / (2 * Math.PI * (d + CORE * CORE));
    return [-k * dy, k * dx];
  };
  const field = (s, x, y) => {
    let u = 0,
      w = 0;
    s.v.forEach((q) => {
      const a = pull(x, y, q),
        b = pull(x, y, [q[0], -q[1], -q[2]]);
      u += a[0] + b[0];
      w += a[1] + b[1];
    });
    return [u, w];
  };
  window.KuttaFigure.define("wake", {
    ratio: 0.54,
    narrow: 0.95,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "Two ideal line vortices and their mirror images below the ground, without decay or wind. Real wakes also fade, drift and break up, so this is not flight guidance and must not be used to judge safe spacing.",
    controls: (p) =>
      p.show === "ground"
        ? [
            {
              key: "height",
              label: "Wing height above the ground",
              min: 0.1,
              max: 1.5,
              step: 0.05,
              value: 0.15,
              format: (v) => v.toFixed(2) + " spans",
            },
          ]
        : [
            {
              key: "height",
              label: "Height above the ground",
              min: 0.4,
              max: 1.8,
              step: 0.1,
              value: 1.2,
              format: (v) => v.toFixed(1) + " spans",
            },
          ],
    legend: (p) => [
      [C.flow, "Air pulled around by the vortices"],
      [C.aux, "Vortex cores", "dot"],
      ...(p.show === "ground"
        ? [
            [C.high, "Downwash felt by the wing"],
            [C.muted, "Downwash far from the ground", "dash"],
          ]
        : []),
    ],
    readouts: (p) => {
      if (p.show !== "ground") return [];
      const r = (16 * p.height) ** 2,
        f = r / (1 + r);
      return [["Induced drag, share of free-air value", "about " + (100 * f).toFixed(0) + "%"]];
    },
    init(p) {
      const r = D.random(10);
      return {
        r,
        t: 0,
        v: [
          [-0.39, p.height, -G],
          [0.39, p.height, G],
        ],
        air: Array.from({ length: 300 }, () => ({
          x: r() * 4.4 - 2.2,
          y: r() * 2.1,
          trail: [],
          age: r() * 4,
        })),
      };
    },
    change(s, p) {
      s.v = [
        [-0.39, p.height, -G],
        [0.39, p.height, G],
      ];
      s.t = 0;
    },
    step(s, dt, p) {
      s.t += dt;
      if (p.show !== "ground") {
        const move = s.v.map((q, i) => {
          let u = 0,
            w = 0;
          s.v.forEach((o, j) => {
            if (i !== j) {
              const a = pull(q[0], q[1], o);
              u += a[0];
              w += a[1];
            }
            const b = pull(q[0], q[1], [o[0], -o[1], -o[2]]);
            u += b[0];
            w += b[1];
          });
          return [u, w];
        });
        s.v.forEach((q, i) => {
          q[0] += move[i][0] * dt * 0.6;
          q[1] += move[i][1] * dt * 0.6;
        });
        if (Math.abs(s.v[0][0]) > 2) {
          s.v = [
            [-0.39, p.height, -G],
            [0.39, p.height, G],
          ];
          s.t = 0;
        }
      }
      s.air.forEach((q) => {
        const u = field(s, q.x, q.y),
          k = Math.min(1, 2.4 / (Math.hypot(u[0], u[1]) + 1e-6)) * dt * 0.6;
        q.x += u[0] * k;
        q.y = Math.max(0.01, q.y + u[1] * k);
        q.age += dt;
        q.trail.push([q.x, q.y]);
        if (q.trail.length > 10) q.trail.shift();
        if (q.age > 5) {
          q.x = s.r() * 4.4 - 2.2;
          q.y = s.r() * 2.1;
          q.trail = [];
          q.age = 0;
        }
      });
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w / 4, (v.h - 56) / 2),
        gy = v.h - 34,
        X = (x) => v.w / 2 + x * S,
        Y = (y) => gy - y * S;
      s.air.forEach((q) => {
        if (q.trail.length > 2)
          D.streak(
            g,
            q.trail.map((k) => [X(k[0]), Y(k[1])]),
            C.flow,
            0.85 * Math.min(1, q.age * 2, (5 - q.age) * 2),
            1.9,
          );
      });
      g.fillStyle = C.body;
      g.fillRect(0, gy, v.w, v.h - gy);
      D.line(g, 0, gy, v.w, gy, C.solid, 2);
      D.text(g, "Ground", 12, gy + 17, { color: C.muted, plate: false });
      const hy = Y(p.height),
        ghost = p.show === "ground" ? 1 : D.clamp(1 - s.t / 2.2, 0.18, 1);
      g.globalAlpha = ghost;
      D.path(
        g,
        [
          [X(-0.5), hy - 5],
          [X(-0.06), hy + 1],
          [X(-0.06), hy + 5],
          [X(-0.5), hy - 2],
        ],
        { close: true, fill: C.solid, color: C.solid, width: 1.5 },
      );
      D.path(
        g,
        [
          [X(0.5), hy - 5],
          [X(0.06), hy + 1],
          [X(0.06), hy + 5],
          [X(0.5), hy - 2],
        ],
        { close: true, fill: C.solid, color: C.solid, width: 1.5 },
      );
      g.fillStyle = C.body;
      g.beginPath();
      g.arc(X(0), hy, S * 0.062, 0, 6.2832);
      g.fill();
      g.strokeStyle = C.solid;
      g.lineWidth = 2;
      g.stroke();
      D.line(g, X(0), hy - S * 0.06, X(0), hy - S * 0.19, C.solid, 3);
      g.globalAlpha = 1;
      s.v.forEach((q) => {
        D.dot(g, X(q[0]), Y(q[1]), 6, C.aux, C.solid, 1.5);
        g.strokeStyle = C.aux;
        g.lineWidth = 2;
        const d = q[2] > 0 ? 1 : -1;
        g.beginPath();
        g.arc(X(q[0]), Y(q[1]), 17, -0.4, 3.7);
        g.stroke();
        const a = d > 0 ? -0.4 : 3.7,
          x = X(q[0]) + 17 * Math.cos(a),
          y = Y(q[1]) + 17 * Math.sin(a);
        D.arrow(g, x - 1, y, x + (d > 0 ? -2 : 2), y - 7, C.aux, 2, 8);
      });
      if (p.show === "ground") {
        const r = (16 * p.height) ** 2,
          f = r / (1 + r),
          L = S * 0.34;
        [-0.25, 0.25].forEach((x) => {
          D.line(
            g,
            X(x) + 9,
            hy + 8,
            X(x) + 9,
            hy + 8 + L * Math.min(1, (gy - hy - 12) / L),
            C.muted,
            1.5,
            [4, 4],
          );
          D.arrow(g, X(x), hy + 8, X(x), hy + 8 + Math.min(L * f, gy - hy - 10), C.high, 3.5, 10);
        });
        D.text(g, "The ground stops air from being pushed down freely", v.w / 2, 20, {
          align: "center",
          weight: 600,
          size: v.narrow ? 12 : 15,
          view: v,
        });
      } else
        D.text(
          g,
          s.v[0][1] < 0.75 && Math.abs(s.v[0][0]) > 0.5
            ? "Near the ground the vortices move apart"
            : "The two vortices push each other down",
          v.w / 2,
          20,
          { align: "center", weight: 600, size: v.narrow ? 12 : 15, view: v },
        );
    },
  });
})();
