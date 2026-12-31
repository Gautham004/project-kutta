/* Smoke from an extinguished candle: smooth, then wavy, then turbulent. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    LINES = 17,
    EVERY = 0.034,
    SMOKE = "#CBD5E2";
  // Where the illustration places each region, as a share of the plume height. A calmer room moves them up.
  const regions = (d) => {
    const a = D.lerp(0.6, 0.13, Math.pow(d, 0.8));
    return [a, a + D.lerp(0.28, 0.2, d)];
  };
  const small = D.swirls(11, 11, 0.09, 0.4, 1.1);
  function step(s, dt, p) {
    const [a, b] = regions(p.disturbance);
    s.t += dt;
    s.wait -= dt;
    if (s.wait <= 0) {
      s.wait += EVERY;
      s.lines.forEach((line, i) => {
        const f = i / (LINES - 1) - 0.5;
        line.unshift([f * 0.02, 0, f, 1]);
      });
    }
    s.lines.forEach((line) => {
      line.forEach((q) => {
        const y = q[1],
          wavy = D.smooth(a - 0.06, b, y),
          rough = D.smooth(a + 0.06, b + 0.14, y),
          k = small(q[0], y, s.t * 0.55);
        const sway =
          0.075 * wavy * (1 - 0.6 * rough) * Math.sin(2 * Math.PI * (y * 4.6 - s.t * 0.95)) +
          0.03 * wavy * Math.sin(2 * Math.PI * (y * 2.3 - s.t * 0.41) + 1);
        q[0] += dt * (sway + 0.2 * rough * k[0] + q[0] * 0.42 * rough + q[2] * 0.012);
        q[1] += dt * (0.17 + 0.1 * Math.sqrt(y) - 0.05 * rough + 0.17 * rough * k[1]);
      });
      while (line.length && line[line.length - 1][1] > 1.12) line.pop();
      // Stretched smoke gets more points and becomes fainter, as real smoke does.
      if (line.length < 760)
        for (let i = line.length - 2; i >= 0; i--) {
          const q = line[i],
            e = line[i + 1];
          if (Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.0125) {
            const w = 0.5 * (q[3] + e[3]) * 0.8;
            q[3] *= 0.9;
            e[3] *= 0.9;
            line.splice(i + 1, 0, [(q[0] + e[0]) / 2, (q[1] + e[1]) / 2, q[2], w]);
          }
        }
    });
  }
  window.KuttaFigure.define("candle", {
    ratio: 0.68,
    narrow: 1.35,
    model: "concept",
    still: 9,
    warm: 6,
    note: "Drawn with smooth, correlated motion, not a flow solution. Real smoke becomes turbulent at a height that depends on the heat, the wick and the air in the room.",
    controls: () => [
      {
        key: "disturbance",
        label: "Disturbance in the room",
        min: 0,
        max: 1,
        step: 0.05,
        value: 0.4,
        format: (v) =>
          v < 0.2
            ? "very still air"
            : v < 0.5
              ? "gentle drafts"
              : v < 0.8
                ? "someone walking past"
                : "strong drafts",
      },
    ],
    legend: () => [
      [SMOKE, "Smoke carried by the rising air"],
      [C.muted, "Region of the plume", "line"],
    ],
    init: () => ({ t: 0, wait: 0, lines: Array.from({ length: LINES }, () => []) }),
    step,
    draw(g, s, p, v) {
      const cx = v.w * (v.narrow ? 0.4 : 0.44),
        base = v.h * 0.8,
        H = base - 10,
        X = (x) => cx + x * H,
        Y = (y) => base - y * H,
        [a, b] = regions(p.disturbance);
      // Soft glow first, then the fine lines: width, opacity, points skipped, and which strands.
      // Neighboring pieces of equal faintness share one stroke, which keeps this quick to draw.
      [
        [8, 0.058, 5, 2],
        [3, 0.085, 3, 1],
        [1.1, 0.55, 1, 1],
      ].forEach(([width, alpha, hop, skip]) => {
        g.lineWidth = width;
        g.lineJoin = "round";
        g.lineCap = "butt";
        s.lines.forEach((line, n) => {
          if (n % skip) return;
          let level = 0;
          for (let i = 0; i + hop < line.length; i += hop) {
            const q = line[i],
              e = line[i + hop],
              far = Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.035 * hop + 0.02,
              fade = q[3] * (1 - 0.8 * D.smooth(0.72, 1.06, q[1])) * D.smooth(-0.01, 0.03, q[1]),
              now = far ? 0 : Math.round(fade * 14);
            if (now !== level) {
              if (level) g.stroke();
              level = now;
              if (!now) continue;
              g.strokeStyle = D.rgba(SMOKE, (alpha * now) / 14);
              g.beginPath();
              g.moveTo(X(q[0]), Y(q[1]));
            }
            if (now) g.lineTo(X(e[0]), Y(e[1]));
          }
          if (level) g.stroke();
        });
      });
      // candle and wick
      const w = Math.max(26, v.h * 0.065),
        top = base + v.h * 0.035;
      D.path(
        g,
        [
          [cx, top + 3],
          [cx - 1, top - 8],
          [cx + 1, base + 2],
        ],
        { color: C.solid, width: 2.5 },
      );
      D.dot(g, cx + 1, base + 2, 2.6, C.high);
      D.path(
        g,
        [
          [cx - w, top + 5],
          [cx - w * 0.6, top],
          [cx - w * 0.2, top + 4],
          [cx + w * 0.3, top + 1],
          [cx + w, top + 5],
          [cx + w, v.h + 4],
          [cx - w, v.h + 4],
        ],
        { close: true, fill: C.body, color: C.solid, width: 2 },
      );
      D.path(
        g,
        [
          [cx + w * 0.55, top + 5],
          [cx + w * 0.55, top + 24],
          [cx + w * 0.75, top + 28],
          [cx + w * 0.86, top + 22],
          [cx + w * 0.86, top + 6],
        ],
        { color: C.muted, width: 1.5 },
      );
      // region brackets
      const bx = v.w * (v.narrow ? 0.72 : 0.7);
      [
        [0, a, "Laminar", "smooth, orderly layers"],
        [a, b, "Transitional", "ripples start to grow"],
        [b, 1, "Turbulent", "irregular, mixing eddies"],
      ].forEach(([from, to, title, note]) => {
        const y1 = Y(from) - 3,
          y2 = Y(Math.min(to, 1)) + 3,
          m = (y1 + y2) / 2;
        if (y1 - y2 < 20) return;
        D.path(
          g,
          [
            [bx - 7, y1],
            [bx, y1],
            [bx, y2],
            [bx - 7, y2],
          ],
          { color: C.muted, width: 1.5 },
        );
        D.text(g, title, bx + 12, v.narrow ? m : m - 9, { weight: 600, size: 14 });
        if (!v.narrow && y1 - y2 > 38) D.text(g, note, bx + 12, m + 10, { color: C.muted });
      });
      D.arrow(g, v.w * 0.09, base, v.w * 0.09, base - 74, C.flow, 2.5);
      D.text(g, "Warm air\nrises", v.w * 0.09 + 12, base - 38, { color: C.muted });
    },
  });
})();
