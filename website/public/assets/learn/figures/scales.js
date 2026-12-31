/* What DNS, LES and RANS keep of the same turbulent signal. Synthetic data. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    r = D.random(77),
    MODES = Array.from({ length: 70 }, (_, i) => {
      const k = 2.2 * Math.pow(1.062, i * 1.0),
        a = r() * 6.2832;
      return {
        kx: k * Math.cos(a),
        ky: k * Math.sin(a),
        k,
        amp: 0.55 * Math.pow(k / 2.2, -0.84),
        ph: r() * 6.2832,
        w: 0.5 * Math.pow(k, 0.67) * (r() - 0.5),
      };
    }),
    CUT = 12,
    value = (x, y, t, limit) => {
      let s = 0;
      for (const m of MODES)
        if (m.k <= limit) s += m.amp * Math.sin(m.kx * (x - t * 0.35) + m.ky * y + m.ph + m.w * t);
      return s;
    };
  const LIMIT = { dns: 1e9, les: CUT, rans: 0 };
  window.KuttaFigure.define("scales", {
    ratio: 0.56,
    narrow: 1.0,
    model: "concept",
    still: 3,
    warm: 0,
    note: "The swirling field is synthetic, made from waves of many sizes. It shows what each approach keeps and is not the output of a DNS, LES or RANS calculation.",
    controls: () => [
      {
        key: "method",
        label: "Approach",
        options: [
          ["dns", "DNS"],
          ["les", "LES"],
          ["rans", "RANS"],
        ],
        value: "les",
      },
    ],
    legend: () => [
      [C.flow, "Air faster than average", "area"],
      [C.aux, "Air slower than average", "area"],
      [C.muted, "Everything in the flow"],
      [C.force, "What this approach calculates"],
    ],
    readouts: (p) => [
      [
        "Calculated directly",
        { dns: "every swirl", les: "the large swirls", rans: "the average flow" }[p.method],
      ],
      ["Modeled", { dns: "nothing", les: "the small swirls", rans: "all turbulence" }[p.method]],
      ["Computing cost", { dns: "extreme", les: "high", rans: "moderate" }[p.method]],
    ],
    init: () => ({ t: 0 }),
    step(s, dt) {
      s.t += dt * 0.6;
    },
    draw(g, s, p, v) {
      const H = v.h * 0.6,
        c = p.method === "dns" ? 7 : p.method === "les" ? 15 : 40,
        lim = LIMIT[p.method],
        k = 260;
      for (let y = 0; y < H; y += c)
        for (let x = 0; x < v.w; x += c) {
          const q = lim ? value(x / k, y / k, s.t, lim) : 0,
            a = D.clamp(Math.abs(q) * 0.36, 0, 0.85);
          g.fillStyle = D.rgba(q > 0 ? C.flow : C.aux, a);
          g.fillRect(x, y, c, c);
          if (!lim) {
            g.fillStyle = D.rgba(C.flow, 0.16);
            g.fillRect(x, y, c - 1, c - 1);
          }
        }
      if (!lim)
        for (let i = 0; i < 5; i++) {
          const y = H * (0.18 + i * 0.16);
          D.arrow(g, v.w * 0.3, y, v.w * 0.7, y, C.flow, 2.5);
        }
      D.text(
        g,
        {
          dns: "Direct numerical simulation: every eddy, down to the smallest",
          les: "Large-eddy simulation: big eddies calculated, small ones modeled",
          rans: "Reynolds-averaged: only the mean flow, with turbulence modeled",
        }[p.method],
        v.w / 2,
        20,
        { align: "center", weight: 600, size: v.narrow ? 11 : 14, view: v },
      );
      const px = v.w * 0.5,
        py = H * 0.6;
      if (lim) D.dot(g, px, py, 6, C.force, C.solid, 2);
      D.line(g, 0, H, v.w, H, C.line, 1);
      const box = { x: 34, y: H + 30, w: v.w - 54, h: v.h - H - 58 },
        line = (l) =>
          Array.from({ length: 161 }, (_, i) => {
            const t = s.t - 4 + (i / 160) * 4;
            return [i / 160, l ? value(px / k, py / k, t, l) : 0];
          });
      D.plot(g, box, {
        x: [0, 1],
        y: [-2.6, 2.6],
        curves: [
          { points: line(1e9), color: C.muted },
          { points: line(lim), color: C.force },
        ],
        xLabel: "Time",
        yLabel: "Speed at the marked point, around its average",
      });
    },
  });
})();
