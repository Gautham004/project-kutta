/* A bicycle pump with the outlet closed and open. The closed side follows Boyle's law for a slow push. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR;
  const volume = (p) => 1 - p.push / 100;
  window.KuttaFigure.define("pump", {
    ratio: 0.5,
    narrow: 1.1,
    model: "analytic",
    still: 2,
    note: "A thought experiment, not an instruction to block a real pump. Closed side: pressure × volume stays constant for a slow push at constant temperature (Boyle’s law). Open side: the air leaves, and its pressure stays close to that of the room. The dots mark air, not single molecules.",
    controls: () => [
      {
        key: "push",
        label: "How far the handle is pushed",
        min: 0,
        max: 75,
        step: 5,
        value: 50,
        format: (x) => x + "%",
      },
    ],
    legend: () => [
      [C.flow, "Air at room density", "dot"],
      [C.high, "Squeezed air", "dot"],
      [C.solid, "Pump and piston", "area"],
    ],
    readouts: (p) => [
      ["Closed: density and pressure", "× " + (1 / volume(p)).toFixed(2)],
      ["Open: density and pressure", "about × 1"],
    ],
    init() {
      const r = D.random(41),
        make = () =>
          Array.from({ length: 90 }, () => ({ x: r(), y: 0.06 + 0.88 * r(), a: r() * 6.28, w: 0.6 + r() }));
      return { now: 0, t: 0, closed: make(), open: make() };
    },
    step(s, dt, p) {
      s.t += dt;
      s.now += (p.push / 100 - s.now) * Math.min(1, dt * 2.2);
    },
    draw(g, s, p, v) {
      const one = (x, y, w, h, closed) => {
        const head = x + s.now * w,
          squeezed = 1 / (1 - s.now),
          t = s.t;
        g.fillStyle = C.body;
        g.fillRect(x, y, w, h);
        const color = closed && squeezed > 1.08 ? C.high : C.flow;
        (closed ? s.closed : s.open).forEach((q) => {
          const jx = 0.006 * Math.sin(5 * q.w * t + q.a),
            jy = 0.02 * Math.cos(4 * q.w * t + q.a);
          if (closed) D.dot(g, head + 5 + (q.x + jx) * (x + w - head - 9), y + (q.y + jy) * h, 2.6, color);
          else {
            // The open pump keeps the spacing of its air. What no longer fits has left through the nozzle.
            const at = x + (s.now + q.x + jx) * w;
            if (at < x + w - 4) D.dot(g, at + 4, y + (q.y + jy) * h, 2.6, color);
            else {
              const out = (at - x - w) / w;
              D.dot(g, x + w + 26 + out * w * 0.34, y + h / 2 + (q.y - 0.5) * h * (0.16 + out * 1.5), 2.6, color);
            }
          }
        });
        g.fillStyle = C.solid;
        g.fillRect(head - 5, y + 2, 7, h - 4);
        D.line(g, x - 46 + s.now * w, y + h / 2, head, y + h / 2, C.solid, 5);
        D.line(g, x - 46 + s.now * w, y + h * 0.2, x - 46 + s.now * w, y + h * 0.8, C.solid, 6);
        D.line(g, x, y, x + w, y, C.solid, 2.4);
        D.line(g, x, y + h, x + w, y + h, C.solid, 2.4);
        if (closed) D.line(g, x + w, y, x + w, y + h, C.solid, 7);
        else {
          D.line(g, x + w, y, x + w, y + h * 0.4, C.solid, 2.4);
          D.line(g, x + w, y + h * 0.6, x + w, y + h, C.solid, 2.4);
          D.line(g, x + w, y + h * 0.4, x + w + 22, y + h * 0.4, C.solid, 2.4);
          D.line(g, x + w, y + h * 0.6, x + w + 22, y + h * 0.6, C.solid, 2.4);
        }
        D.text(g, closed ? "Outlet closed: the air has to shrink" : "Outlet open: the air moves away instead", x, y - 16, {
          weight: 600,
          size: 14,
          view: v,
        });
      };
      const h = v.h * (v.narrow ? 0.24 : 0.27),
        w = v.w * (v.narrow ? 0.56 : 0.6),
        x = v.w * (v.narrow ? 0.17 : 0.11);
      one(x, v.h * 0.15, w, h, true);
      one(x, v.h * 0.6, w, h, false);
      const gx = v.w * (v.narrow ? 0.87 : 0.85),
        gy = v.h * 0.15 + h / 2,
        R = Math.min(h * 0.55, v.w * 0.09),
        turn = (x1) => Math.PI * (0.75 + 1.5 * D.clamp((x1 - 1) / 3.2, 0, 1));
      D.line(g, x + w + 4, gy, gx - R, gy, C.solid, 3);
      D.dot(g, gx, gy, R, C.body, C.solid, 2.2);
      const a = turn(1 / (1 - s.now));
      D.line(g, gx, gy, gx + Math.cos(a) * R * 0.75, gy + Math.sin(a) * R * 0.75, C.high, 3);
      D.text(g, "Pressure", gx, gy + R + 14, { align: "center", size: 12, color: C.muted, view: v });
    },
  });
})();
