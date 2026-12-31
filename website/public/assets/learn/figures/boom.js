/* Sonic boom: the shock carpet trails the aircraft and passes an observer on the ground. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    SOUND = 300;
  // Horizontal distances are in altitudes. The aircraft starts to the left of the picture.
  const setup = (p, v) => {
    const alt = v.h * 0.56,
      view = v.w / alt,
      observer = view * (v.narrow ? 0.34 : 0.3),
      lag = 1 / Math.tan(P.machAngle(p.mach));
    return { alt, view, observer, lag, start: -0.25, end: view + lag + 0.5 };
  };
  window.KuttaFigure.define("boom", {
    ratio: 0.54,
    narrow: 1.05,
    model: "analytic",
    still: 0,
    warm: 1,
    note: "The cone angle is the ideal Mach angle. The distance and delay assume level flight through uniform air with a speed of sound of 300 m/s, so they are estimates. Wind, temperature layers and aircraft shape change real booms.",
    controls: () => [
      {
        key: "mach",
        label: "Mach number",
        min: 1.2,
        max: 3,
        step: 0.05,
        value: 1.6,
        format: (v) => v.toFixed(2),
      },
      { key: "altitude", label: "Altitude", min: 5, max: 20, step: 0.5, value: 15, format: (v) => v + " km" },
    ],
    legend: () => [
      [C.high, "Shock system trailing the aircraft"],
      [C.force, "Pressure at the observer"],
      [C.muted, "Ground already crossed by the boom", "area"],
    ],
    readouts: (p) => {
      const d = p.altitude / Math.tan(P.machAngle(p.mach));
      return [
        ["Boom reaches the ground", d.toFixed(0) + " km behind the aircraft"],
        ["Delay after it passes overhead", "about " + ((d * 1000) / (p.mach * SOUND)).toFixed(0) + " s"],
      ];
    },
    init: () => ({ x: null, seen: 99 }),
    step(s, dt, p, v) {
      const k = setup(p, v);
      if (s.x == null) s.x = k.observer + k.lag - 0.55;
      s.x += dt * 0.42;
      if (s.x > k.end) {
        s.x = k.start;
        s.seen = 99;
      }
      s.gap = s.x - k.lag - k.observer;
    },
    draw(g, s, p, v) {
      const k = setup(p, v),
        G = v.h * 0.72,
        X = (x) => x * k.alt,
        ay = G - k.alt,
        ax = X(s.x),
        mu = P.machAngle(p.mach),
        hit = X(s.x - k.lag),
        ox = X(k.observer);
      for (let i = 0; i < 9; i++) {
        const back = (Math.floor(s.x / 0.42) - i) * 0.42,
          age = s.x - back;
        if (age < 0) continue;
        g.strokeStyle = D.rgba(C.flow, 0.22 * Math.max(0, 1 - age / 4));
        g.lineWidth = 1.4;
        g.save();
        g.beginPath();
        g.rect(0, 0, v.w, G);
        g.clip();
        g.beginPath();
        g.arc(X(back), ay, (age / p.mach) * k.alt, 0, 6.2832);
        g.stroke();
        g.restore();
      }
      g.fillStyle = C.body;
      g.fillRect(0, G, v.w, v.h - G);
      if (hit > 0) {
        g.fillStyle = "#3E4250";
        g.fillRect(0, G, Math.min(v.w, hit), 7);
      }
      D.line(g, 0, G, v.w, G, C.solid, 2);
      D.line(g, ax, ay, hit, G, C.high, 3.4);
      D.line(g, ax - 16, ay + 2, hit - 16, G, D.rgba(C.high, 0.65), 2);
      const up = ay / Math.tan(mu);
      D.line(g, ax, ay, ax - up, 0, D.rgba(C.high, 0.55), 2);
      const S = Math.max(30, v.h * 0.09);
      D.path(
        g,
        [
          [1, 0],
          [0.55, 0.07],
          [-0.5, 0.07],
          [-0.85, 0.32],
          [-1, 0.32],
          [-0.9, 0.0],
          [-0.95, -0.05],
          [0.4, -0.08],
        ].map((q) => [ax + (q[0] - 0.6) * S, ay - q[1] * S]),
        { close: true, fill: C.body, color: C.solid, width: 1.8 },
      );
      D.path(
        g,
        [
          [0.2, 0],
          [-0.65, -0.12],
          [-0.8, -0.1],
          [-0.5, 0.02],
        ].map((q) => [ax + (q[0] - 0.6) * S, ay - q[1] * S]),
        { close: true, fill: C.body, color: C.solid, width: 1.4 },
      );
      // observer
      const now = Math.abs(s.gap) < 0.17 || (s.gap > 0 && s.gap < 0.3);
      if (now) {
        const t = D.clamp((s.gap + 0.17) / 0.47, 0, 1);
        [0, 0.3].forEach((d) => {
          const u = t - d;
          if (u > 0) {
            g.strokeStyle = D.rgba(C.force, 1 - u);
            g.lineWidth = 3;
            g.beginPath();
            g.arc(ox, G - 16, 12 + u * 52, 0, 6.2832);
            g.stroke();
          }
        });
      }
      D.dot(g, ox, G - 27, 6, now ? C.force : C.solid);
      D.path(
        g,
        [
          [ox - 7, G],
          [ox, G - 12],
          [ox + 7, G],
        ],
        { color: now ? C.force : C.solid, width: 3 },
      );
      D.line(g, ox, G - 21, ox, G - 11, now ? C.force : C.solid, 3);
      D.line(g, ox - 8, G - 17, ox + 8, G - 17, now ? C.force : C.solid, 3);
      const text =
        s.gap < -k.lag - 0.12
          ? "The aircraft approaches. The observer hears nothing."
          : s.gap < -k.lag + 0.12
            ? "Directly overhead, and still silent"
            : s.gap < -0.14
              ? "The aircraft has passed. The shock is on its way."
              : s.gap < 0.22
                ? "Boom: the shock passes the observer"
                : "The boom keeps following the aircraft along the ground";
      D.text(g, text, v.w / 2, 22, {
        align: "center",
        weight: 600,
        size: v.narrow ? 13 : 15,
        color: now ? C.force : C.text,
        view: v,
      });
      if (ax > v.w + S * 2)
        D.text(g, "Aircraft is off to the right →", v.w - 10, ay, { align: "right", color: C.muted });
      if (hit > 30 && hit < v.w)
        D.text(g, "Boom front", hit, G + 20, { align: "center", color: C.high, view: v });
      // pressure history at the observer, idealized N shape
      const box = {
          x: v.narrow ? 90 : v.w * 0.5,
          y: G + 34,
          w: v.narrow ? v.w - 104 : v.w * 0.47,
          h: v.h - G - 48,
        },
        span = 1.6,
        shape = (u) => (u < 0 || u > 0.34 ? 0 : 1 - (2 * u) / 0.34),
        pts = [];
      for (let i = 0; i <= 160; i++) {
        const u = s.gap - span * (1 - i / 160);
        pts.push([i / 160, shape(u)]);
      }
      const X1 = (f) => box.x + f * box.w,
        Y1 = (q) => box.y + box.h / 2 - q * box.h * 0.46;
      D.line(g, X1(0), Y1(0), X1(1), Y1(0), C.muted, 1, [4, 4]);
      D.path(
        g,
        pts.map((q) => [X1(q[0]), Y1(q[1])]),
        { color: C.force, width: 2.4 },
      );
      D.text(g, "Pressure at\nthe observer", box.x - 12, box.y + box.h / 2, {
        align: "right",
        size: 12,
        color: C.muted,
        plate: false,
      });
    },
  });
})();
