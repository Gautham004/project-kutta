/* Molecules in a box: pressure as many small pushes. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    R = 287.05,
    density = (p) => 1.225 * (p.amount / 100),
    pressure = (p) => density(p) * R * (p.temperature + 273.15);
  window.KuttaFigure.define("gas", {
    ratio: 0.5,
    narrow: 1.05,
    model: "analytic",
    still: 3,
    warm: 2,
    note: "The gauge uses the ideal-gas law p = ρRT with R = 287 J/(kg·K). The dots are a picture of the idea: a real cubic centimeter of air holds about 25 billion billion molecules.",
    controls: () => [
      {
        key: "amount",
        label: "Air in the box",
        min: 30,
        max: 200,
        step: 5,
        value: 100,
        format: (v) => (v / 100).toFixed(2) + " × sea level",
      },
      {
        key: "temperature",
        label: "Temperature",
        min: -60,
        max: 120,
        step: 5,
        value: 15,
        format: (v) => String(v).replace("-", "−") + " °C",
      },
    ],
    legend: () => [
      [C.flow, "Air molecules, greatly enlarged", "dot"],
      [C.high, "Push on the wall"],
    ],
    readouts: (p) => [
      ["Pressure", (pressure(p) / 1000).toFixed(1) + " kPa"],
      ["Density", density(p).toFixed(3) + " kg/m³"],
      ["Temperature", (p.temperature + 273.15).toFixed(0) + " K"],
    ],
    init() {
      const r = D.random(4);
      return {
        hits: [],
        list: Array.from({ length: 200 }, () => {
          const a = r() * 6.283,
            s = 0.5 + 0.8 * r();
          return { x: r(), y: r(), u: Math.cos(a) * s, v: Math.sin(a) * s };
        }),
      };
    },
    step(s, dt, p) {
      const k = 0.55 * Math.sqrt((p.temperature + 273.15) / 288.15),
        n = p.amount;
      s.list.forEach((q, i) => {
        if (i >= n) return;
        q.x += q.u * k * dt * 0.62;
        q.y += q.v * k * dt;
        if (q.x < 0 || q.x > 1) {
          q.u = Math.abs(q.u) * (q.x < 0 ? 1 : -1);
          s.hits.push({ x: q.x < 0 ? 0 : 1, y: q.y, t: 0, side: true });
        }
        if (q.y < 0 || q.y > 1) {
          q.v = Math.abs(q.v) * (q.y < 0 ? 1 : -1);
          s.hits.push({ x: q.x, y: q.y < 0 ? 0 : 1, t: 0 });
        }
      });
      s.hits.forEach((h) => (h.t += dt));
      s.hits = s.hits.filter((h) => h.t < 0.45);
    },
    draw(g, s, p, v) {
      const side = v.narrow ? 0 : 200,
        m = 38,
        W = v.w - side - m * 2,
        H = (v.narrow ? v.h - 110 : v.h) - m * 2,
        X = (x) => m + 6 + x * (W - 12),
        Y = (y) => m + 6 + y * (H - 12);
      g.strokeStyle = C.solid;
      g.lineWidth = 3;
      g.strokeRect(m, m, W, H);
      s.hits.forEach((h) => {
        const a = 1 - h.t / 0.45,
          L = 20 * Math.sqrt((p.temperature + 273) / 288);
        if (h.side) D.arrow(g, X(h.x), Y(h.y), X(h.x) + (h.x ? L : -L), Y(h.y), D.rgba(C.high, a), 2.5, 7);
        else D.arrow(g, X(h.x), Y(h.y), X(h.x), Y(h.y) + (h.y ? L : -L), D.rgba(C.high, a), 2.5, 7);
      });
      s.list.forEach((q, i) => {
        if (i < p.amount) {
          const x = X(D.clamp(q.x, 0, 1)),
            y = Y(D.clamp(q.y, 0, 1));
          D.line(g, x - q.u * 9, y - q.v * 9, x, y, D.rgba(C.flow, 0.4), 1.5);
          D.dot(g, x, y, 3.4, C.flow);
        }
      });
      const gx = v.narrow ? 24 : v.w - side + 20,
        gw = v.narrow ? v.w - 48 : side - 44,
        gy = v.narrow ? v.h - 60 : v.h * 0.5,
        f = D.clamp(pressure(p) / 280000, 0, 1);
      D.text(g, "Pressure", gx, gy - 24, { weight: 600, plate: false });
      g.fillStyle = C.body;
      g.fillRect(gx, gy - 8, gw, 16);
      g.fillStyle = C.high;
      g.fillRect(gx, gy - 8, gw * f, 16);
      const sea = 101325 / 280000;
      D.line(g, gx + gw * sea, gy - 14, gx + gw * sea, gy + 14, C.solid, 2);
      D.text(g, "sea level", gx + gw * sea, gy + 26, {
        align: "center",
        size: 12,
        color: C.muted,
        plate: false,
      });
    },
  });
})();
