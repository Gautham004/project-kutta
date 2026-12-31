/* Supersonic thin diamond section: shock-expansion theory gives its pressures and wave drag. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    deg = (r) => (r * 180) / Math.PI;
  const solve = D.remember((p) => {
    const h = Math.atan(p.thickness / 100),
      s = P.obliqueShock(p.mach, h);
    if (!s) return { h, attached: false };
    const e = P.expansion(s.M2, 2 * h),
      p3 = s.p * e.p,
      tail = P.obliqueShock(e.M2, h),
      q = 0.7 * p.mach * p.mach,
      cp2 = (s.p - 1) / q,
      cp3 = (p3 - 1) / q;
    return {
      h,
      attached: true,
      s,
      e,
      p3,
      tail,
      cp2,
      cp3,
      cd: (cp2 - cp3) * Math.tan(h),
      ackeret: (4 * Math.tan(h) ** 2) / Math.sqrt(p.mach * p.mach - 1),
    };
  });
  window.KuttaFigure.define("diamond", {
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "Shock-expansion theory for a two-dimensional diamond section at zero lift, γ = 1.4. The result is section wave drag only. It leaves out friction and is not a drag figure for any aircraft.",
    controls: () => [
      {
        key: "thickness",
        label: "Thickness",
        min: 3,
        max: 14,
        step: 1,
        value: 8,
        format: (v) => v + "% of chord",
      },
      {
        key: "mach",
        label: "Mach number",
        min: 1.4,
        max: 3.5,
        step: 0.05,
        value: 2,
        format: (v) => v.toFixed(2),
      },
    ],
    legend: () => [
      [C.flow, "Air"],
      [C.high, "Shock waves, and raised pressure on the front faces"],
      [C.low, "Expansion waves, and lowered pressure on the rear faces"],
    ],
    readouts: (p) => {
      const k = solve(p);
      return k.attached
        ? [
            ["Section wave-drag coefficient", k.cd.toFixed(4)],
            ["Front faces", "pressure × " + k.s.p.toFixed(2)],
            ["Rear faces", "pressure × " + k.p3.toFixed(2)],
            ["Linear theory for comparison", k.ackeret.toFixed(4)],
          ]
        : [["Bow wave", "detached at this Mach number, so this theory does not apply"]];
    },
    init() {
      const r = D.random(27);
      return {
        r,
        list: Array.from({ length: 230 }, () => ({
          x: r() * 3.2 - 1.1,
          y: (r() * 2 - 1) * 0.95,
          h: 0,
          trail: [],
        })),
      };
    },
    // Direction of the flow: zones between the leading shock, the expansion at the shoulder, and the trailing shock.
    zone(k, x, y) {
      const a = Math.abs(y),
        h = k.h,
        xb = 0.5,
        yb = 0.5 * Math.tan(h),
        s1 = a / Math.tan(k.s.beta),
        fan = xb + (a - yb) / Math.tan(P.machAngle(k.s.M2) + h),
        fan2 = xb + (a - yb) / Math.tan(P.machAngle(k.e.M2) - h),
        s2 = k.tail ? 1 + a / Math.tan(k.tail.beta - h) : 9;
      return x < s1
        ? 0
        : x < fan
          ? h
          : x < fan2
            ? D.lerp(h, -h, (x - fan) / (fan2 - fan || 1))
            : x < s2
              ? -h
              : 0;
    },
    step(s, dt, p) {
      const k = solve(p);
      s.list.forEach((q) => {
        if (!k.attached) return;
        const a = this.zone(k, q.x, q.y) * Math.sign(q.y || 1);
        q.x += dt * 0.7 * Math.cos(a);
        q.y += dt * 0.7 * Math.sin(a);
        q.trail.push([q.x, q.y]);
        if (q.trail.length > 8) q.trail.shift();
        if (q.x > 2.1) {
          q.x = -1.1;
          q.y = (s.r() * 2 - 1) * 0.95;
          q.trail = [];
        }
      });
    },
    draw(g, s, p, v) {
      const k = solve(p),
        S = Math.min(v.w / 3, v.h / 1.6),
        X = (x) => v.w * 0.34 + x * S,
        Y = (y) => v.h * 0.53 - y * S,
        t = 0.5 * Math.tan(k.h);
      s.list.forEach((q) => {
        if (q.trail.length > 2)
          D.streak(
            g,
            q.trail.map((z) => [X(z[0]), Y(z[1])]),
            C.flow,
            0.9,
            2,
          );
      });
      if (!k.attached) {
        D.text(
          g,
          "The bow shock has detached. Choose a thinner section or a higher Mach number.",
          v.w / 2,
          24,
          { align: "center", color: C.high, view: v },
        );
      } else {
        const w = (r) => 1.2 + 9 * D.clamp(r - 1, 0, 0.6);
        [1, -1].forEach((m) => {
          const L = 1.4;
          D.line(g, X(0), Y(0), X(L / Math.tan(k.s.beta)), Y(m * L), C.high, w(k.s.p));
          if (k.tail)
            D.line(g, X(1), Y(0), X(1 + L / Math.tan(k.tail.beta - k.h)), Y(m * L), C.high, w(k.tail.p));
          for (let i = 0; i <= 5; i++) {
            const a = D.lerp(P.machAngle(k.s.M2) + k.h, P.machAngle(k.e.M2) - k.h, i / 5);
            D.line(g, X(0.5), Y(m * t), X(0.5 + L / Math.tan(a)), Y(m * (t + L)), C.low, 1.3);
          }
          for (let i = 1; i <= 4; i++) {
            const f = i / 5,
              l1 = (k.s.p - 1) * 0.55 * S * 0.5,
              l2 = (1 - k.p3) * 0.55 * S * 0.5,
              n1 = [-Math.sin(k.h), m * Math.cos(k.h)],
              n2 = [Math.sin(k.h), m * Math.cos(k.h)],
              a = [X(0.5 * f), Y(m * t * f)],
              b = [X(0.5 + 0.5 * f), Y(m * t * (1 - f))];
            D.arrow(g, a[0] + n1[0] * l1, a[1] - n1[1] * l1, a[0], a[1], C.high, 2.4, 8);
            D.arrow(g, b[0], b[1], b[0] + n2[0] * l2, b[1] - n2[1] * l2, C.low, 2.4, 8);
          }
        });
        D.text(g, "Leading shock", X(0.62 / Math.tan(k.s.beta)) - 12, Y(0.62), {
          align: "right",
          color: C.high,
          view: v,
        });
        if (k.tail)
          D.text(g, "Trailing shock", X(1 + 0.55 / Math.tan(k.tail.beta - k.h)) + 12, Y(0.55), {
            color: C.high,
            view: v,
          });
      }
      D.path(
        g,
        [
          [0, 0],
          [0.5, t],
          [1, 0],
          [0.5, -t],
        ].map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.2 },
      );
      if (k.attached) {
        const L = 20 + k.cd * 1300;
        D.arrow(g, X(1) + 8, Y(0), X(1) + 8 + Math.min(L, v.w * 0.24), Y(0), C.force, 5, 14);
        D.text(g, "Wave drag", X(1) + 14, Y(0) + 20, { color: C.force, view: v });
      }
      D.text(g, `Mach ${p.mach.toFixed(2)}`, 14, 22, { weight: 600, size: 15 });
      void deg;
    },
  });
})();
