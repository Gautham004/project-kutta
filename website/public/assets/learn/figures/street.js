/* Vortex shedding behind a circular cylinder. Lengths are in cylinder diameters. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    DIAMETER = 0.02,
    NU = 1.46e-5,
    reynolds = (p) => (Math.pow(10, p.speed) * DIAMETER) / NU,
    eddies = D.swirls(8, 8, 0.3, 1.4, 1.5);
  const PERIOD = 4.8,
    DRIFT = 0.84;
  function velocity(s, x, y, Re) {
    const r2 = Math.max(x * x + y * y, 0.25),
      r4 = r2 * r2;
    let u = 1 - (0.25 * (x * x - y * y)) / r4,
      v = (-0.25 * 2 * x * y) / r4;
    const wide = 0.55 + 0.05 * Math.max(0, x),
      deficit =
        x > 0.2
          ? 0.5 * Math.exp(-((y / wide) ** 2) * 1.6) * Math.min(1, (x - 0.2) * 2) * Math.exp(-x / 14)
          : 0;
    u -= deficit * u;
    s.vortices.forEach((q) => {
      const dx = x - q.x,
        dy = y - q.y,
        d2 = dx * dx + dy * dy + 1e-6,
        k = (q.g / (2 * Math.PI * d2)) * (1 - Math.exp(-d2 / (q.c * q.c)));
      u -= k * dy;
      v += k * dx;
    });
    if (Re < 48 && Re > 6 && x > 0.4) {
      const L = Math.min(2.2, 0.055 * (Re - 5));
      [1, -1].forEach((way) => {
        const dx = x - 0.5 - L * 0.45,
          dy = y - way * 0.27,
          d2 = dx * dx + dy * dy + 1e-6,
          k = ((-way * 0.62) / (2 * Math.PI * d2)) * (1 - Math.exp(-d2 / 0.06)) * Math.exp(-d2 / 0.5);
        u -= k * dy * 2.2;
        v += k * dx * 2.2;
      });
    }
    if (Re > 260 && x > 0.8) {
      const k = eddies(x, y, s.t * 0.6),
        m = 0.24 * D.smooth(260, 1200, Re) * Math.exp(-((y / 1.6) ** 2));
      u += m * k[0];
      v += m * k[1];
    }
    return [u, v];
  }
  const nudge = (q) => {
    const r = Math.hypot(q[0], q[1]);
    if (r < 0.515) {
      q[0] *= 0.515 / r;
      q[1] *= 0.515 / r;
    }
  };
  window.KuttaFigure.define("street", {
    ratio: 0.46,
    narrow: 0.8,
    model: "concept",
    still: 24,
    warm: 16,
    note: "The swirling pattern is illustrative and is not a wake calculation. The Reynolds number is calculated for a 20 mm cylinder in air at 15 °C, and the shedding rate comes from a published fit to wind-tunnel data. The animation runs far slower than the real rate.",
    controls: (p) => [
      {
        key: "speed",
        label: "Wind speed",
        min: -2.3,
        max: 0.7,
        step: 0.05,
        value: p.start ?? -0.6,
        format: (v) => {
          const u = Math.pow(10, v);
          return u < 0.1 ? (u * 100).toFixed(1) + " cm/s" : u.toFixed(2) + " m/s";
        },
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.high, "Vortices turning one way", "dot"],
      [C.aux, "Vortices turning the other way", "dot"],
      [C.solid, "Cylinder, seen end-on", "area"],
    ],
    readouts: (p) => {
      const Re = reynolds(p),
        St = P.strouhal(Re),
        f = St && (St * Math.pow(10, p.speed)) / DIAMETER;
      return [
        ["Reynolds number", Re < 1000 ? Re.toFixed(0) : (Re / 1000).toFixed(1) + " thousand"],
        [
          "Wake",
          Re < 6
            ? "flow closes behind it"
            : Re < 48
              ? "two steady eddies"
              : Re < 260
                ? "regular vortex street"
                : "vortex street with turbulence",
        ],
        ["Vortex pairs per second", f ? "about " + (f < 10 ? f.toFixed(1) : f.toFixed(0)) : "none"],
      ];
    },
    init() {
      const r = D.random(6);
      return {
        r,
        t: 0,
        shed: 0,
        way: 1,
        vortices: [],
        air: Array.from({ length: 330 }, () => ({
          q: [r() * 14 - 3, r() * 6.4 - 3.2],
          trail: [],
          age: r() * 5,
          life: 4 + 6 * r(),
        })),
        dye: [[], []],
      };
    },
    step(s, dt, p) {
      const Re = reynolds(p),
        T = 1.75 * dt;
      s.t += dt;
      s.shed += T;
      if (Re >= 48) {
        if (s.shed > PERIOD / 2) {
          s.shed -= PERIOD / 2;
          s.way = -s.way;
          const jitter = Re > 260 ? 1 + 0.35 * (s.r() - 0.5) : 1;
          s.vortices.push({
            x: 0.75,
            y: 0.36 * s.way,
            way: s.way,
            goal: -s.way * 4.6 * jitter * D.smooth(40, 90, Re),
            g: 0,
            c: 0.3,
            age: 0,
          });
        }
      } else {
        s.shed = 0;
        s.vortices.forEach((q) => {
          q.goal *= 1 - dt;
        });
      }
      s.vortices.forEach((q) => {
        q.age += T;
        q.g = q.goal * D.smooth(0, 2.2, q.age) * Math.exp(-q.age / 26);
        q.x += T * DRIFT * D.smooth(-0.4, 1.8, q.age) * 1;
        q.y = q.way * D.lerp(0.36, 0.6, D.smooth(0, 3, q.age));
        q.c = 0.3 + 0.022 * q.age;
      });
      s.vortices = s.vortices.filter((q) => q.x < 14);
      s.air.forEach((a) => {
        const [u, v] = velocity(s, a.q[0], a.q[1], Re);
        a.q[0] += u * T;
        a.q[1] += v * T;
        nudge(a.q);
        a.age += dt;
        a.trail.push(a.q.slice());
        if (a.trail.length > 9) a.trail.shift();
        if (a.q[0] > 11.5 || a.age > a.life) {
          a.q = a.q[0] > 11.5 ? [-3, s.r() * 6.4 - 3.2] : [s.r() * 14 - 3, s.r() * 6.4 - 3.2];
          a.trail = [];
          a.age = 0;
          nudge(a.q);
        }
      });
      s.dye.forEach((list, i) => {
        const way = i ? -1 : 1;
        for (let k = 0; k < 5; k++) list.push([0.05 + s.r() * 0.1, way * (0.53 + s.r() * 0.09), 0]);
        list.forEach((q) => {
          const [u, v] = velocity(s, q[0], q[1], Re);
          q[0] += u * T;
          q[1] += v * T;
          q[2] += dt;
          nudge(q);
        });
        s.dye[i] = list.filter((q) => q[0] < 11.5 && q[2] < 11).slice(-2400);
      });
    },
    draw(g, s, p, v) {
      const S = v.narrow ? v.w / 8.6 : v.w / 13.4,
        cx = S * 2.4,
        cy = v.h * 0.5,
        X = (x) => cx + x * S,
        Y = (y) => cy - y * S;
      s.air.forEach((a) => {
        const f = Math.min(1, a.age * 3, (a.life - a.age) * 2);
        if (a.trail.length > 2 && f > 0)
          D.streak(
            g,
            a.trail.map((q) => [X(q[0]), Y(q[1])]),
            C.flow,
            0.62 * f,
            1.7,
          );
      });
      s.dye.forEach((list, i) => {
        list.forEach((q) => {
          g.fillStyle = D.rgba(i ? C.aux : C.high, 0.62 * (1 - q[2] / 11));
          g.beginPath();
          g.arc(X(q[0]), Y(q[1]), Math.max(1.1, S * 0.021), 0, 6.283);
          g.fill();
        });
      });
      D.dot(g, X(0), Y(0), S * 0.5, C.body, C.solid, 2.2);
      s.vortices.forEach((q) => {
        if (Math.abs(q.g) < 1.2 || q.x < 1.6 || X(q.x) > v.w - S * 0.6) return;
        const r = S * 0.42,
          a0 = -s.t * 1.6 * Math.sign(q.g),
          way = q.g > 0 ? 1 : -1,
          pts = [];
        for (let i = 0; i <= 14; i++) {
          const a = a0 + way * (i / 14) * 4.4;
          pts.push([X(q.x) + r * Math.cos(a), Y(q.y) - r * Math.sin(a)]);
        }
        const col = q.way > 0 ? C.high : C.aux;
        D.path(g, pts.slice(0, -1), { color: col, width: 2 });
        D.arrow(g, ...pts[12], ...pts[14], col, 2, 8);
      });
      D.arrow(g, 12, 26, 58, 26, C.flow, 2.5);
      D.text(g, "Wind", 64, 26, { color: C.muted });
      if (reynolds(p) >= 48)
        D.text(g, "Vortices leave from each side in turn", X(v.narrow ? 2.2 : 5), v.h - 20, {
          align: "center",
          view: v,
        });
    },
  });
})();
