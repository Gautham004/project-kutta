/* Laminar-turbulent transition over a flat plate, from above. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    swirl = D.swirls(23, 9, 0.05, 0.3, 1.6),
    front = (p) =>
      D.lerp(0.78, 0.16, 1 - (1 - D.clamp(p.speed / 100, 0, 1)) * (1 - 0.75 * (p.rough / 100)) ** 1.0);
  window.KuttaFigure.define("onset", {
    ratio: 0.5,
    narrow: 0.95,
    model: "concept",
    still: 6,
    warm: 5,
    note: "A sketch of the usual path to turbulence in quiet air. Where each stage starts depends on Reynolds number, pressure gradient, surface finish and how disturbed the incoming air is, so no distances are given.",
    controls: () => [
      {
        key: "speed",
        label: "Airspeed",
        min: 0,
        max: 100,
        step: 5,
        value: 45,
        format: (v) => (v < 30 ? "low" : v < 70 ? "medium" : "high"),
      },
      {
        key: "rough",
        label: "Surface",
        min: 0,
        max: 100,
        step: 5,
        value: 10,
        format: (v) => (v < 25 ? "polished" : v < 65 ? "dusty" : "rough"),
      },
    ],
    legend: () => [
      [C.flow, "Smooth, laminar flow"],
      [C.high, "Growing waves"],
      [C.aux, "Turbulent spots and turbulent flow"],
    ],
    init() {
      const r = D.random(9);
      return {
        r,
        t: 0,
        spots: [],
        wait: 0,
        lines: Array.from({ length: 22 }, (_, i) => ({ y: (i + 0.5) / 22, k: r() * 9 })),
      };
    },
    step(s, dt, p) {
      s.t += dt;
      s.wait -= dt;
      if (s.wait < 0) {
        s.wait = 0.16 + s.r() * 0.16;
        s.spots.push({ x: front(p) + 0.1 + 0.05 * s.r(), y: s.r(), age: 0 });
      }
      s.spots.forEach((q) => {
        q.x += dt * 0.13;
        q.age += dt;
      });
      s.spots = s.spots.filter((q) => q.x < 1.2);
    },
    draw(g, s, p, v) {
      const a = front(p),
        b = a + 0.1,
        c = b + 0.17,
        X = (x) => x * v.w,
        top = 50,
        H = v.h - 92,
        Y = (y) => top + y * H;
      g.fillStyle = C.body;
      g.fillRect(X(0.03), top, v.w, H);
      D.line(g, X(0.03), top, X(0.03), top + H, C.solid, 3);
      g.save();
      g.beginPath();
      g.rect(0, top, v.w, H);
      g.clip();
      s.lines.forEach((l) => {
        const pts = [];
        let color = C.flow;
        for (let x = 0; x <= 1.0; x += 0.008) {
          const turb = D.smooth(b + 0.03, c + 0.05, x),
            wave = D.smooth(a - 0.1, b, x) * (1 - turb),
            k = swirl(x * 1.6 - s.t * 0.22, l.y, s.t);
          pts.push([X(x), Y(l.y) + wave * 6 * Math.sin((x - s.t * 0.07) * 150) + turb * 17 * k[1]]);
        }
        const cut = (x0, x1) => pts.filter((_, i) => i * 0.008 >= x0 - 0.008 && i * 0.008 <= x1);
        D.path(g, cut(0, a), { color, width: 1.7 });
        color = C.high;
        D.path(g, cut(a, b + 0.05), { color, width: 1.7 });
        D.path(g, cut(b + 0.05, 1.01), { color: C.aux, width: 1.5 });
      });
      s.spots.forEach((q) => {
        const z = Math.min(0.12, 0.018 + q.age * 0.022),
          x = X(q.x),
          y = Y(q.y),
          w = z * v.w * 0.7,
          h = z * H * 0.9;
        if (q.y * H < h * 0.6 || (1 - q.y) * H < h * 0.6) return;
        D.path(
          g,
          [
            [x + w * 0.7, y],
            [x - w * 0.2, y - h / 2],
            [x - w * 0.5, y - h * 0.2],
            [x - w * 0.35, y],
            [x - w * 0.5, y + h * 0.2],
            [x - w * 0.2, y + h / 2],
          ],
          { close: true, fill: D.rgba(C.aux, 0.28), color: D.rgba(C.aux, 0.75), width: 1.2 },
        );
      });
      g.restore();
      const name = (t, x0, x1, color) => {
        D.line(g, X(x0) + 4, top - 10, X(x1) - 4, top - 10, color, 3);
        const m = X((x0 + x1) / 2);
        D.text(g, t, m, top - 28, { align: "center", color, size: v.narrow ? 11 : 13, view: v });
      };
      name("Laminar", 0.03, a, C.flow);
      name("Waves", a, b, C.high);
      if (c < 1) name("Spots", b, c, C.aux);
      if (c < 0.92) name("Turbulent", c, 1, C.aux);
      D.arrow(g, 16, v.h - 22, 72, v.h - 22, C.flow, 2.5);
      D.text(g, "Air flow, seen from above the surface", 82, v.h - 22, { color: C.muted, view: v });
    },
  });
})();
