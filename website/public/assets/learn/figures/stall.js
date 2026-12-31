/* Flow over an airfoil as the angle of attack grows: attached, partly separated, stalled. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    shape = D.foil(0.13, 0.03, 0.4, 60),
    swirl = D.swirls(31, 10, 0.1, 0.55, 1.6);
  const DEG = (p) => p.angle * 20,
    words = (a) => (a < 0.25 ? "low" : a < 0.5 ? "moderate" : a < 0.72 ? "high" : "very high");
  // Share of the upper surface that keeps attached flow. Purely illustrative.
  const attached = (p) => {
    const start =
      (p.show === "vg" && p.fins === "on" ? 0.66 : 0.44) - (p.show === "surface" ? 0.16 * p.rough : 0);
    return 1 - 0.93 * D.smooth(start, start + 0.44, p.angle);
  };
  const build = D.remember((p) => {
    const a = (DEG(p) * Math.PI) / 180,
      turn = (q) => {
        const x = q[0] - 0.3;
        return [x * Math.cos(a) + q[1] * Math.sin(a), q[1] * Math.cos(a) - x * Math.sin(a)];
      };
    const byX = (list) => {
      const o = list.map(turn),
        out = [];
      o.forEach((q) => {
        if (!out.length || q[0] > out[out.length - 1][0] + 1e-4) out.push(q);
      });
      return out;
    };
    const up = byX(shape.up),
      low = byX(shape.low),
      nose = Math.min(up[0][0], low[0][0]),
      tail = turn([1, 0]),
      xs = nose + attached(p) * (tail[0] - nose),
      ys = D.heightAt(up, xs),
      part = 1 - attached(p);
    const slope = part > 0.04 ? 0.05 * part - 0.12 * (1 - part) : 0,
      mid = (x) =>
        x < nose
          ? up[0][1] - 0.16 * Math.sin(a) * (1 - Math.exp((x - nose) / 0.5)) - 0
          : x > tail[0]
            ? tail[1] - Math.sin(a) * 0.32 * (1 - 0.75 * part) * (1 - Math.exp(-(x - tail[0]) / 0.75))
            : D.lerp(up[0][1], tail[1], (x - nose) / (tail[0] - nose));
    const free = (x) => ys + slope * (x - xs) - 0.05 * (x - xs) ** 2,
      ahead = (x) => 0.05 * Math.exp(-(((x - nose) / 0.13) ** 2));
    const top = (x) =>
      x < nose
        ? ahead(x)
        : x < xs
          ? Math.max(D.heightAt(up, x) - mid(x), ahead(x))
          : Math.max(0.012, (x < tail[0] ? Math.max(D.heightAt(up, x), free(x)) : free(x)) - mid(x)) *
            (x > tail[0] ? Math.exp(-(x - tail[0]) / 3.5) : 1);
    const bottom = (x) =>
      x < nose ? ahead(x) : x < tail[0] ? Math.max(0, mid(x) - D.heightAt(low, x)) : 0.012;
    return {
      a,
      turn,
      up,
      low,
      nose,
      tail,
      xs,
      part,
      mid,
      top,
      bottom,
      flow: D.around({ middle: mid, top, bottom, reach: 0.42, from: -2, to: 4 }),
    };
  });
  const liftOf = (p, angle = p.angle) => {
      const q = { ...p, angle },
        part = 1 - attached(q);
      return 0.12 + 0.95 * angle * 1.25 * (1 - 0.62 * part);
    },
    dragOf = (p, angle = p.angle) => {
      const q = { ...p, angle },
        part = 1 - attached(q);
      return 0.06 + 0.1 * angle * angle + 0.62 * part * (0.4 + angle * 0.6);
    };
  window.KuttaFigure.define("stall", {
    ratio: 0.52,
    narrow: 1.15,
    model: "concept",
    still: 5,
    warm: 3,
    note: "A conceptual airfoil. The point where flow separates and the shapes of the two curves are illustrative. The real stall angle depends on the section, Reynolds number, surface condition and more.",
    controls: (p) =>
      [
        {
          key: "angle",
          label: "Angle of attack",
          min: 0,
          max: 1,
          step: 0.02,
          value: p.start == null ? 0.3 : p.start,
          format: words,
        },
      ].concat(
        p.show === "vg"
          ? [
              {
                key: "fins",
                label: "Vortex generators",
                value: "off",
                options: [
                  ["off", "Off"],
                  ["on", "On"],
                ],
              },
            ]
          : p.show === "surface"
            ? [
                {
                  key: "rough",
                  label: "Leading-edge surface",
                  min: 0,
                  max: 1,
                  step: 0.1,
                  value: 0,
                  format: (v) => (v < 0.2 ? "clean" : v < 0.6 ? "dirty" : "frosted"),
                },
              ]
            : [],
      ),
    legend: (p) =>
      [
        [C.flow, "Attached flow"],
        [C.aux, "Separated, swirling flow"],
        [C.solid, "Airfoil", "area"],
      ].concat(
        p.show === "gradient"
          ? [
              [C.low, "Pressure falls along the surface", "area"],
              [C.high, "Pressure rises along the surface", "area"],
            ]
          : [[C.force, "Current angle on the curves", "dot"]],
      ),
    init() {
      const r = D.random(14);
      return {
        r,
        t: 0,
        far: D.tracers(300, 15, { x0: -1.1, x1: 2.2, s0: -0.95, s1: 1.1 }),
        wake: Array.from({ length: 230 }, () => ({ age: 9, life: 0, trail: [] })),
      };
    },
    step(s, dt, p) {
      const B = build(p);
      s.t += dt;
      s.far.step(B.flow, dt, 0.62);
      s.wake.forEach((q) => {
        if (q.age > q.life) {
          const f = s.r();
          q.x = B.xs + 0.02 + f * (0.25 + B.part * 1.6);
          q.e = s.r();
          q.age = 0;
          q.life = 0.8 + 2 * s.r();
          q.trail = [];
        }
        const surface =
            q.x < B.tail[0]
              ? D.heightAt(B.up, q.x)
              : B.mid(q.x) - 0.1 * B.part * D.smooth(0, 0.8, q.x - B.tail[0]),
          top = B.mid(q.x) + B.top(q.x),
          h = Math.max(0.004, top - surface),
          k = swirl(q.x, q.e * h, s.t),
          back = D.lerp(-0.12, 0.42, D.smooth(0.0, 1.1, q.x - B.tail[0] + 0.25));
        q.x += dt * (back + (q.e - 0.35) * 0.4 + 0.3 * k[0]);
        q.e = D.clamp(q.e + (dt * 0.34 * k[1]) / Math.max(0.06, h), 0.03, 0.97);
        q.x = Math.max(q.x, B.xs);
        q.age += dt;
        q.trail.push([q.x, surface + q.e * h]);
        if (q.trail.length > 12) q.trail.shift();
        q.h = h;
      });
    },
    draw(g, s, p, v) {
      const B = build(p),
        side = v.narrow ? 0 : v.w * 0.25,
        W = v.w - side,
        H = v.narrow ? v.h * 0.6 : v.h,
        S = Math.min(W / 2.5, H / 1.15),
        cx = W * 0.42,
        cy = H * 0.53,
        X = (x) => cx + x * S,
        Y = (y) => cy - y * S;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      s.far.draw(g, B.flow, X, Y, C.flow, 0.13, 0.9, 2);
      if (B.part > 0.03)
        s.wake.forEach((q) => {
          const f = Math.min(1, q.age * 5, (q.life - q.age) * 4) * D.smooth(0.01, 0.05, q.h || 0);
          if (f > 0 && q.trail.length > 2)
            D.streak(
              g,
              q.trail.map((k) => [X(k[0]), Y(k[1])]),
              C.aux,
              0.9 * f,
              2,
            );
        });
      D.path(
        g,
        shape.outline.map(B.turn).map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      if (p.show === "gradient") {
        const peak = B.nose + 0.16 * (B.tail[0] - B.nose),
          edge = B.up.filter((q) => q[0] <= peak),
          rest = B.up.filter((q) => q[0] >= peak);
        D.path(
          g,
          edge.map((q) => [X(q[0]), Y(q[1] + 0.012)]),
          { color: C.low, width: 5 },
        );
        D.path(
          g,
          rest.map((q) => [X(q[0]), Y(q[1] + 0.012)]),
          { color: C.high, width: 5 },
        );
        D.text(g, "Favorable: pressure\nhelps the air along", X(B.nose - 0.1), Y(0.36), {
          color: C.low,
          align: "center",
          view: v,
        });
        D.text(g, "Adverse: air must push\nagainst rising pressure", X(0.42), Y(0.4), {
          color: C.high,
          align: "center",
          view: v,
        });
      }
      if (p.show === "vg" && p.fins === "on") {
        [0.16, 0.21, 0.26].forEach((c) => {
          const x = B.nose + c * (B.tail[0] - B.nose),
            y = D.heightAt(B.up, x);
          D.path(
            g,
            [
              [X(x), Y(y)],
              [X(x + 0.035), Y(y)],
              [X(x + 0.03), Y(y + 0.045)],
            ],
            { close: true, fill: C.solid },
          );
        });
        D.text(g, "Small fins", X(B.nose + 0.14), Y(0.3), { align: "center", view: v });
      }
      if (p.show === "surface" && p.rough > 0.1) {
        B.up
          .concat(B.low)
          .filter((q) => q[0] < B.nose + 0.12)
          .forEach((q, i) =>
            D.dot(g, X(q[0]) + (i % 3) - 1, Y(q[1]), 1 + 2.4 * p.rough * ((i % 4) / 4 + 0.3), C.solid),
          );
      }
      if (B.part > 0.08 && p.show !== "gradient") {
        D.dot(g, X(B.xs), Y(D.heightAt(B.up, B.xs)), 5, C.high, C.solid, 1.5);
        D.text(g, "Flow separates here", X(B.xs), Y(D.heightAt(B.up, B.xs)) - 28, {
          align: "center",
          color: C.high,
          view: v,
        });
      }
      D.text(
        g,
        B.part < 0.05
          ? "Attached: the air follows the surface"
          : B.part < 0.6
            ? "Partly separated"
            : "Stalled: most of the upper flow has let go",
        W / 2,
        20,
        { align: "center", weight: 600, size: 15 },
      );
      D.arrow(g, 14, H - 26, 74, H - 26, C.flow, 2.5);
      D.text(g, "Air flow", 82, H - 26, { color: C.muted });
      g.restore();
      const curve = (f) => Array.from({ length: 41 }, (_, i) => [i / 40, f(p, i / 40)]),
        boxes = v.narrow
          ? [
              { x: 34, y: H + 34, w: v.w / 2 - 54, h: v.h - H - 66 },
              { x: v.w / 2 + 28, y: H + 34, w: v.w / 2 - 48, h: v.h - H - 66 },
            ]
          : [
              { x: W + 24, y: 42, w: side - 46, h: v.h * 0.34 },
              { x: W + 24, y: v.h * 0.5 + 34, w: side - 46, h: v.h * 0.34 },
            ];
      if (!v.narrow) D.line(g, W, 0, W, v.h, C.line, 1);
      [
        [liftOf, "Lift, no scale"],
        [dragOf, "Drag, no scale"],
      ].forEach(([f, label], i) =>
        D.plot(g, boxes[i], {
          x: [0, 1],
          y: [0, i ? 0.95 : 0.85],
          curves: [{ points: curve(f), color: C.solid }],
          mark: [p.angle, f(p)],
          xLabel: "Angle of attack",
          yLabel: label,
        }),
      );
    },
  });
})();
