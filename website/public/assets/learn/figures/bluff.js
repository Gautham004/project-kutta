/* Pressure drag: a blunt body beside one with a tapered tail, same frontal height and same air speed. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    swirl = D.swirls(21, 10, 0.25, 1.2, 1.6);
  // Half height of a rounded body with a tail of length a. Where the tail falls away too steeply, the flow lets go.
  const bodies = new Map(),
    body = (tail) => {
      const key = tail.toFixed(3);
      if (!bodies.has(key)) bodies.set(key, make(tail));
      return bodies.get(key);
    };
  function make(tail) {
    const a = D.lerp(0.5, 2.9, tail),
      power = D.lerp(0.5, 1.1, tail),
      half = (x) =>
        x < -0.5 || x > a ? 0 : x < 0 ? Math.sqrt(0.25 - x * x) : 0.5 * Math.pow(1 - (x / a) ** 2, power);
    let separation = a;
    for (let x = 0; x < a; x += 0.01)
      if ((half(x + 0.01) - half(x)) / 0.01 < -0.4) {
        separation = x;
        break;
      }
    const width = half(separation),
      wake = (x) =>
        width * (1 + 0.16 * D.smooth(0, 1.2, x - separation)) * (1 - 0.45 * D.smooth(1, 6, x - separation)) +
        0.02;
    const envelope = (x) =>
      x < -0.5
        ? 0.17 * Math.exp(-(((x + 0.5) / 0.35) ** 2))
        : x < separation
          ? Math.max(half(x), 0.17 * Math.exp(-(((x + 0.5) / 0.35) ** 2)))
          : wake(x);
    const flow = D.around({ top: envelope, bottom: envelope, reach: 0.95, from: -3.5, to: 7 }),
      base = flow.advance;
    flow.advance = (x, s, d) =>
      base(x, s, d * (1 - 0.8 * Math.exp(-(((x + 0.62) / 0.28) ** 2)) * Math.exp(-((s / 0.3) ** 2)))); // slows where the air meets the nose
    return { a, half, separation, width, wake, flow };
  }
  const panels = (p) => [
    [0, "Blunt"],
    [p.tail, p.tail > 0.75 ? "Streamlined" : p.tail > 0.3 ? "Partly streamlined" : "Blunt"],
  ];
  function spawn(q, B, r) {
    const far = r() ** 1.5;
    q.x = B.separation + 0.05 + far * 4.4;
    q.y = (r() * 2 - 1) * 0.9;
    q.age = 0;
    q.life = 1.2 + 2.5 * r();
    q.trail = [];
  }
  window.KuttaFigure.define("bluff", {
    ratio: 0.5,
    narrow: 1.3,
    model: "concept",
    still: 6,
    warm: 3,
    note: "Both bodies face the same air speed and have the same height. The flow pattern and arrow lengths are illustrative, so no drag numbers are given.",
    controls: () => [
      {
        key: "tail",
        label: "Tail of the second body",
        min: 0,
        max: 1,
        step: 0.05,
        value: 1,
        format: (v) => (v < 0.1 ? "none" : v < 0.5 ? "short" : v < 0.85 ? "medium" : "long and tapered"),
      },
    ],
    legend: () => [
      [C.flow, "Air following the shape"],
      [C.aux, "Slow, swirling wake"],
      [C.high, "High pressure", "area"],
      [C.force, "Pressure force"],
    ],
    init() {
      const r = D.random(9),
        make = (seed) => ({
          far: D.tracers(250, seed, { x0: -2.2, x1: 4.8, s0: -3, s1: 3 }),
          wake: Array.from({ length: 150 }, () => ({ age: 9, life: 0, x: 0, y: 0, trail: [] })),
        });
      return { r, t: 0, side: [make(1), make(2)] };
    },
    step(s, dt, p) {
      s.t += dt;
      panels(p).forEach(([tail], i) => {
        const B = body(tail),
          side = s.side[i];
        side.far.step(B.flow, dt, 1.25);
        side.wake.forEach((q) => {
          if (q.age > q.life) spawn(q, B, s.r);
          const d = q.x - B.separation,
            h = B.wake(q.x),
            k = swirl(q.x, q.y * h, s.t + i * 9),
            back = D.lerp(-0.45, 0.75, D.smooth(0.3, 2.6, d));
          q.x += dt * (back + 0.85 * k[0] * Math.min(1, B.width * 2.4));
          q.y += (dt * 0.95 * k[1]) / Math.max(0.12, h);
          q.y = D.clamp(q.y, -0.95, 0.95);
          if (q.x < B.a && q.x > -0.5 && Math.abs(q.y * h) < B.half(q.x)) q.x = Math.max(q.x, B.separation);
          q.age += dt;
          q.trail.push([q.x, q.y * h]);
          if (q.trail.length > 13) q.trail.shift();
        });
      });
    },
    draw(g, s, p, v) {
      const list = panels(p),
        w = v.narrow ? v.w : v.w / 2,
        h = v.narrow ? v.h / 2 : v.h;
      list.forEach(([tail, title], i) => {
        const B = body(tail),
          ox = v.narrow ? 0 : i * w,
          oy = v.narrow ? i * h : 0,
          S = Math.min(w / 5.7, h / 3.9),
          cx = ox + w * 0.3,
          cy = oy + h * 0.47,
          X = (x) => cx + x * S,
          Y = (y) => cy - y * S,
          side = s.side[i];
        g.save();
        g.beginPath();
        g.rect(ox, oy, w, h);
        g.clip();
        side.far.draw(g, B.flow, X, Y, C.flow, 0.34, 0.9, 2);
        side.wake.forEach((q) => {
          const a = Math.min(1, q.age * 4, (q.life - q.age) * 3);
          if (a > 0 && q.trail.length > 2)
            D.streak(
              g,
              q.trail.map((k) => [X(k[0]), Y(k[1])]),
              C.aux,
              0.85 * a,
              2,
            );
        });
        D.path(
          g,
          Array.from({ length: 13 }, (_, k) => {
            const t = ((k - 6) / 6) * 0.85;
            return [X(-0.5 * Math.cos(t) - 0.09), Y(0.5 * Math.sin(t))];
          }),
          { color: D.rgba(C.high, 0.9), width: 7 },
        );
        const top = [];
        for (let x = -0.5; x <= B.a + 1e-6; x += 0.02) top.push([x, B.half(x)]);
        D.path(g, top.map((q) => [X(q[0]), Y(q[1])]).concat(top.reverse().map((q) => [X(q[0]), Y(-q[1])])), {
          close: true,
          fill: C.body,
          color: C.solid,
          width: 2.2,
        });
        const push = 0.95 * S,
          back = push * D.lerp(0.32, 0.86, D.smooth(0.05, 0.9, tail)),
          ay = oy + h * 0.87,
          ax = X(0.3),
          net = push - back;
        D.arrow(g, X(-1.62), cy, X(-1.62) + push, cy, C.force, 3.5, 12);
        D.arrow(g, X(B.a) + 0.18 * S + back, cy, X(B.a) + 0.18 * S, cy, C.force, 3.5, 12);
        D.arrow(g, ax, ay, ax + net * 1.5, ay, C.force, 5, 13);
        D.text(g, "Net pressure drag", ax - 10, ay, { align: "right", color: C.force });
        D.text(g, title, ox + w / 2, oy + 20, { align: "center", weight: 600, size: 15 });
        if (!v.narrow) {
          D.text(g, "Air stops here,\npressure rises", ox + 12, Y(-1.05), { color: C.high });
          D.text(
            g,
            B.width > 0.2 ? "Wide wake, lower pressure" : "Thin wake, pressure recovers",
            Math.max(ox + 8, X(B.width > 0.2 ? 1.2 : 1.1)),
            Y(1.12),
            { color: C.aux, view: { w: ox + w } },
          );
        }
        g.restore();
      });
      if (v.narrow) D.line(g, 0, h, v.w, h, C.line, 1);
      else D.line(g, w, 0, w, v.h, C.line, 1);
    },
  });
})();
