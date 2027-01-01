/* Shared drawing helpers. They format and plot stored values. Nothing here predicts or ranks. */
(function () {
  "use strict";
  const { meta, sections } = window.KUTTA_SECTIONS;
  const POINTS = sections[0].yu.length;
  const X = Array.from({ length: POINTS }, (_, i) => 0.5 * (1 - Math.cos((Math.PI * i) / (POINTS - 1))));
  const ANGLES = Array.from({ length: meta.alphas[1] - meta.alphas[0] + 1 }, (_, i) => meta.alphas[0] + i);
  const byId = Object.fromEntries(sections.map((section) => [section.id, section]));
  const minus = (text) => String(text).replace(/-/g, "−");
  const STYLES = [
    { color: "#38C9F5", dash: "", w: 2.6 },
    { color: "#A08BFF", dash: "9 4", w: 2.2 },
    { color: "#ECEEF4", dash: "", w: 1.4 },
    { color: "#FF3695", dash: "10 3 2 3", w: 2 },
    { color: "#FFC76B", dash: "2 3", w: 2.4 },
  ];
  function path(section, width, left, middle) {
    const at = (x, y) => (left + x * width).toFixed(2) + " " + (middle - y * width).toFixed(2);
    const points = [];
    for (let i = POINTS - 1; i >= 0; i--) points.push(at(X[i], section.yu[i]));
    for (let i = 1; i < POINTS; i++) points.push(at(X[i], section.yl[i]));
    return "M" + points.join("L") + "Z";
  }
  const camberPath = (section, width, left, middle) =>
    "M" +
    X.map(
      (x, i) =>
        (left + x * width).toFixed(2) +
        " " +
        (middle - ((section.yu[i] + section.yl[i]) / 2) * width).toFixed(2),
    ).join("L");
  const surfaces = (section, x) => {
    const index = X.reduce((best, value, i) => (Math.abs(value - x) < Math.abs(X[best] - x) ? i : best), 0);
    return [section.yu[index], section.yl[index]];
  };
  function reynolds(value) {
    if (value >= 999500) return +(value / 1e6).toFixed(value >= 1e7 ? 0 : 2) + "M";
    return (value / 1e3).toFixed(0) + "k";
  }
  // A stored polar: coefficients at each whole degree, and the indexes [lowest, near stall, highest lift, best L/D].
  const ratio = (polar, i) => polar.cl[i] / polar.cd[i];
  // `tail` names the dotted part of the curves. Without it, that part is the estimate beyond highest lift.
  function charts(list, ask, marks, tail) {
    const one = list.length === 1 || marks,
      first = list[0].polar,
      [, near, top, best] = first.k,
      ALPHA = "Angle of attack α (deg)";
    const bands =
      list.length === 1 && !tail ? [{ x0: ANGLES[near], x1: ANGLES[top], fill: "#2A2318", l: "near stall" }] : [];
    const chart = (title, xl, yl, xs, ys, point, options, lesson) => ({
      title,
      xl,
      yl,
      xs,
      ys,
      learn: ask && ask(lesson),
      tail,
      series: list.map((entry) => ({
        name: entry.name,
        color: entry.color,
        dash: entry.dash,
        w: entry.w,
        cut: options.whole ? null : entry.polar.k[2],
        pts: ANGLES.map((angle, i) => point(entry.polar, i, angle)),
      })),
      ...options,
    });
    return {
      lift: chart(
        "Section lift curve",
        ALPHA,
        "Section lift coefficient cl",
        "α",
        "cl",
        (p, i, a) => [a, p.cl[i]],
        {
          yd: 2,
          bands,
          marks: one && !tail
            ? [{ x: ANGLES[top], y: first.cl[top], label: "est. cl,max " + first.cl[top].toFixed(2), dy: 20 }]
            : [],
        },
        "cl",
      ),
      drag: chart(
        "Section drag",
        ALPHA,
        "Section drag coefficient cd",
        "α",
        "cd",
        (p, i, a) => [a, p.cd[i]],
        { yd: 4, y0: 0, y1: 0.08, bands },
        "cd",
      ),
      polar: chart(
        "Drag polar",
        "Section drag coefficient cd",
        "Section lift coefficient cl",
        "cd",
        "cl",
        (p, i, a) => [p.cd[i], p.cl[i], a],
        { xy: true, xd: 4, yd: 2, x0: 0, x1: 0.05, xn: 5 },
        "polar",
      ),
      ratio: chart(
        "Lift-to-drag ratio against lift",
        "Section lift coefficient cl",
        "L/D",
        "cl",
        "L/D",
        (p, i, a) => (i > p.k[2] ? [null, null] : [p.cl[i], ratio(p, i), a]),
        {
          whole: true,
          xy: true,
          xd: 2,
          yd: 0,
          marks: one
            ? [
                {
                  x: first.cl[best],
                  y: ratio(first, best),
                  label: "Best " + ratio(first, best).toFixed(0),
                  dy: 22,
                },
              ]
            : [],
        },
        "ld",
      ),
      moment: chart(
        "Pitching moment",
        ALPHA,
        "Moment coefficient cm (c/4)",
        "α",
        "cm",
        (p, i, a) => [a, p.cm[i]],
        { yd: 3, bands },
        "cm",
      ),
    };
  }
  window.Kutta = {
    meta,
    sections,
    byId,
    ANGLES,
    STYLES,
    path,
    camberPath,
    surfaces,
    reynolds,
    ratio,
    charts,
    minus,
  };
})();
