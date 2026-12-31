/* Streamline, pathline and streakline in an unsteady stream. All three are exact for this flow. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    W0 = 1.1,
    slope = (p, t) => p.unsteady * 0.95 * Math.sin(W0 * t),
    shift = (p, t) => (-p.unsteady * 0.95 * Math.cos(W0 * t)) / W0;
  window.KuttaFigure.define("lines", {
    ratio: 0.5,
    narrow: 0.95,
    model: "analytic",
    still: 7.4,
    warm: 7,
    note: "The whole stream moves right at constant speed while its up-and-down speed swings with time. For this simple flow all three lines have exact formulas.",
    controls: () => [
      {
        key: "unsteady",
        label: "How much the wind swings",
        min: 0,
        max: 1,
        step: 0.05,
        value: 0.8,
        format: (v) => (v === 0 ? "steady" : v < 0.4 ? "a little" : v < 0.8 ? "clearly" : "strongly"),
      },
    ],
    legend: () => [
      [C.flow, "Streamline: direction everywhere right now"],
      [C.high, "Pathline: the track of one marked particle"],
      [C.aux, "Streakline: all smoke released from the nozzle"],
    ],
    init: () => ({ t: 0 }),
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      const span = 7.5,
        U = 1,
        S = v.w / (span + 0.6),
        ox = S * 0.55,
        oy = v.h * 0.5,
        t = s.t,
        X = (x) => ox + x * S,
        Y = (y) => oy - y * S,
        k = slope(p, t);
      for (let i = -9; i <= 9; i++)
        D.path(
          g,
          [
            [X(-1), Y(i * 0.55 - k)],
            [X(span + 1), Y(i * 0.55 + k * (span + 1))],
          ],
          { color: D.rgba(C.flow, i === 0 ? 0 : 0.16), width: 1.4 },
        );
      for (let x = 0.8; x < span; x += 1.5)
        for (let y = -1.6; y <= 1.7; y += 0.8) {
          const a = Math.atan(k),
            l = 15;
          D.arrow(
            g,
            X(x) - l * Math.cos(a),
            Y(y) + l * Math.sin(a),
            X(x) + l * Math.cos(a),
            Y(y) - l * Math.sin(a),
            D.rgba(C.flow, 0.5),
            1.5,
            6,
          );
        }
      D.path(
        g,
        [
          [X(0), Y(0)],
          [X(span + 1), Y(k * (span + 1))],
        ],
        { color: C.flow, width: 3 },
      );
      const streak = [];
      for (let q = 0; q <= span + 1; q += 0.06) streak.push([X(q * U), Y(shift(p, t) - shift(p, t - q))]);
      D.path(g, streak, { color: C.aux, width: 3 });
      streak.forEach((q, i) => i % 4 || D.dot(g, q[0], q[1], 3, C.aux));
      const cycle = span + 1.5,
        age = t % cycle,
        born = t - age,
        path = [];
      for (let q = 0; q <= age; q += 0.06) path.push([X(q), Y(shift(p, born + q) - shift(p, born))]);
      const end = [X(age), Y(shift(p, t) - shift(p, born))];
      path.push(end);
      D.path(g, path, { color: C.high, width: 3, dash: [9, 5] });
      D.dot(g, end[0], end[1], 7, C.high, C.solid, 2);
      D.path(
        g,
        [
          [0, oy - 9],
          [X(0), oy - 5],
          [X(0), oy + 5],
          [0, oy + 9],
        ],
        { close: true, fill: C.body, color: C.solid, width: 2 },
      );
      D.text(g, "Smoke nozzle", 8, oy + 28, { color: C.muted, view: v });
      D.text(
        g,
        p.unsteady === 0
          ? "Steady wind: all three lines are the same"
          : "Unsteady wind: three different lines",
        v.w / 2,
        20,
        { align: "center", weight: 600, size: 15 },
      );
    },
  });
})();
