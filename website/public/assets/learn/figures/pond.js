/* A bug swimming past floating leaves, seen from above. Ripples spread at one fixed speed, like weak sound waves in still air. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    RIPPLE = 0.17, // ripple speed in picture widths per second
    EVERY = 0.34;
  const isSonic = (ratio) => Math.abs(ratio - 1) < 1e-6;
  /* The edge of the rippled water behind the bug: none below ripple speed, a straight line across the path at ripple speed,
   * and a wedge above it. `slope` is the distance to the side for each unit of distance back. */
  function edge(ratio) {
    if (isSonic(ratio)) return { kind: "straight", degrees: 90, slope: null };
    if (ratio < 1) return { kind: "none", degrees: null, slope: null };
    const mu = P.machAngle(ratio);
    return { kind: "wedge", degrees: (mu * 180) / Math.PI, slope: Math.tan(mu) };
  }
  const CAPTION = {
    none: "Ripples run ahead, so the leaves move before the bug arrives",
    straight: "The front of the ripples keeps pace with the bug",
    wedge: "The bug arrives first, and the ripples come later",
  };
  const LEAVES = [-0.17, 0.12, -0.3, 0.24, -0.1, 0.17].map((y, i) => ({ x: 0.2 + i * 0.145, y }));
  window.KuttaFigure.define("pond", {
    edge,
    CAPTION,
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 2.5,
    note: "Every ripple spreads at the same fixed speed, which is how weak sound waves behave in still air. This is an idealized pond. On real water the speed of a ripple depends on its length, so the angle of a real wake does not follow this rule.",
    controls: () => [
      {
        key: "ratio",
        label: "Bug’s speed ÷ ripple speed",
        min: 0.3,
        max: 3,
        step: 0.1,
        value: 1.8,
        format: (x) => x.toFixed(1),
      },
    ],
    legend: (p) => [
      [C.flow, "Ripples"],
      [C.low, "Leaf that has been reached by a ripple", "dot"],
      [C.muted, "Leaf that knows nothing yet", "dot"],
      ...(edge(p.ratio).kind === "none" ? [] : [[C.high, "Edge of the rippled water", "dash"]]),
    ],
    readouts: (p) => {
      const e = edge(p.ratio);
      return [
        [
          "Leaves ahead of the bug",
          { none: "are warned", straight: "get no warning in advance", wedge: "are not warned" }[e.kind],
        ],
        [
          "Angle of the edge",
          { none: "no edge forms", straight: "90°, straight across", wedge: (e.degrees || 0).toFixed(0) + "°" }[e.kind],
        ],
      ];
    },
    init: () => ({ x: -0.06, rings: [], next: 0, seen: LEAVES.map(() => -1), t: 0 }),
    change(s, p, key) {
      if (key === "ratio") Object.assign(s, this.init());
    },
    step(s, dt, p, v) {
      const k = v.narrow ? 1 : 0.8;
      s.t += dt;
      s.x += RIPPLE * p.ratio * dt;
      s.next -= dt;
      if (s.next <= 0 && s.x < 1.1) {
        s.rings.push({ x: s.x, r: -RIPPLE * dt }); // zero once this step has been added
        s.next += EVERY / Math.max(1, p.ratio);
      }
      s.rings.forEach((q) => {
        q.r += RIPPLE * dt;
      });
      LEAVES.forEach((leaf, i) => {
        if (s.seen[i] < 0 && s.rings.some((q) => q.r >= Math.hypot(leaf.x - q.x, leaf.y * k))) s.seen[i] = s.t;
      });
      if (s.x > 1.05 && s.seen.every((t) => t >= 0 && s.t - t > 1.6)) Object.assign(s, this.init());
    },
    draw(g, s, p, v) {
      const X = (x) => x * v.w,
        cy = v.h * 0.5,
        k = v.narrow ? 1 : 0.8,
        Y = (y) => cy + y * v.w * k;
      g.fillStyle = "#0D1A22";
      g.fillRect(0, 0, v.w, v.h);
      D.line(g, 0, cy, v.w, cy, C.line, 1, [4, 8]);
      s.rings.forEach((q) => {
        const fade = D.clamp(1 - q.r / 0.95, 0, 1);
        if (fade) D.dot(g, X(q.x), cy, q.r * v.w, null, D.rgba(C.flow, 0.15 + 0.6 * fade), 1.5);
      });
      const e = edge(p.ratio);
      if (s.rings.length) {
        const L = s.x + 0.06;
        if (e.kind === "straight") D.line(g, X(s.x), 40, X(s.x), v.h, C.high, 2.4, [9, 6]);
        if (e.kind === "wedge")
          [1, -1].forEach((m) =>
            D.line(g, X(s.x), cy, X(s.x - L), cy + m * L * v.w * e.slope, C.high, 2.4, [9, 6]),
          );
      }
      LEAVES.forEach((leaf, i) => {
        const hit = s.seen[i] >= 0,
          bob = hit ? 3.5 * Math.sin(9 * s.t + i) : 0,
          r = v.narrow ? 9 : 12;
        g.save();
        g.translate(X(leaf.x), Y(leaf.y) + bob);
        g.rotate(0.5 + i);
        g.fillStyle = hit ? C.low : "#4A5160";
        g.beginPath();
        g.arc(0, 0, r, 0.35, 2 * Math.PI - 0.1);
        g.lineTo(0, 0);
        g.fill();
        g.restore();
      });
      const bx = X(s.x);
      g.strokeStyle = C.solid;
      g.lineWidth = 1.4;
      g.beginPath();
      for (let i = -1; i <= 1; i++) {
        const w = Math.sin(14 * s.t + i * 2) * 3;
        g.moveTo(bx - 9 + i * 5, cy);
        g.lineTo(bx - 12 + i * 5 + w, cy - 10);
        g.moveTo(bx - 9 + i * 5, cy);
        g.lineTo(bx - 12 + i * 5 - w, cy + 10);
      }
      g.stroke();
      g.fillStyle = C.solid;
      g.beginPath();
      g.ellipse(bx - 9, cy, 10, 5, 0, 0, 2 * Math.PI);
      g.fill();
      D.text(
        g,
        CAPTION[e.kind],
        v.w / 2,
        22,
        { align: "center", weight: 600, view: v },
      );
    },
  });
})();
