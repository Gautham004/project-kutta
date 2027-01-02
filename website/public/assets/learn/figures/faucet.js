/* A kitchen tap. The Reynolds number in the spout is calculated. The look of the stream is drawn. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    BORE = 0.015,
    NU = 1.0e-6,
    flow = (p) => p.litres / 60000,
    re = (p) => P.pipeReynolds(flow(p), BORE, NU),
    state = (Re) =>
      Re < 2300 ? "Likely laminar" : Re < 4000 ? "Transitional" : "Likely turbulent";
  window.KuttaFigure.define("faucet", {
    ratio: 0.56,
    narrow: 1.15,
    model: "concept",
    still: 2,
    note: "The Reynolds number is calculated for water at 20 °C in a plain 15 mm spout. The limits of 2,300 and 4,000 are the usual ones for developed flow in a round pipe, and disturbances shift them. They do not apply to the falling stream, which is a drawing: surface tension and the outlet also decide how smooth it looks.",
    controls: () => [
      {
        key: "litres",
        label: "Flow",
        min: 0.4,
        max: 9,
        step: 0.2,
        value: 1,
        format: (x) => x.toFixed(1) + " L/min",
      },
    ],
    legend: () => [
      [C.flow, "Water", "area"],
      [C.high, "Swirls, drawn for illustration"],
    ],
    readouts: (p) => [
      ["Speed in the spout", (flow(p) / (Math.PI * (BORE / 2) ** 2)).toFixed(2) + " m/s"],
      ["Reynolds number", (Math.round(re(p) / 50) * 50).toLocaleString("en-US")],
      ["Inside the spout", state(re(p)).toLowerCase()],
    ],
    init() {
      return { t: 0, swirl: D.swirls(23, 10, 0.25, 1.2, 3) };
    },
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      const cx = v.w * (v.narrow ? 0.5 : 0.36),
        top = v.h * (v.narrow ? 0.2 : 0.3),
        end = v.h * (v.narrow ? 0.66 : 0.97),
        scale = (end - top) / 0.09, // pixels per meter: 9 cm of stream
        V = flow(p) / (Math.PI * (BORE / 2) ** 2),
        Re = re(p),
        rough = D.smooth(2100, 4600, Re),
        half = (z) => (BORE / 2) * Math.pow(1 + (2 * 9.81 * z) / (V * V), -0.25) * scale,
        wobble = (z, side) => {
          const a = s.swirl(side * 3, z * 26 - s.t * (1.5 + 2 * V), s.t);
          return rough * a[0] * 6 * D.smooth(0, 0.03, z);
        };
      const left = [],
        right = [];
      for (let i = 0; i <= 70; i++) {
        const z = (0.09 * i) / 70;
        left.push([cx - Math.max(2.5, half(z)) + wobble(z, 1), top + z * scale]);
        right.push([cx + Math.max(2.5, half(z)) + wobble(z, 2), top + z * scale]);
      }
      D.path(g, left.concat(right.slice().reverse()), {
        close: true,
        fill: D.rgba(C.flow, 0.28 + 0.14 * rough),
        color: C.flow,
        width: 1.8,
      });
      for (let n = 0; n < 7; n++) {
        const side = (n - 3) / 3.6,
          line = [];
        for (let i = 0; i <= 70; i++) {
          const z = (0.09 * i) / 70,
            a = s.swirl(n * 0.7, z * 34 - s.t * (1.5 + 2 * V), s.t);
          line.push([cx + side * half(z) * (1 - 0.2 * rough) + a[0] * 11 * rough, top + z * scale]);
        }
        D.path(g, line, { color: D.rgba(rough > 0.5 ? C.high : C.solid, rough > 0.5 ? 0.6 : 0.3), width: 1.2 });
      }
      const r = half(0) + 7,
        y = top - 2;
      g.fillStyle = C.body;
      g.strokeStyle = C.solid;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(cx - r, y);
      g.lineTo(cx - r, y - 26);
      g.quadraticCurveTo(cx - r, y - 62, cx - r - 40, y - 62);
      g.lineTo(-10, y - 62);
      g.lineTo(-10, y - 62 - 2 * r);
      g.lineTo(cx - 20, y - 62 - 2 * r);
      g.quadraticCurveTo(cx + r, y - 62 - 2 * r, cx + r, y - 30);
      g.lineTo(cx + r, y);
      g.closePath();
      g.fill();
      g.stroke();
      // Reynolds-number scale with the usual pipe-flow bands
      const box = v.narrow
          ? { x: 20, y: v.h * 0.83, w: v.w - 40 }
          : { x: v.w * 0.56, y: v.h * 0.5, w: v.w * 0.38 },
        top2 = 14000,
        X = (q) => box.x + (Math.min(q, top2) / top2) * box.w;
      [
        [0, 2300, C.flow, "Laminar likely"],
        [2300, 4000, C.muted, ""],
        [4000, top2, C.high, "Turbulent likely"],
      ].forEach(([a, b, color, label]) => {
        g.fillStyle = D.rgba(color, 0.5);
        g.fillRect(X(a), box.y, X(b) - X(a) - 2, 14);
        if (label)
          D.text(g, label, a ? box.x + box.w : X(a), box.y + 30, {
            size: 13,
            color,
            plate: false,
            align: a ? "right" : "left",
          });
      });
      D.path(
        g,
        [
          [X(Re), box.y - 3],
          [X(Re) - 7, box.y - 15],
          [X(Re) + 7, box.y - 15],
        ],
        { close: true, fill: C.solid },
      );
      D.text(g, "Reynolds number in the spout", box.x, box.y - 34, { size: 13, color: C.muted, plate: false });
      D.text(g, state(Re) + (Re >= 2300 && Re < 4000 ? ": it can be either" : " in the spout"), box.x, box.y + (v.narrow ? 52 : 62), {
        weight: 600,
        size: 16,
        plate: false,
      });
    },
  });
})();
