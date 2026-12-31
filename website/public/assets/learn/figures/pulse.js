/* A pressure pulse traveling through a row of molecules. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    GASES = {
      air: { g: 1.4, R: 287.05, name: "Air" },
      helium: { g: 1.667, R: 2077.1, name: "Helium" },
      co2: { g: 1.29, R: 188.9, name: "Carbon dioxide" },
    },
    speed = (p) => Math.sqrt(GASES[p.gas].g * GASES[p.gas].R * (p.temperature + 273.15)),
    RATE = 0.33;
  window.KuttaFigure.define("pulse", {
    ratio: 0.46,
    narrow: 0.95,
    model: "analytic",
    still: 2,
    warm: 1,
    note: "Speeds come from a = √(γRT) for an ideal gas. The pulse is slowed down enormously and its squeeze is exaggerated: real sound moves the air by tiny amounts.",
    controls: () => [
      { key: "gas", label: "Gas", options: Object.entries(GASES).map(([k, q]) => [k, q.name]), value: "air" },
      {
        key: "temperature",
        label: "Temperature",
        min: -60,
        max: 100,
        step: 1,
        value: 15,
        format: (v) => String(v).replace("-", "−") + " °C",
      },
    ],
    legend: () => [
      [C.flow, "Gas", "dot"],
      [C.high, "Squeezed gas: the sound pulse", "area"],
      [C.muted, "Same pulse in air at 15 °C", "dash"],
    ],
    readouts: (p) => [
      ["Speed of sound", speed(p).toFixed(0) + " m/s"],
      ["Time to cross 1 km", (1000 / speed(p)).toFixed(2) + " s"],
    ],
    init() {
      const r = D.random(15);
      return { x: 0, ref: 0, dots: Array.from({ length: 620 }, () => [r() * 1.02, r()]) };
    },
    step(s, dt, p) {
      s.x += (dt * RATE * speed(p)) / 340;
      s.ref += dt * RATE;
      if (Math.min(s.x, s.ref) > 1.15) {
        s.x = 0;
        s.ref = 0;
      }
    },
    draw(g, s, p, v) {
      const y0 = v.h * 0.2,
        H = v.h * 0.52,
        m = 40,
        W = v.w - m,
        X = (x) => m + x * W,
        w = 0.045,
        A = 0.028,
        push = (x) => A * (1 - Math.tanh((x - s.x) / w)) * 0.5 * Math.exp(-Math.max(0, s.x - x) * 9),
        squeeze = Math.exp(0);
      void squeeze;
      g.fillStyle = D.rgba(C.high, 0.2);
      g.fillRect(
        X(D.clamp(s.x - 0.045, 0, 1)),
        y0,
        Math.max(0, W * (D.clamp(s.x + 0.04, 0, 1) - D.clamp(s.x - 0.045, 0, 1))),
        H,
      );
      s.dots.forEach((q) => {
        const x = q[0] + push(q[0]) * 1.8,
          near = Math.exp(-(((q[0] - s.x) / 0.04) ** 2));
        D.dot(g, X(x), y0 + 6 + q[1] * (H - 12), 2.4 + near, near > 0.4 ? C.high : C.flow);
      });
      D.wall(g, m, y0, v.w, false);
      D.wall(g, m, y0 + H, v.w);
      const kick = 14 * Math.exp(-s.x * 9) * Math.min(1, s.x * 60);
      g.fillStyle = C.body;
      g.fillRect(m - 26 + kick, y0 + 2, 26, H - 4);
      g.strokeStyle = C.solid;
      g.lineWidth = 2;
      g.strokeRect(m - 26 + kick, y0 + 2, 26, H - 4);
      if (s.ref < 1) D.line(g, X(s.ref), y0 - 8, X(s.ref), y0 + H + 8, C.muted, 2, [5, 4]);
      if (s.x < 1)
        D.arrow(g, X(s.x) + 14, y0 + H / 2, X(s.x) + 14 + (56 * speed(p)) / 340, y0 + H / 2, C.high, 4, 13);
      D.text(g, "A tap on the left sends a squeeze through the gas", v.w / 2, 20, {
        align: "center",
        weight: 600,
        size: v.narrow ? 12 : 15,
      });
      const a = speed(p),
        y = v.h - 26;
      D.text(g, `${GASES[p.gas].name}: ${a.toFixed(0)} m/s`, X(0), y - 10, { color: C.high, plate: false });
      g.fillStyle = C.high;
      g.fillRect(X(0), y + 2, (W * 0.95 * a) / 1160, 8);
    },
  });
})();
