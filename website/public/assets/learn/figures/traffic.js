/* Cars meeting a traffic jam, with and without warning. Cars pass every point at the same rate, as gas does in a steady shock. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    PACK = 3.2, // spacing before the jam divided by spacing inside it
    FRONT = 0.66,
    GAP = 0.115;
  // Speed of a car at position x (0 to 1), from 1 on the open road to 1/PACK in the jam.
  const speed = (x, sight) => {
    const reach = 0.012 + 0.5 * sight;
    return 1 - (1 - 1 / PACK) * D.smooth(FRONT - reach, FRONT + 0.012, x);
  };
  const gap = (x, sight) => GAP * speed(x, sight);
  // Cars leave the start at equal times, so their places follow from adding up speed.
  function places(sight, phase) {
    const list = [],
      period = GAP,
      dt = period / 40;
    let x = -0.1,
      t = -phase * period;
    while (x < 1.1 && list.length < 90) {
      if (Math.floor((t + dt) / period) > Math.floor(t / period)) list.push(x);
      x += speed(x, sight) * dt;
      t += dt;
    }
    return list;
  }
  function road(g, v, top, height, sight, phase, title) {
    const X = (x) => x * v.w,
      mid = top + height * 0.5;
    g.fillStyle = C.body;
    g.fillRect(0, top, v.w, height);
    D.line(g, 0, top, v.w, top, C.solid, 1.6);
    D.line(g, 0, top + height, v.w, top + height, C.solid, 1.6);
    const long = Math.min((GAP / PACK) * v.w * 0.74, 34),
      wide = Math.min(height * 0.5, long * 0.55);
    places(sight, phase).forEach((x) => {
      const slow = (1 - speed(x, sight)) / (1 - 1 / PACK);
      g.fillStyle = slow > 0.5 ? C.high : C.flow;
      g.beginPath();
      g.roundRect
        ? g.roundRect(X(x) - long, mid - wide / 2, long, wide, wide * 0.3)
        : g.rect(X(x) - long, mid - wide / 2, long, wide);
      g.fill();
      if (slow > 0.05 && slow < 0.95) {
        g.fillStyle = C.force;
        g.fillRect(X(x) - long - 3, mid - wide / 2, 3, wide);
      }
    });
    D.text(g, title, 14, top - 15, { weight: 600, size: 14 });
  }
  window.KuttaFigure.define("traffic", {
    PACK,
    gap,
    ratio: 0.56,
    narrow: 1.05,
    model: "concept",
    still: 2,
    note: "An analogy with invented numbers. It shares one rule with a real shock: what arrives per second must also leave per second, so slower means closer together. Air molecules do not brake. They collide.",
    controls: () => [
      {
        key: "sight",
        label: "How far ahead drivers see the jam",
        min: 0.1,
        max: 1,
        step: 0.05,
        value: 0.8,
        format: (x) => (x < 0.35 ? "a short way" : x < 0.7 ? "some way" : "a long way"),
      },
    ],
    legend: () => [
      [C.flow, "Fast, widely spaced", "area"],
      [C.high, "Slow, closely packed", "area"],
      [C.force, "Brake lights", "area"],
    ],
    init: () => ({ phase: 0 }),
    step(s, dt) {
      s.phase = (s.phase + dt * 2.1) % 1;
    },
    draw(g, s, p, v) {
      const h = v.h * (v.narrow ? 0.1 : 0.12),
        a = v.h * 0.1,
        b = v.h * (v.narrow ? 0.32 : 0.36);
      road(g, v, a, h, p.sight, s.phase, "Warned: like air ahead of a slow aircraft");
      road(g, v, b, h, 0, s.phase, "No warning: like air meeting a shock");
      const x = FRONT * v.w;
      D.line(g, x, b - 4, x, b + h + 4, C.high, 4);
      const box = { x: 46, y: v.h * (v.narrow ? 0.56 : 0.62), w: v.w - 70, h: v.h * (v.narrow ? 0.28 : 0.24) },
        curve = (sight) =>
          Array.from({ length: 201 }, (_, i) => [i / 200, speed(i / 200, sight)]);
      D.plot(g, box, {
        x: [0, 1],
        y: [0, 1.15],
        curves: [
          { points: curve(p.sight), color: C.flow, dash: [6, 4] },
          { points: curve(0), color: C.high, width: 2.6 },
        ],
        yLabel: "Speed along the road",
        xLabel: "Dashed: warned. Solid: no warning",
      });
    },
  });
})();
