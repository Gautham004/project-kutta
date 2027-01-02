/* Vorticity and circulation: a Rankine vortex with paddles that turn at the local rate. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    W = 2.2,
    rate = (r, a) => (r < a ? W / 2 : (W / 2) * (a / r) ** 2);
  const FLOWS = { vortex: "Vortex", shear: "Shear", plain: "Uniform" };
  window.KuttaFigure.define("spin", {
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 4,
    warm: 2,
    note: "Exact simple flows. The vortex is an ideal Rankine vortex, and real ones have no sharp edge between core and surroundings. Its core turns like a solid disc, and outside it the speed falls as 1/r. Each paddle turns at half the local vorticity.",
    controls: (p) => [
      { key: "flow", label: "Flow", options: Object.entries(FLOWS), value: p.flow0 || "vortex" },
      {
        key: "core",
        label: p.show === "loop" ? "Size of the loop" : "Core size",
        min: 0.3,
        max: 1.3,
        step: 0.05,
        value: p.show === "loop" ? 1 : 0.7,
        format: (v) => (v < 0.6 ? "small" : v < 1 ? "medium" : "large"),
      },
    ],
    legend: (p) => [
      [C.flow, "Flow"],
      [C.high, "Paddle wheels: turning means vorticity"],
      ...(p.flow === "vortex" ? [[C.aux, "Vortex core, where the vorticity is", "area"]] : []),
      ...(p.show === "loop" ? [[C.low, "Loop used to measure circulation", "dash"]] : []),
    ],
    readouts: (p) => {
      const core = p.show === "loop" ? 0.5 : p.core,
        share = p.flow === "vortex" ? Math.min(1, (p.core / core) ** 2) : 0;
      return p.show === "loop"
        ? [
            [
              "Circulation around the loop",
              p.flow === "vortex"
                ? (100 * share).toFixed(0) + "% of the vortex strength"
                : p.flow === "shear"
                  ? "grows with the loop’s area"
                  : "zero",
            ],
            [
              "Vorticity inside it",
              p.flow === "vortex"
                ? p.core < core
                  ? "part of the core"
                  : "the whole core"
                : p.flow === "shear"
                  ? "the same everywhere"
                  : "none",
            ],
          ]
        : [
            ["In the middle", p.flow === "plain" ? "no vorticity" : "vorticity present"],
            ["At the edges", p.flow === "shear" ? "the same vorticity" : "no vorticity"],
          ];
    },
    init() {
      const r = D.random(14);
      return {
        r,
        turn: [0, 0, 0, 0, 0],
        orbit: 0,
        list: Array.from({ length: 240 }, () => ({ x: r() * 5 - 2.5, y: r() * 2.6 - 1.3, trail: [] })),
      };
    },
    speed(p, x, y) {
      if (p.flow === "plain") return [0.8, 0];
      if (p.flow === "shear") return [0.8 + 0.5 * y, 0];
      const r = Math.hypot(x, y),
        k = rate(r, p.show === "loop" ? 0.5 : p.core);
      return [-k * y, k * x];
    },
    step(s, dt, p) {
      const core = p.show === "loop" ? 0.5 : p.core;
      s.list.forEach((q) => {
        const u = this.speed(p, q.x, q.y);
        q.x += u[0] * dt;
        q.y += u[1] * dt;
        if (p.flow === "vortex") {
          const r0 = Math.hypot(q.x, q.y),
            n = Math.hypot(q.x - u[0] * dt, q.y - u[1] * dt);
          q.x *= n / (r0 || 1);
          q.y *= n / (r0 || 1);
        }
        q.trail.push([q.x, q.y]);
        if (q.trail.length > 10) q.trail.shift();
        if (q.x > 2.6) {
          q.x = -2.6;
          q.trail = [];
        }
      });
      s.turn = s.turn.map(
        (t, i) => t + dt * (p.flow === "plain" ? 0 : p.flow === "shear" ? -0.25 : i === 0 ? W / 2 : 0),
      );
      s.orbit += dt * rate(1.2, core) * (p.flow === "vortex" ? 1 : 0);
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w / 4.6, v.h / 2.75),
        X = (x) => v.w / 2 + x * S,
        Y = (y) => v.h / 2 - y * S,
        core = p.show === "loop" ? 0.5 : p.core;
      if (p.flow === "vortex") {
        g.fillStyle = D.rgba(C.aux, 0.24);
        g.beginPath();
        g.arc(X(0), Y(0), core * S, 0, 6.2832);
        g.fill();
      }
      s.list.forEach((q) => {
        if (q.trail.length > 2)
          D.streak(
            g,
            q.trail.map((k) => [X(k[0]), Y(k[1])]),
            C.flow,
            0.85,
            1.9,
          );
      });
      const spots =
        p.flow === "vortex"
          ? [
              [0, 0],
              ...[0, 1.57, 3.14, 4.71].map((a) => [
                1.2 * Math.cos(a + s.orbit),
                1.0 * 1.2 * Math.sin(a + s.orbit),
              ]),
            ]
          : [
              [0, 0],
              [-1.4, 0.7],
              [1.4, 0.7],
              [-1.4, -0.7],
              [1.4, -0.7],
            ];
      spots.forEach((q, i) => {
        const x = X(q[0]),
          y = Y(q[1]),
          a = s.turn[i],
          L = 17;
        g.fillStyle = C.back;
        g.beginPath();
        g.arc(x, y, L + 4, 0, 6.2832);
        g.fill();
        [0, 1.5708].forEach((b, j) =>
          D.line(
            g,
            x - L * Math.cos(a + b),
            y + L * Math.sin(a + b),
            x + L * Math.cos(a + b),
            y - L * Math.sin(a + b),
            j ? D.rgba(C.high, 0.6) : C.high,
            4,
          ),
        );
        D.dot(g, x + L * Math.cos(a), y - L * Math.sin(a), 4.5, C.solid);
      });
      if (p.show === "loop") {
        g.strokeStyle = C.low;
        g.lineWidth = 3;
        g.setLineDash([9, 6]);
        g.beginPath();
        g.arc(X(0), Y(0), p.core * S, 0, 6.2832);
        g.stroke();
        g.setLineDash([]);
      }
      const t =
        p.show === "loop"
          ? p.flow === "vortex"
            ? p.core < core
              ? "A loop inside the core catches part of the spin"
              : "Any loop around the core finds the same circulation"
            : p.flow === "shear"
              ? "Here a bigger loop always finds more"
              : "No spin inside, so no circulation"
          : p.flow === "vortex"
            ? "The middle paddle spins. The outer ones travel in a circle without spinning."
            : p.flow === "shear"
              ? "Straight flow can have vorticity: every paddle turns"
              : "Uniform flow: nothing turns";
      D.text(g, t, v.w / 2, 20, { align: "center", weight: 600, size: v.narrow ? 11.5 : 14, view: v });
    },
  });
})();
