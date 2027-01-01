/* The same square of air crossing an oblique shock and an expansion fan of equal turning angle. Corners follow the exact flow. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    rad = (d) => (d * Math.PI) / 180;
  const flowSpeed = (M) => M * Math.sqrt(P.isentropic(M).T);
  const solve = D.remember(({ mach, turn }) => {
    const theta = rad(turn),
      shock = P.obliqueShock(mach, theta),
      fan = P.expansion(mach, theta),
      nu = P.prandtlMeyer(mach),
      rays = Array.from({ length: 41 }, (_, i) => {
        const turned = (theta * i) / 40,
          M = P.machFromPrandtlMeyer(nu + turned);
        return { phi: P.machAngle(M) - turned, V: flowSpeed(M) / flowSpeed(mach), turned };
      });
    return { theta, shock, fan, rays, after: shock && flowSpeed(shock.M2) / flowSpeed(mach) };
  });
  // Velocity at a point above the wall, in units of the speed ahead of the wave.
  function velocity(k, kind, x, y) {
    if (kind === "shock") {
      if (x <= 0 || Math.atan2(y, x) > k.shock.beta) return [1, 0];
      return [k.after * Math.cos(k.theta), k.after * Math.sin(k.theta)];
    }
    const phi = Math.atan2(y, x),
      R = k.rays;
    let q = R[0];
    if (phi < R[40].phi) q = R[40];
    else if (phi < q.phi) {
      let i = 1;
      while (R[i].phi > phi) i++;
      const t = (R[i - 1].phi - phi) / (R[i - 1].phi - R[i].phi || 1);
      q = { V: D.lerp(R[i - 1].V, R[i].V, t), turned: D.lerp(R[i - 1].turned, R[i].turned, t) };
    }
    return [q.V * Math.cos(q.turned), -q.V * Math.sin(q.turned)];
  }
  const advance = (k, kind, [x, y], dt) => {
    const a = velocity(k, kind, x, y),
      b = velocity(k, kind, x + (a[0] * dt) / 2, y + (a[1] * dt) / 2);
    return [x + b[0] * dt, y + b[1] * dt];
  };
  const SIDE = 0.2,
    square = (x, y) => {
      const list = [];
      [
        [0, 0, 1, 0],
        [1, 0, 0, 1],
        [1, 1, -1, 0],
        [0, 1, 0, -1],
      ].forEach(([a, b, c, d]) => {
        for (let i = 0; i < 8; i++) list.push([x + SIDE * (a + (c * i) / 8), y + SIDE * (b + (d * i) / 8)]);
      });
      return list;
    };
  const area = (pts) =>
    Math.abs(
      pts.reduce((sum, p, i) => {
        const q = pts[(i + 1) % pts.length];
        return sum + p[0] * q[1] - q[0] * p[1];
      }, 0) / 2,
    );
  window.KuttaFigure.define("parcel", {
    solve,
    // Used by the tests: follow one square until it is far behind the wave.
    areaRatio(k, kind) {
      let pts = square(-0.6, 0.25);
      for (let i = 0; i < 14000; i++) pts = pts.map((p) => advance(k, kind, p, 0.001));
      return area(pts) / (SIDE * SIDE);
    },
    ratio: 0.56,
    narrow: 1.3,
    model: "analytic",
    still: 4.9,
    note: "Oblique-shock and Prandtl–Meyer relations for a perfect gas with γ = 1.4. Every corner of a square moves with the calculated velocity, so its area shows the density. The Mach numbers and turns offered here all allow an attached shock. Friction is left out.",
    controls: () => [
      {
        key: "mach",
        label: "Mach number ahead",
        min: 1.8,
        max: 3.5,
        step: 0.1,
        value: 2.2,
        format: (x) => x.toFixed(1),
      },
      { key: "turn", label: "Turn", min: 2, max: 18, step: 1, value: 14, format: (x) => x + "°" },
    ],
    legend: () => [
      [C.flow, "Equal parcels of air", "area"],
      [C.high, "Shock wave"],
      [C.low, "Expansion fan"],
    ],
    readouts: (p) => {
      const k = solve(p);
      return [
        ["Shock: density", "× " + k.shock.rho.toFixed(2)],
        ["Shock: total pressure kept", (100 * k.shock.p0).toFixed(1) + "%"],
        ["Fan: density", "× " + k.fan.rho.toFixed(2)],
        ["Fan: total pressure kept", "100%"],
      ];
    },
    init: () => ({ next: 0, shock: [], fan: [] }),
    change(s) {
      Object.assign(s, { next: 0, shock: [], fan: [] });
    },
    step(s, dt, p) {
      const k = solve(p),
        rate = 0.55;
      s.next -= dt;
      if (s.next <= 0) {
        s.next += 0.85;
        ["shock", "fan"].forEach((kind) => s[kind].push(square(-1.35, 0.12), square(-1.35, 0.5)));
      }
      ["shock", "fan"].forEach((kind) => {
        s[kind] = s[kind]
          .map((pts) => pts.map((q) => advance(k, kind, q, dt * rate)))
          .filter((pts) => pts[0][0] < 2.2);
      });
    },
    draw(g, s, p, v) {
      const k = solve(p),
        w = v.narrow ? v.w : v.w / 2,
        h = v.narrow ? v.h / 2 : v.h;
      [
        ["shock", 0, 0, 1, C.high, "Turned into itself: squeezed at once"],
        ["fan", v.narrow ? 0 : w, v.narrow ? h : 0, -1, C.low, "Turned away: stretched gradually"],
      ].forEach(([kind, left, top, side, color, title]) => {
        g.save();
        g.beginPath();
        g.rect(left, top, w, h);
        g.clip();
        const S = Math.min(w / 1.9, h / 1.15),
          X = (x) => left + w * 0.4 + x * S,
          Y = (y) => top + h * (kind === "shock" ? 0.9 : 0.66) - y * S,
          slope = side * Math.tan(k.theta);
        if (kind === "shock") D.line(g, X(0), Y(0), X(3), Y(3 * Math.tan(k.shock.beta)), color, 4.5);
        else
          for (let i = 0; i <= 40; i += 5) {
            const phi = k.rays[i].phi;
            D.line(g, X(0), Y(0), X(3 * Math.cos(phi)), Y(3 * Math.sin(phi)), color, i % 40 ? 1.2 : 2.2);
          }
        s[kind].forEach((pts) =>
          D.path(
            g,
            pts.map((q) => [X(q[0]), Y(q[1])]),
            { close: true, fill: D.rgba(C.flow, 0.28), color: C.flow, width: 1.8 },
          ),
        );
        D.path(
          g,
          [
            [-4, 0],
            [0, 0],
            [4, 4 * slope],
            [4, -6],
            [-4, -6],
          ].map((q) => [X(q[0]), Y(q[1])]),
          { close: true, fill: C.body, color: C.solid, width: 2.2 },
        );
        D.text(g, title, left + 14, top + 22, { weight: 600, size: v.narrow ? 13 : 14, color });
        g.restore();
      });
      if (v.narrow) D.line(g, 0, h, v.w, h, C.line, 1);
      else D.line(g, w, 0, w, v.h, C.line, 1);
    },
  });
})();
