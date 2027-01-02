/* Sound waves from a moving aircraft: subsonic, sonic and supersonic. The view travels with the aircraft. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    P = window.KuttaPhysics,
    EVERY = 0.42,
    kelvin = (p) => p.temperature + 273.15;
  const sonic = (M) => Math.abs(M - 1) < 1e-6;
  const regime = (M) => (M < 0.8 ? "subsonic" : M < 1.2 ? "transonic" : M < 5 ? "supersonic" : "hypersonic");
  function plane(g, x, y, S) {
    D.path(
      g,
      [
        [1, 0],
        [0.8, 0.07],
        [0.35, 0.09],
        [-0.75, 0.08],
        [-0.98, 0.34],
        [-0.82, 0.36],
        [-0.55, 0.09],
        [-0.85, -0.02],
        [0.2, -0.09],
        [0.75, -0.06],
      ].map((q) => [x - (q[0] - 0.85) * S, y - q[1] * S]),
      { close: true, fill: C.body, color: C.solid, width: 1.8 },
    );
    D.path(
      g,
      [
        [0.25, 0],
        [-0.35, -0.16],
        [-0.55, -0.15],
        [-0.25, 0.01],
      ].map((q) => [x - (q[0] - 0.85) * S, y - q[1] * S]),
      { close: true, fill: C.body, color: C.solid, width: 1.6 },
    );
  }
  window.KuttaFigure.define("waves", {
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 6,
    warm: 4,
    note: "Each ring grows at the speed of sound while the air carries it back past the aircraft. The Mach angle and speed of sound use the ideal-gas formulas for air (γ = 1.4, R = 287 J/(kg·K)). Ring spacing is not to scale. The rings are weak disturbances in uniform air. Shocks from a real aircraft stand at a steeper angle.",
    controls: (p) => [
      {
        key: "mach",
        label: "Mach number",
        min: 0.2,
        max: 3,
        step: 0.05,
        value: p.start || 0.6,
        format: (v) => v.toFixed(2),
      },
      {
        key: "temperature",
        label: "Air temperature",
        min: -60,
        max: 45,
        step: 1,
        value: 15,
        format: (v) => String(v).replace("-", "−") + " °C",
      },
    ],
    legend: () => [
      [C.flow, "Pressure rings traveling at the speed of sound"],
      [C.high, "Mach wave: the edge that weak disturbances reach", "dash"],
    ],
    readouts: (p) => {
      const a = P.soundSpeed(kelvin(p)),
        mu = P.machAngle(p.mach);
      return [
        ["Speed of sound", a.toFixed(0) + " m/s"],
        ["Aircraft speed", (a * p.mach).toFixed(0) + " m/s, " + (a * p.mach * 3.6).toFixed(0) + " km/h"],
        ["Mach angle", sonic(p.mach) ? "90°, a flat front" : mu ? ((mu * 180) / Math.PI).toFixed(1) + "°" : "none below Mach 1"],
        ["Regime", regime(p.mach)],
      ];
    },
    init: () => ({ rings: [], wait: 0 }),
    step(s, dt, p) {
      const a = P.soundSpeed(kelvin(p)) / 340;
      s.wait -= dt;
      if (s.wait <= 0) {
        s.wait += EVERY;
        s.rings.push({ x: 0, r: 0 });
      }
      s.rings.forEach((q) => {
        q.r += a * dt;
        q.x += a * p.mach * dt;
      });
      s.rings = s.rings.filter((q) => q.r < 9 && q.x - q.r < 14);
    },
    draw(g, s, p, v) {
      const S = Math.min(v.w, v.h * 1.7) * 0.115,
        nx = v.w * D.lerp(0.5, 0.16, D.smooth(0.5, 1.5, p.mach)),
        ny = v.h * 0.5,
        X = (x) => nx + x * S,
        mu = P.machAngle(p.mach);
      s.rings.forEach((q) => {
        g.strokeStyle = D.rgba(C.flow, D.clamp(1.05 - q.r / 6.5, 0.12, 0.95));
        g.lineWidth = 2;
        g.beginPath();
        g.arc(X(q.x), ny, q.r * S, 0, 6.2832);
        g.stroke();
        D.dot(g, X(q.x), ny, 1.6, D.rgba(C.flow, 0.5));
      });
      if (sonic(p.mach)) D.line(g, nx, 44, nx, v.h - 44, C.high, 2.6, [10, 6]);
      else if (mu) {
        const L = v.w * 1.3;
        [1, -1].forEach((k) =>
          D.line(g, nx, ny, nx + L * Math.cos(mu), ny + k * L * Math.sin(mu), C.high, 2.6, [10, 6]),
        );
        const R = S * 2.35;
        g.strokeStyle = C.solid;
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(nx, ny, R, 0, mu);
        g.stroke();
        D.text(
          g,
          "Mach angle " + ((mu * 180) / Math.PI).toFixed(0) + "°",
          nx + (R + 10) * Math.cos(mu / 2),
          ny + (R + 10) * Math.sin(mu / 2) + (mu < 0.5 ? 22 : 0),
          { view: v },
        );
      }
      if (p.mach >= 0.97 && p.mach <= 1.03)
        D.text(g, "Rings pile up at the nose", nx - 14, ny - v.h * 0.3, {
          align: "right",
          color: C.high,
          view: v,
        });
      plane(g, nx, ny, S * 0.95);
      const m =
        p.mach < 0.97
          ? "The rings run ahead. Air in front is warned."
          : p.mach <= 1.03
            ? "The front of each ring keeps pace with the aircraft."
            : "The aircraft outruns its own sound. Weak waves cannot warn the air ahead.";
      D.text(g, m, v.w / 2, 22, { align: "center", weight: 600, size: v.narrow ? 13 : 15, view: v });
      D.arrow(g, 74, v.h - 24, 18, v.h - 24, C.solid, 2.5);
      D.text(g, "Direction of flight", 84, v.h - 24, { color: C.muted });
      if (mu && p.mach > 1.15) D.text(g, "Not reached by\nweak waves", 12, v.h * 0.27, { color: C.muted });
    },
  });
})();
