/* Vortices: from a stirred cup of coffee to aircraft and cars. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    CREAM = "#F1DEC2",
    TAU = 2 * Math.PI,
    HOLD = 7;
  const SCENES = ["coffee", "air", "wing", "generator", "car"];
  const spin = (r) => (1 - Math.exp(-((r / 0.24) ** 2) * 1.25)) / Math.max(r, 0.02); // solid-like center, slower outside
  // Each vortex: center x, y and radius in units of the drawing height, and turning direction (+1 is counterclockwise).
  const LAYOUT = {
    coffee: [[0, 0, 0.34, 1]],
    air: [[0, 0, 0.42, 1]],
    wing: [
      [-0.5, -0.02, 0.26, -1],
      [0.5, -0.02, 0.26, 1],
    ],
    generator: [[0.12, 0.08, 0.25, 1]],
    car: [
      [-0.38, 0.02, 0.23, 1],
      [0.38, 0.02, 0.23, -1],
    ],
  };
  const CAPTION = {
    coffee: "A spoon sets the coffee turning",
    air: "Air can turn in the same way",
    wing: "Behind an airplane, one from each wingtip",
    generator: "Behind a small fin on a wing",
    car: "Behind the rear corners of a car",
  };
  const LINKS = {
    coffee: "Looking down into the cup",
    air: "Looking along the axis of the vortex",
    wing: "Seen from behind",
    generator: "Seen from behind, close to the surface",
    car: "Seen from behind",
  };
  const active = (s, p) => (p.scene === "tour" ? SCENES[Math.floor(s.t / HOLD) % SCENES.length] : p.scene);
  window.KuttaFigure.define("vortex", {
    ratio: 0.56,
    narrow: 1.05,
    model: "concept",
    still: 4,
    warm: 2,
    note: "The swirl uses a simple, idealized vortex shape: the center turns like a solid disk and the outer part turns more slowly with distance. The scenes are not to scale.",
    controls: () => [
      {
        key: "scene",
        label: "Scene",
        value: "tour",
        options: [
          ["tour", "Tour"],
          ["coffee", "Coffee"],
          ["air", "Air"],
          ["wing", "Wingtips"],
          ["generator", "Vortex generator"],
          ["car", "Car"],
        ],
      },
    ],
    legend: () => [
      [CREAM, "Milk in the coffee"],
      [C.flow, "Turning air"],
      [C.solid, "Solid object", "area"],
    ],
    init() {
      const r = D.random(4);
      return {
        t: 0,
        list: Array.from({ length: 190 }, () => ({ r: Math.sqrt(r()) * 0.97 + 0.02, a: r() * TAU })),
      };
    },
    step(s, dt) {
      s.t += dt;
      s.list.forEach((q) => {
        q.a += ((dt * 1.15 * spin(q.r)) / Math.max(q.r, 0.05)) * 0.62;
      });
    },
    change(s) {
      s.t = 0;
    },
    draw(g, s, p, v) {
      const name = active(s, p),
        S = Math.min(v.h, v.w * 0.72),
        cx = v.w / 2,
        cy = v.h * 0.545,
        X = (x) => cx + x * S,
        Y = (y) => cy - y * S,
        fade = p.scene === "tour" ? Math.min(1, (s.t % HOLD) * 1.6, (HOLD - (s.t % HOLD)) * 1.6) : 1;
      g.globalAlpha = fade;
      if (name === "coffee") {
        D.dot(g, cx, cy, 0.415 * S, C.body, C.solid, 2.5);
        D.path(
          g,
          Array.from({ length: 20 }, (_, i) => {
            const a = -1.1 + (i / 19) * 2.2;
            return [
              cx + (0.415 + 0.13 * Math.cos((a / 1.1) * Math.PI * 0.5)) * S * Math.cos(a * 0.42),
              cy + (0.415 + 0.1 * Math.cos((a / 1.1) * Math.PI * 0.5)) * S * Math.sin(a * 0.42),
            ];
          }),
          { color: C.solid, width: 9 },
        );
        D.dot(g, cx, cy, 0.362 * S, "#3A2417", "#5C3B26", 2);
      }
      if (name === "wing") {
        D.path(
          g,
          [
            [-0.5, 0.0],
            [-0.06, -0.035],
            [0.06, -0.035],
            [0.5, 0.0],
            [0.5, 0.012],
            [0.05, 0.01],
            [-0.05, 0.01],
            [-0.5, 0.012],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, fill: C.body, color: C.solid, width: 2 },
        );
        D.dot(g, cx, cy, 0.062 * S, C.body, C.solid, 2);
        D.path(
          g,
          [
            [-0.012, 0.06],
            [-0.004, 0.2],
            [0.004, 0.2],
            [0.012, 0.06],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, fill: C.body, color: C.solid, width: 2 },
        );
      }
      if (name === "generator") {
        D.wall(g, X(-0.62), Y(-0.2), X(0.62));
        D.path(
          g,
          [
            [-0.05, -0.2],
            [0.05, -0.2],
            [0.09, 0.02],
            [0.05, 0.02],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, fill: C.body, color: C.solid, width: 2 },
        );
        D.text(g, "Fast air is\nbrought down\nto the surface", X(-0.6), Y(0.12), { color: C.low });
        D.arrow(g, X(-0.2), Y(0.12), X(-0.2), Y(-0.16), C.low, 3, 11);
      }
      if (name === "car") {
        D.path(
          g,
          [
            [-0.36, -0.3],
            [-0.38, -0.06],
            [-0.3, 0.0],
            [-0.22, 0.19],
            [0.22, 0.19],
            [0.3, 0.0],
            [0.38, -0.06],
            [0.36, -0.3],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, fill: C.body, color: C.solid, width: 2.2 },
        );
        D.path(
          g,
          [
            [-0.26, 0.0],
            [-0.19, 0.15],
            [0.19, 0.15],
            [0.26, 0.0],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, color: C.muted, width: 1.5 },
        );
        [-0.29, 0.29].forEach((x) => {
          g.fillStyle = C.solid;
          g.fillRect(X(x) - 0.045 * S, Y(-0.27), 0.09 * S, 0.08 * S);
        });
        D.wall(g, X(-0.62), Y(-0.35), X(0.62));
      }
      const color = name === "coffee" ? CREAM : C.flow,
        places = LAYOUT[name];
      places.forEach(([x, y, R, way], k) =>
        s.list.forEach((q, i) => {
          if (places.length > 1 && i % 2 !== k) return;
          const n = 9,
            w = spin(q.r) / Math.max(q.r, 0.05),
            arc = Math.min(1.5, 0.085 * w + 0.06),
            pts = [];
          for (let j = 0; j < n; j++) {
            const a = way * (q.a - arc * (1 - j / (n - 1))),
              wobble = name === "coffee" ? 1 : 1 + 0.03 * Math.sin(3 * a);
            pts.push([X(x + q.r * R * Math.cos(a) * wobble), Y(y + q.r * R * Math.sin(a) * wobble)]);
          }
          D.streak(g, pts, color, 0.95 * fade * (name === "coffee" ? 0.9 : 1 - 0.55 * q.r), 2.1);
        }),
      );
      if (name === "coffee") {
        const a = s.t * 1.7,
          hx = 0.21 * Math.cos(a),
          hy = 0.21 * Math.sin(a);
        D.path(
          g,
          [
            [X(hx), Y(hy)],
            [X(hx + 0.42), Y(hy + 0.36)],
          ],
          { color: C.solid, width: 6 },
        );
        g.save();
        g.translate(X(hx), Y(hy));
        g.rotate(-0.71);
        g.beginPath();
        g.ellipse(0, 0, 0.055 * S, 0.034 * S, 0, 0, TAU);
        g.fillStyle = C.solid;
        g.fill();
        g.restore();
      }
      if (name === "air") {
        [0.35, 0.65, 0.95].forEach((r) => {
          const R = r * 0.42;
          D.arrow(g, X(0), Y(R), X(0) - spin(r) * 0.055 * S, Y(R), C.solid, 2, 9);
        });
        D.text(g, "Fastest near\nthe core", X(0.03), Y(0.25), {});
        D.text(g, "Slower far out", X(0.03), Y(0.41), { color: C.muted });
      }
      D.text(g, CAPTION[name], v.w / 2, 22, { align: "center", weight: 600, size: 15, view: v });
      D.text(g, LINKS[name], v.w / 2, 43, { align: "center", color: C.muted, view: v });
      g.globalAlpha = 1;
    },
  });
})();
