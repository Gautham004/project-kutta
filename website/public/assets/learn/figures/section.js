/* Joukowski section in ideal flow: moving air, surface pressure, lift, and the centers of force. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    RAD = Math.PI / 180,
    sign = (v, n) => v.toFixed(n).replace("-", "−");
  const model = D.remember((p) => {
    const e = 0.77 * (p.thickness / 100),
      k = 2 * (p.camber / 100),
      cx = -e,
      cy = k,
      R = Math.hypot(1 - cx, cy),
      beta = Math.asin(cy / R),
      a = p.alpha * RAD,
      G = 4 * Math.PI * R * Math.sin(a + beta),
      map = (x, y) => {
        const d = x * x + y * y;
        return [x + x / d, y - y / d];
      };
    const field = (x, y) => {
      const X = x - cx,
        Y = y - cy,
        r2 = X * X + Y * Y,
        ca = Math.cos(a),
        sa = Math.sin(a),
        zx = X * X - Y * Y,
        zy = 2 * X * Y,
        d2 = r2 * r2,
        R2 = R * R,
        g = G / (2 * Math.PI),
        wx = ca - (R2 * (ca * zx + sa * zy)) / d2 + (g * Y) / r2,
        wy = -sa - (R2 * (sa * zx - ca * zy)) / d2 + (g * X) / r2,
        q = x * x + y * y,
        mx = 1 - (x * x - y * y) / (q * q),
        my = (2 * x * y) / (q * q);
      return { wx, wy, dm: mx * mx + my * my || 1e-9 };
    };
    const raw = [];
    let lo = 9,
      hi = -9;
    for (let i = 0; i <= 160; i++) {
      const th = -beta + (2 * Math.PI * i) / 160,
        Z = [cx + R * Math.cos(th), cy + R * Math.sin(th)],
        z = map(Z[0], Z[1]);
      lo = Math.min(lo, z[0]);
      hi = Math.max(hi, z[0]);
      raw.push([Z, z]);
    }
    const c = hi - lo,
      unit = (z) => [(z[0] - lo) / c, z[1] / c],
      body = raw.map((q) => unit(q[1])),
      cp = raw.map(([Z], i) => {
        if (i < 3 || i > 157) return null;
        const w = field(Z[0], Z[1]);
        return 1 - (w.wx * w.wx + w.wy * w.wy) / w.dm;
      });
    // Force and moment about the quarter chord, from the pressures on the drawn surface.
    let fx = 0,
      fy = 0,
      m = 0;
    for (let i = 3; i < 157; i++) {
      const A = body[i],
        B = body[i + 1],
        q = (cp[i] + cp[i + 1]) / 2,
        dfx = -q * (B[1] - A[1]),
        dfy = q * (B[0] - A[0]);
      fx += dfx;
      fy += dfy;
      m -= ((A[0] + B[0]) / 2 - 0.25) * dfy - ((A[1] + B[1]) / 2) * dfx;
    }
    return {
      a,
      c,
      lo,
      cx,
      cy,
      R,
      map,
      unit,
      field,
      body,
      cp,
      cl: (2 * G) / c,
      cm: m,
      normal: fy,
      pressed: fy * Math.cos(a) - fx * Math.sin(a),
    };
  });
  window.KuttaFigure.define("section", {
    ratio: 0.52,
    narrow: 0.95,
    model: "analytic",
    still: 5,
    warm: 3,
    note: "Ideal, friction-free, constant-density flow around a Joukowski section, solved exactly. It shows how pressure makes lift. It has no drag and never stalls, so it is a teaching model and not a prediction for a real airfoil.",
    controls: (p) => [
      {
        key: "alpha",
        label: "Angle of attack",
        min: p.flip ? -10 : -6,
        max: p.flip ? 4 : 12,
        step: 0.5,
        value: p.alpha0 ?? 5,
        format: (v) => sign(v, 1) + "°",
      },
      {
        key: "camber",
        label: "Camber",
        min: p.flip ? -8 : 0,
        max: p.flip ? 0 : 8,
        step: 0.5,
        value: p.camber0 ?? 3,
        format: (v) => sign(Math.abs(v), 1) + "%" + (p.flip ? ", upside down" : ""),
      },
      {
        key: "thickness",
        label: "Thickness",
        min: 6,
        max: 20,
        step: 1,
        value: p.thickness0 ?? 12,
        format: (v) => v + "%",
      },
    ],
    legend: (p) => [
      [C.flow, "Air"],
      ...(p.show === "flow"
        ? [[C.force, p.flip ? "Downforce" : "Lift"]]
        : p.show === "names"
          ? [
              [C.aux, "Mean line", "dash"],
              [C.muted, "Chord line", "dash"],
            ]
          : [
              [C.high, "Pressure above the surrounding air"],
              [C.low, "Pressure below the surrounding air"],
              [C.force, p.flip ? "Downforce" : "Lift"],
            ]),
    ],
    readouts: (p) => {
      const k = model(p),
        out = [
          [p.flip ? "Ideal downforce coefficient" : "Ideal lift coefficient", sign(p.flip ? -k.cl : k.cl, 2)],
        ];
      if (p.show === "centers") {
        const x = 0.25 - k.cm / (k.normal || 1e-6);
        out.push(
          [
            "Center of pressure",
            Math.abs(k.cl) < 0.08 ? "undefined near zero lift" : (100 * x).toFixed(0) + "% of chord",
          ],
          ["Moment about the quarter chord", sign(k.cm, 3)],
        );
      }
      if (p.show === "circulation") out.push(["Circulation, ÷ (speed × chord)", sign(k.cl / 2, 2)]);
      return out;
    },
    init() {
      const r = D.random(12);
      return { r, list: Array.from({ length: 260 }, () => this.fresh(r, true)) };
    },
    fresh(r, any) {
      return { s: r() * 2.6 - 1.3, back: any ? r() * 4.6 : 0, z: null, trail: [], age: 0 };
    },
    step(s, dt, p) {
      const k = model(p),
        ca = Math.cos(k.a),
        sa = Math.sin(k.a),
        limit = k.R * 1.004;
      const start = (q, x) => {
        const X = x * k.c * 0.5,
          Y = q.s * k.c * 0.5;
        q.z = [X * ca - Y * sa, X * sa + Y * ca];
      };
      s.list.forEach((q) => {
        if (!q.z) {
          start(q, -2.6 + q.back);
          if (Math.hypot(q.z[0] - k.cx, q.z[1] - k.cy) < limit * 1.05) start(q, -2.6 + 1.3 * s.r());
        }
        const n = 3,
          h = (dt * 0.9) / n;
        for (let i = 0; i < n; i++) {
          const w = k.field(q.z[0], q.z[1]),
            f = Math.min(2.5 / Math.sqrt(w.wx * w.wx + w.wy * w.wy + 1e-6), 1 / w.dm) * h;
          q.z[0] += w.wx * f;
          q.z[1] -= w.wy * f;
          const X = q.z[0] - k.cx,
            Y = q.z[1] - k.cy,
            r = Math.hypot(X, Y);
          if (r < limit) {
            q.z[0] = k.cx + (X * limit) / r;
            q.z[1] = k.cy + (Y * limit) / r;
          }
        }
        const at = k.unit(k.map(q.z[0], q.z[1]));
        q.trail.push(at);
        if (q.trail.length > 9) q.trail.shift();
        q.age += dt;
        if (at[0] * ca + at[1] * -sa * -1 > 1.9 || q.age > 14) {
          q.s = s.r() * 2.6 - 1.3;
          q.back = 0;
          q.z = null;
          q.trail = [];
          q.age = 0;
        }
      });
    },
    draw(g, s, p, v) {
      const k = model(p),
        plot = p.show === "pressure" || p.show === "cp",
        W = plot && !v.narrow ? v.w * 0.6 : v.w,
        H = plot && v.narrow ? v.h * 0.56 : v.h,
        S = Math.min(W / (plot ? 1.75 : v.narrow ? 1.6 : 2.1), H / 0.95),
        ox = W * (plot ? 0.5 : 0.48),
        oy = H * 0.55,
        ca = Math.cos(k.a),
        sa = Math.sin(k.a),
        at = (q) => {
          const x = q[0] - 0.4,
            y = q[1];
          return [ox + (x * ca + y * sa) * S, oy - (y * ca - x * sa) * S];
        },
        dir = (x, y) => [x * ca + y * sa, -(y * ca - x * sa)];
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      const dim = p.show === "names" ? 0.35 : 0.9;
      s.list.forEach((q) => {
        if (q.trail.length > 2) D.streak(g, q.trail.map(at), C.flow, dim * Math.min(1, q.age * 3), 1.9);
      });
      D.path(g, k.body.map(at), { close: true, fill: C.body, color: C.solid, width: 2.2 });
      const pressed = p.show !== "flow" && p.show !== "names" && p.show !== "circulation";
      if (pressed)
        for (let i = 5; i < 156; i += 5) {
          const A = k.body[i - 1],
            B = k.body[i + 1],
            t = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
            n = [(B[1] - A[1]) / t, -(B[0] - A[0]) / t],
            q = D.clamp(k.cp[i], -3.2, 1),
            L = Math.abs(q) * 0.13 * S;
          if (L < 5) continue;
          const P = at(k.body[i]),
            d = dir(n[0], n[1]),
            o = [P[0] + d[0] * L, P[1] + d[1] * L];
          if (q < 0) D.arrow(g, P[0] + d[0] * 2, P[1] + d[1] * 2, o[0], o[1], C.low, 1.8, 6);
          else D.arrow(g, o[0], o[1], P[0] + d[0] * 2, P[1] + d[1] * 2, C.high, 1.8, 6);
        }
      const xcp = 0.25 - k.cm / (k.normal || 1e-6),
        useful = Math.abs(k.cl) > 0.08,
        L = D.clamp(k.cl * 0.2, -0.4, 0.4) * S;
      if (p.show === "names") {
        const N = at([0, 0]),
          T = at([1, 0]),
          mean = Array.from({ length: 30 }, (_, i) => {
            const x = 0.01 + (i / 29) * 0.98,
              up = [],
              low = [];
            k.body.forEach((q, j) => (j < 81 ? up : low).push(q));
            return at([x, (D.heightAt(up.slice().reverse(), x) + D.heightAt(low, x)) / 2]);
          });
        D.line(g, N[0], N[1], T[0], T[1], C.muted, 1.6, [6, 5]);
        D.path(g, mean, { color: C.aux, width: 2, dash: [6, 4] });
        D.text(g, "Leading edge", N[0] - 10, N[1] + 30, { align: "center", view: { w: W } });
        D.text(g, "Trailing edge", T[0] + 6, T[1] + 26, { align: "center", view: { w: W } });
        const up = at([0.62, 0.22]),
          lo = at([0.4, -0.2]);
        D.text(g, "Upper surface", up[0], up[1], { align: "center" });
        D.text(g, "Lower surface", lo[0], lo[1], { align: "center" });
      } else if (p.show === "centers") {
        const Q = at([0.25, 0]),
          A = useful && xcp > -0.4 && xcp < 1.4 ? at([xcp, 0]) : null;
        if (A) {
          D.arrow(g, A[0], A[1], A[0], A[1] - L, C.force, 4, 12);
          D.dot(g, A[0], A[1], 6, C.force, C.solid, 1.5);
          D.text(g, "Center of pressure", A[0] + 10, A[1] + 34, { color: C.force, view: { w: W } });
        }
        D.dot(g, Q[0], Q[1], 6, C.aux, C.solid, 1.5);
        D.text(g, "Quarter chord", Q[0] - 10, Q[1] + 34 + (A && Math.abs(A[0] - Q[0]) < 110 ? 22 : 0), {
          align: "right",
          color: C.aux,
          view: { w: W },
        });
      } else {
        const Q = at([useful ? D.clamp(xcp, 0.1, 0.7) : 0.25, 0]);
        if (Math.abs(L) > 8) {
          D.arrow(g, Q[0], Q[1], Q[0], Q[1] - L, C.force, 4, 12);
          D.text(g, p.flip ? "Downforce" : "Lift", Q[0] + 12, Q[1] - L * 0.85, {
            color: C.force,
            weight: 600,
          });
        }
      }
      if (p.show === "angle") {
        const T = at([1, 0]);
        D.line(g, T[0], T[1], T[0] - S * 1.25, T[1] - S * 1.25 * Math.tan(k.a), C.muted, 1.4, [6, 5]);
        D.line(g, T[0], T[1], T[0] - S * 1.25, T[1], C.muted, 1.4, [6, 5]);
        if (Math.abs(p.alpha) > 1.5)
          D.text(g, sign(p.alpha, 1) + "°", T[0] - S * 1.25, T[1] - S * 0.62 * Math.tan(k.a), {
            view: { w: W },
          });
      }
      if (p.show === "circulation") {
        const R = S * 0.36,
          m = at([0.45, 0.02]),
          w = 1 + Math.min(4, Math.abs(k.cl) * 2.2);
        if (Math.abs(k.cl) > 0.03) {
          g.strokeStyle = C.aux;
          g.lineWidth = w;
          g.beginPath();
          g.ellipse(m[0], m[1], S * 0.72, R, 0, Math.PI * 1.12, Math.PI * 1.88);
          g.stroke();
          g.beginPath();
          g.ellipse(m[0], m[1], S * 0.72, R, 0, Math.PI * 0.12, Math.PI * 0.88);
          g.stroke();
          const d = k.cl > 0 ? 1 : -1,
            e = (a, z) => {
              const x = m[0] + S * 0.72 * Math.cos(a),
                y = m[1] + R * Math.sin(a),
                tx = -S * 0.72 * Math.sin(a) * z,
                ty = R * Math.cos(a) * z,
                n = Math.hypot(tx, ty);
              D.arrow(g, x, y, x + (tx / n) * 12, y + (ty / n) * 12, C.aux, w, 12);
            };
          e(d > 0 ? Math.PI * 1.88 : Math.PI * 1.12, d);
          e(d > 0 ? Math.PI * 0.88 : Math.PI * 0.12, d);
          D.text(g, "Circulation Γ", m[0], m[1] - R - 16, { align: "center", color: C.aux });
        }
      }
      D.arrow(g, 14, 22, 70, 22, C.flow, 2.5);
      D.text(g, "Air flow", 78, 22, { color: C.muted });
      g.restore();
      if (plot) {
        if (!v.narrow) D.line(g, W, 0, W, v.h, C.line, 1);
        const box = v.narrow
            ? { x: 46, y: H + 26, w: v.w - 66, h: v.h - H - 62 }
            : { x: W + 50, y: 44, w: v.w - W - 74, h: v.h - 92 },
          low = Math.min(-1.5, Math.max(-5, Math.min(...k.cp.filter((q) => q != null)))),
          set = (a, b) => k.body.slice(a, b).map((q, i) => [q[0], Math.max(low, k.cp[a + i])]);
        D.plot(g, box, {
          x: [0, 1],
          y: [1, low],
          xTicks: [0, 0.5, 1],
          yTicks: low < -3 ? [1, 0, -2, -4] : [1, 0, -1, -2].filter((t) => t >= low),
          curves: [
            { points: set(3, 80), color: C.low },
            { points: set(81, 157), color: C.high, dash: [6, 4] },
          ],
          xLabel: "Position along the chord",
          yLabel: "Pressure coefficient, suction upward",
        });
      }
    },
  });
})();
