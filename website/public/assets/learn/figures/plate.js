/* Boundary layer on a flat plate: no-slip wall, velocity profiles, growth, friction, roughness. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    FLUID = { air: { nu: 1.46e-5, name: "Air at 15 °C" }, water: { nu: 1.14e-6, name: "Water at 15 °C" } };
  const swirl = D.swirls(5, 8, 0.12, 0.5, 2);
  // x runs from 0 to 1 along the plate, y from 0 to 1 over the drawn height.
  function layer(p) {
    if (p.show === "thickness") {
      const nu = FLUID[p.fluid].nu,
        Re = (x) => (p.speed * Math.max(x, 1e-3)) / nu,
        turbulent = (x) => Re(x) > 5e5;
      return {
        delta: (x) => {
          const lam = P.plate.laminar(x, Re(x)),
            xt = (5e5 * nu) / p.speed;
          if (!turbulent(x)) return lam / 0.032;
          const start = P.plate.laminar(xt, 5e5),
            v = P.plate.turbulent(xt, 5e5),
            grow = P.plate.turbulent(x, Re(x));
          return D.lerp(start, grow, D.smooth(xt, xt * 1.4, x)) / 0.032 + 0 * v;
        },
        blend: (x) => (turbulent(x) ? D.smooth(5e5, 7e5, Re(x)) : 0),
      };
    }
    if (p.show === "rough") {
      const xt = D.lerp(0.82, 0.16, p.rough);
      return {
        xt,
        delta: (x) => {
          const lam = 0.27 * Math.sqrt(Math.max(x, 0));
          return x < xt ? lam : 0.27 * Math.sqrt(xt) + 0.42 * (Math.pow(x, 0.8) - Math.pow(xt, 0.8));
        },
        blend: (x) => D.smooth(xt - 0.03, xt + 0.09, x),
      };
    }
    const turbulent = p.type === "turbulent";
    return {
      delta: (x) => (turbulent ? 0.44 * Math.pow(Math.max(x, 0), 0.8) : 0.3 * Math.sqrt(Math.max(x, 0))),
      blend: () => (turbulent ? 1 : 0),
    };
  }
  function speed(L, x, y) {
    if (x <= 0) return [1, 0];
    const d = Math.max(1e-3, L.delta(x)),
      e = y / d,
      b = L.blend(x),
      u = D.lerp(P.LAMINAR.u(e), P.TURBULENT.u(e), b),
      f = D.lerp(P.LAMINAR.f(e), P.TURBULENT.f(e), b),
      slope = (L.delta(x + 0.01) - L.delta(Math.max(0, x - 0.01))) / 0.02;
    return [u, slope * (e * u - f) * -1 * -1, e, b];
  }
  window.KuttaFigure.define("plate", {
    ratio: 0.5,
    narrow: 0.95,
    model: "concept",
    still: 5,
    warm: 3,
    note: (p) =>
      p.show === "thickness"
        ? "Thickness from the standard flat-plate formulas: Blasius below Re 500,000 and the one-seventh power law above. The height is stretched, and real transition varies."
        : "Idealized average profiles next to a fixed wall: a smooth laminar curve and a one-seventh power law. The height is stretched many times. Real turbulent flow also fluctuates.",
    controls: (p) =>
      p.show === "rough"
        ? [
            {
              key: "rough",
              label: "Surface roughness",
              min: 0,
              max: 1,
              step: 0.05,
              value: 0.35,
              format: (v) =>
                v < 0.2 ? "polished" : v < 0.5 ? "painted" : v < 0.8 ? "insects and dust" : "sandpaper",
            },
          ]
        : p.show === "thickness"
          ? [
              {
                key: "speed",
                label: "Air or water speed",
                min: 1,
                max: 30,
                step: 1,
                value: 6,
                format: (v) => v + " m/s",
              },
              {
                key: "fluid",
                label: "Fluid",
                value: "air",
                options: [
                  ["air", "Air"],
                  ["water", "Water"],
                ],
              },
            ]
          : [
              {
                key: "type",
                label: "Boundary layer",
                value: "laminar",
                options: [
                  ["laminar", "Laminar"],
                  ["turbulent", "Turbulent"],
                ],
              },
            ],
    legend: () => [
      [C.flow, "Moving air"],
      [C.aux, "Speed at each height"],
      [C.muted, "Edge of the boundary layer", "dash"],
      [C.high, "Air touching the wall, not moving", "dot"],
    ],
    readouts: (p) => {
      if (p.show !== "thickness") return null;
      const Re = p.speed / FLUID[p.fluid].nu,
        turbulent = Re > 5e5;
      return [
        [
          "Reynolds number after 1 m",
          Re.toExponential(1)
            .replace("e+", " × 10^")
            .replace("^6", "⁶")
            .replace("^5", "⁵")
            .replace("^4", "⁴")
            .replace("^7", "⁷"),
        ],
        [
          "Layer thickness after 1 m",
          ((turbulent ? P.plate.turbulent(1, Re) : P.plate.laminar(1, Re)) * 1000).toFixed(0) + " mm",
        ],
        ["Type at 1 m", turbulent ? "turbulent" : "laminar"],
      ];
    },
    init() {
      const r = D.random(3);
      return {
        r,
        t: 0,
        list: Array.from({ length: 300 }, () => ({
          x: r() * 1.12 - 0.12,
          y: Math.pow(r(), 1.5),
          age: r() * 5,
          life: 3 + r() * 6,
        })),
      };
    },
    step(s, dt, p) {
      const L = layer(p);
      s.t += dt;
      s.list.forEach((q) => {
        const [u, v, e, b] = speed(L, q.x, q.y);
        let du = 0,
          dv = 0;
        if (b > 0.05 && e < 1.05) {
          const k = swirl(q.x * 2.2, q.y * 2.2, s.t);
          const m = b * 0.1 * Math.min(1, e * 5) * (1.1 - Math.min(1, e));
          du = k[0] * m;
          dv = k[1] * m * 0.8;
        }
        q.x += dt * 0.2 * (u + du);
        q.y = Math.max(0.004, q.y + dt * 0.2 * (v + dv));
        q.age += dt;
        if (q.x > 1.02 || q.age > q.life || q.y > 1.05) {
          q.x = q.x > 1.02 ? -0.12 : s.r() * 1.1 - 0.12;
          q.y = Math.pow(s.r(), 1.5);
          q.age = 0;
          q.life = 3 + s.r() * 6;
        }
      });
    },
    draw(g, s, p, v) {
      const L = layer(p),
        x0 = v.w * 0.13,
        x1 = v.w - 14,
        floor = v.h * 0.84,
        H = floor - 34,
        X = (x) => x0 + x * (x1 - x0),
        Y = (y) => floor - y * H,
        W = x1 - x0;
      s.list.forEach((q) => {
        const [u, w] = speed(L, q.x, q.y),
          fade = Math.min(1, q.age * 3, (q.life - q.age) * 2),
          len = 0.065;
        if (fade > 0)
          D.streak(
            g,
            [
              [X(q.x - u * len), Y(q.y - w * len)],
              [X(q.x - (u * len) / 2), Y(q.y - (w * len) / 2)],
              [X(q.x), Y(q.y)],
            ],
            C.flow,
            0.85 * fade,
            2,
          );
      });
      const edge = [];
      for (let x = 0; x <= 1.0001; x += 0.02) edge.push([X(x), Y(L.delta(x))]);
      D.path(g, edge, { color: C.muted, width: 1.8, dash: [6, 5] });
      D.wall(g, X(0), floor, x1);
      if (p.show === "rough") {
        g.fillStyle = C.solid;
        for (let i = 0; i < 70; i++) {
          const h = 1 + (7 * p.rough * ((i * 7919) % 13)) / 13;
          g.fillRect(X(i / 70), floor - h, 3, h);
        }
        D.line(g, X(L.xt), floor, X(L.xt), Y(0.62), C.high, 1.5, [4, 4]);
        D.text(g, "Transition", X(L.xt), Y(0.66), { align: "center", color: C.high, view: v });
      }
      for (let i = 0; i < 26; i++) D.dot(g, X(i / 26 + 0.02), floor - 3, 2.2, C.high);
      const stations = v.narrow ? [0.28, 0.72] : [0.2, 0.5, 0.82];
      stations.forEach((x) => {
        const d = L.delta(x),
          reach = Math.min(0.13, 0.5 / stations.length) * W,
          top = Math.min(1, d * 1.18),
          pts = [];
        for (let i = 0; i <= 24; i++) {
          const y = (top * i) / 24;
          pts.push([X(x) + speed(L, x, y)[0] * reach, Y(y)]);
        }
        D.line(g, X(x), floor, X(x), Y(top), C.muted, 1);
        D.path(g, pts, { color: C.aux, width: 2.4 });
        for (let i = 1; i <= 6; i++) {
          const y = (top * i) / 6 - top * 0.05;
          D.arrow(g, X(x), Y(y), X(x) + speed(L, x, y)[0] * reach, Y(y), C.aux, 1.4, 7);
        }
      });
      if (p.show === "friction") {
        const F = (p.type === "turbulent" ? 0.24 : 0.09) * W;
        D.arrow(g, X(0.36), floor + 26, X(0.36) + F, floor + 26, C.force, 4, 13);
        D.text(g, "Friction pulls\nthe plate along", X(0.36) - 12, floor + 26, {
          align: "right",
          color: C.force,
        });
      }
      D.arrow(g, 14, Y(0.93), x0 - 16, Y(0.93), C.flow, 2.5);
      D.text(g, "Incoming\nair", 12, Y(0.93) + 26, { color: C.muted });
      D.text(g, "Outside the layer: full speed", X(0.5), Y(0.95), {
        align: "center",
        color: C.muted,
        view: v,
      });
      D.text(g, "Boundary layer", X(v.narrow ? 0.5 : 0.35), Y(L.delta(0.35) + 0.09), {
        align: "center",
        view: v,
      });
      if (p.show !== "friction")
        D.text(
          g,
          p.show === "rough" ? "Rough spots disturb the layer" : "At the wall the air does not move",
          X(0.5),
          floor + 27,
          { align: "center", color: C.high, view: v },
        );
    },
  });
})();
