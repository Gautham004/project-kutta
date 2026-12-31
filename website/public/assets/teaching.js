/* Classroom formulas for the Learn page: closed-form textbook models that respond to the sliders.
 * They describe ideal flow, not a real section, and are never used for a prediction, a score or a ranking. */
(function () {
  "use strict";
  // Joukowski section in friction-free flow, with the Kutta condition at the trailing edge.
  function jouk(alphaDeg, camber, thick) {
    var e = 0.77 * thick,
      k = 2 * camber,
      cx = -e,
      cy = k,
      R = Math.hypot(1 - cx, cy),
      be = Math.asin(cy / R),
      a = (alphaDeg * Math.PI) / 180,
      G = 4 * Math.PI * R * Math.sin(a + be);
    function map(x, y) {
      var d = x * x + y * y;
      return [x + x / d, y - y / d];
    }
    function vel(x, y) {
      // velocity in the section plane at circle-plane point
      var X0 = x - cx,
        Y0 = y - cy,
        r2 = X0 * X0 + Y0 * Y0,
        ca = Math.cos(a),
        sa = Math.sin(a);
      // dw/dz = e^-ia - R^2 e^ia / Z^2 + iG/(2 pi Z)
      var z2x = X0 * X0 - Y0 * Y0,
        z2y = 2 * X0 * Y0,
        d2 = r2 * r2,
        R2 = R * R;
      var wx = ca - (R2 * (ca * z2x + sa * z2y)) / d2 + ((G / (2 * Math.PI)) * Y0) / r2,
        wy = -sa - (R2 * (sa * z2x - ca * z2y)) / d2 + ((G / (2 * Math.PI)) * X0) / r2;
      var q = x * x + y * y,
        q2 = q * q,
        mx = 1 - (x * x - y * y) / q2,
        my = (2 * x * y) / q2,
        dm = mx * mx + my * my || 1e-9;
      return { u: (wx * mx + wy * my) / dm, v: -(wy * mx - wx * my) / dm, wx: wx, wy: wy, dm: dm };
    }
    var body = [],
      cp = { u: [], l: [] },
      xmin = 9,
      xmax = -9,
      i,
      th,
      x,
      y,
      p;
    for (i = 0; i <= 120; i++) {
      th = -be + (2 * Math.PI * i) / 120;
      x = cx + R * Math.cos(th);
      y = cy + R * Math.sin(th);
      p = map(x, y);
      body.push(p);
      xmin = Math.min(xmin, p[0]);
      xmax = Math.max(xmax, p[0]);
    }
    var c = xmax - xmin;
    function nx(q) {
      return [(q[0] - xmin) / c, q[1] / c];
    }
    for (i = 3; i < 118; i++) {
      th = -be + (2 * Math.PI * i) / 120;
      x = cx + R * Math.cos(th);
      y = cy + R * Math.sin(th);
      var w = vel(x, y),
        V2 = (w.wx * w.wx + w.wy * w.wy) / w.dm;
      p = nx(map(x, y));
      (i < 60 ? cp.u : cp.l).push([p[0], 1 - V2]);
    }
    var lines = [];
    for (var j = 0; j < 19; j++) {
      var s0 = (j - 9) * 0.31 + 0.03,
        X1 = -5 * Math.cos(a) - s0 * Math.sin(a),
        Y1 = -5 * Math.sin(a) + s0 * Math.cos(a),
        pts = [];
      for (i = 0; i < 320; i++) {
        p = nx(map(X1, Y1));
        if (i % 3 === 0) pts.push(p);
        if (p[0] > 1.75) break;
        var step = function (xx, yy) {
          var X0 = xx - cx,
            Y0 = yy - cy,
            r2 = X0 * X0 + Y0 * Y0;
          if (r2 < R * R * 1.0004) {
            var sc = (R * 1.0003) / Math.sqrt(r2);
            xx = cx + X0 * sc;
            yy = cy + Y0 * sc;
          }
          var q = vel(xx, yy),
            n = Math.hypot(q.wx, q.wy) || 1e-6;
          return [q.wx / n, -q.wy / n];
        };
        var h = 0.032,
          k1 = step(X1, Y1),
          k2 = step(X1 + (h / 2) * k1[0], Y1 + (h / 2) * k1[1]);
        X1 += h * k2[0];
        Y1 += h * k2[1];
      }
      lines.push(pts);
    }
    return { body: body.map(nx), cp: cp, lines: lines, cl: (2 * G) / c };
  }

  // International Standard Atmosphere below 11 km, with Sutherland viscosity.
  function atmosphere(altitude) {
    const T = 288.15 - 0.0065 * altitude;
    return {
      density: 1.225 * Math.pow(T / 288.15, 4.25588),
      viscosity: (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4),
      sound: Math.sqrt(1.4 * 287.053 * T),
    };
  }
  // Pohlhausen's quartic laminar profile and the one-seventh power law.
  const heights = Array.from({ length: 41 }, (_, i) => Math.pow(i / 40, 2.5));
  const laminar = (gradient) =>
    heights.map((e) => [2 * e - 2 * e ** 3 + e ** 4 + (gradient / 6) * e * (1 - e) ** 3, e]);
  const turbulent = () => heights.map((e) => [Math.pow(e, 1 / 7), e]);
  // Prandtl-Glauert factor for subsonic lift.
  const compressibility = (mach) => 1 / Math.sqrt(1 - mach * mach);
  window.KuttaTeaching = { joukowski: jouk, atmosphere, laminar, turbulent, compressibility };
})();
