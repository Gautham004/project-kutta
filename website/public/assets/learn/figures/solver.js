/* A small, real iterative solve: ideal flow past a square block on a coarse grid. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    NX = 72;
  function setup(p) {
    const ny = Math.round((p.height ?? 6) * 6) + 1,
      b = 3,
      cx = 26,
      cy = (ny - 1) / 2,
      q = new Float64Array(NX * ny),
      solid = new Uint8Array(NX * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (i === 0) q[k] = j - cy;
        else if (j === 0 || j === ny - 1) q[k] = j - cy;
        if (Math.abs(i - cx) <= b && Math.abs(j - cy) <= b) solid[k] = 1;
      }
    return { ny, cx, cy, b, q, solid, n: 0, log: [], wait: 0 };
  }
  // One successive-over-relaxation sweep. Returns the root-mean-square residual of the discrete Laplace equation.
  function sweep(s, w) {
    let sum = 0,
      n = 0;
    const { q, ny, solid } = s;
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < NX; i++) {
        const k = j * NX + i;
        if (solid[k]) continue;
        const r = q[k - 1] + (i === NX - 1 ? q[k - 1] : q[k + 1]) + q[k - NX] + q[k + NX] - 4 * q[k];
        sum += r * r;
        n++;
        q[k] += (w * r) / 4;
      }
    return Math.sqrt(sum / n);
  }
  window.KuttaFigure.define("solver", {
    ratio: 0.54,
    narrow: 1.05,
    model: "analytic",
    still: 7,
    warm: 7,
    live: true,
    note: (p) =>
      p.show === "residual"
        ? "This is a real iterative solve running in your browser: the Laplace equation for ideal flow, on a coarse grid. A flat curve alone does not prove convergence. It must also be low enough, with steady results. It has no friction or turbulence, so it teaches the procedure and predicts nothing about a real block."
        : "The lines come from a small ideal-flow solve in your browser, with no friction or turbulence. The top and bottom are closed walls, so this is a channel and not open air. The speed beside the block follows from continuity alone.",
    controls: (p) =>
      p.show === "residual"
        ? [
            {
              key: "relax",
              label: "Size of each correction",
              min: 0.6,
              max: 2.02,
              step: 0.02,
              value: 1.5,
              format: (v) =>
                (v < 1 ? "cautious" : v < 1.6 ? "normal" : v < 2 ? "bold" : "too large") +
                ", " +
                v.toFixed(2),
            },
          ]
        : [
            {
              key: "height",
              label: "Height of the domain",
              min: 2.2,
              max: 6,
              step: 0.2,
              value: 6,
              format: (v) => v.toFixed(1) + " block heights",
            },
          ],
    legend: (p) => [
      [C.flow, "Streamlines from the current solution"],
      ...(p.show === "residual"
        ? [[C.force, "Residual after each iteration"]]
        : [
            [C.low, "Inlet: velocity is given"],
            [C.high, "Outlet: air may leave freely"],
            [C.aux, "Top and bottom: closed walls"],
            [C.solid, "Block: no flow through", "area"],
          ]),
    ],
    readouts: (p, s) =>
      p.show === "residual"
        ? [
            ["Iterations", String(s ? s.n : 0)],
            [
              "Residual",
              s && s.log.length
                ? s.log[s.log.length - 1].toExponential(1).replace("e", " × 10^").replace("+", "")
                : "not started",
            ],
          ]
        : [
            ["Average speed beside the block", "× " + (p.height / (p.height - 1)).toFixed(2)],
            ["Same, with no walls nearby", "close to × 1 on average"],
          ],
    init: (p) => setup(p),
    change(s, p) {
      Object.assign(s, setup(p));
      if (p.show !== "residual")
        for (let i = 0; i < 260; i++) {
          s.log.push(sweep(s, 1.8));
          s.n++;
        }
    },
    step(s, dt, p) {
      s.wait += dt;
      if (s.n > 420) {
        if (s.wait > 5 && p.show === "residual") Object.assign(s, setup(p));
        return;
      }
      const every = p.show === "residual" ? 0.045 : 0.01;
      while (s.wait > every && s.n <= 420) {
        s.wait -= every;
        const r = sweep(s, p.show === "residual" ? p.relax : 1.8);
        s.log.push(D.clamp(r, 1e-12, 1e6));
        s.n++;
        if (r > 1e5) s.n = 421;
      }
    },
    draw(g, s, p, v) {
      const res = p.show === "residual",
        W = res && !v.narrow ? v.w * 0.6 : v.w,
        H = res && v.narrow ? v.h * 0.55 : v.h,
        pad = res ? 26 : 52,
        k = Math.min((W - pad * 2) / (NX - 1), (H - pad * 2) / 36),
        ox = (W - (NX - 1) * k) / 2,
        oy = H / 2 + s.cy * k,
        X = (i) => ox + i * k,
        Y = (j) => oy - j * k;
      if (res) {
        for (let i = 0; i < NX; i += 3) D.line(g, X(i), Y(0), X(i), Y(s.ny - 1), D.rgba(C.line, 0.8), 1);
        for (let j = 0; j < s.ny; j += 3) D.line(g, X(0), Y(j), X(NX - 1), Y(j), D.rgba(C.line, 0.8), 1);
      }
      g.strokeStyle = C.flow;
      g.lineWidth = 1.7;
      g.beginPath();
      const { q, ny } = s;
      for (let L = -Math.floor(s.cy) + 1; L < s.cy; L += 1.5)
        for (let j = 0; j < ny - 1; j++)
          for (let i = 0; i < NX - 1; i++) {
            const a = q[j * NX + i] - L,
              b = q[j * NX + i + 1] - L,
              c = q[(j + 1) * NX + i + 1] - L,
              d = q[(j + 1) * NX + i] - L,
              hit = [];
            if (a < 0 !== b < 0) hit.push([i + a / (a - b), j]);
            if (b < 0 !== c < 0) hit.push([i + 1, j + b / (b - c)]);
            if (c < 0 !== d < 0) hit.push([i + 1 - c / (c - d), j + 1]);
            if (d < 0 !== a < 0) hit.push([i, j + 1 - d / (d - a)]);
            if (hit.length >= 2) {
              g.moveTo(X(hit[0][0]), Y(hit[0][1]));
              g.lineTo(X(hit[1][0]), Y(hit[1][1]));
            }
          }
      g.stroke();
      g.fillStyle = C.body;
      g.strokeStyle = C.solid;
      g.lineWidth = 2.2;
      g.fillRect(X(s.cx - s.b), Y(s.cy + s.b), s.b * 2 * k, s.b * 2 * k);
      g.strokeRect(X(s.cx - s.b), Y(s.cy + s.b), s.b * 2 * k, s.b * 2 * k);
      const x0 = X(0),
        x1 = X(NX - 1),
        y0 = Y(0),
        y1 = Y(ny - 1),
        w = res ? 1.6 : 4;
      D.line(g, x0, y0, x0, y1, res ? C.muted : C.low, w);
      D.line(g, x1, y0, x1, y1, res ? C.muted : C.high, w);
      D.line(g, x0, y0, x1, y0, res ? C.muted : C.aux, w);
      D.line(g, x0, y1, x1, y1, res ? C.muted : C.aux, w);
      if (!res) {
        D.text(g, "Inlet", x0 + 10, y1 + 18, { color: C.low });
        D.text(g, "Outlet", x1 - 10, y1 + 18, { align: "right", color: C.high });
        D.text(g, "Closed side wall", (x0 + x1) / 2, y1 - 16, { align: "center", color: C.aux });
        D.text(g, "Block", X(s.cx), Y(s.cy), { align: "center", plate: false, size: v.narrow ? 10 : 13 });
        D.text(
          g,
          p.height < 3.5
            ? "Boundaries this close squeeze the flow and change the answer"
            : "The box must be large enough not to disturb the flow",
          v.w / 2,
          H - 20,
          { align: "center", weight: 600, size: v.narrow ? 11.5 : 15, view: v },
        );
        return;
      }
      const box = v.narrow
          ? { x: 58, y: H + 26, w: v.w - 78, h: v.h - H - 66 }
          : { x: W + 56, y: 46, w: v.w - W - 80, h: v.h - 98 },
        ys = [-8, -6, -4, -2, 0];
      const R = D.plot(g, box, {
        x: [0, 420],
        y: [-9, 1],
        xTicks: [0, 200, 400],
        curves: [
          {
            points:
              s.log.length > 1
                ? s.log.map((r, i) => [i, D.clamp(Math.log10(r), -9, 1)])
                : [
                    [0, 0],
                    [1, 0],
                  ],
            color: C.force,
          },
        ],
        xLabel: "Iteration",
        yLabel: "Residual, logarithmic",
      });
      ys.forEach((e) =>
        D.text(g, "10" + (e ? "⁻" + "⁰¹²³⁴⁵⁶⁷⁸"[-e] : "⁰"), box.x - 8, R.Y(e), {
          align: "right",
          size: 11,
          mono: true,
          color: C.muted,
          plate: false,
        }),
      );
      const last = s.log.length ? s.log[s.log.length - 1] : 1;
      D.text(
        g,
        p.relax >= 2
          ? "Corrections this large make it blow up"
          : last < 1e-6
            ? "Converged: the picture has stopped changing"
            : "Each pass nudges every cell toward its neighbors",
        W / 2,
        16,
        { align: "center", weight: 600, size: v.narrow ? 11.5 : 14, view: { w: W } },
      );
    },
  });
})();
