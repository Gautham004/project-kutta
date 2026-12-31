/* Learn page: shows one lesson at a time and draws its interactive figure.
 * Predicted curves are stored values. Teaching models come from teaching.js and are labeled as such. */
(function () {
  "use strict";
  const K = window.Kutta,
    { byId, STYLES, ANGLES, minus, reynolds, ratio } = K,
    stored = window.KUTTA_LEARN,
    teach = window.KuttaTeaching;
  const template = document.getElementById("visual-template"),
    lessons = [...document.querySelectorAll(".lesson")],
    links = [...document.querySelectorAll(".topics a")];
  const state = {
    angle: 4,
    camber: 3,
    thickness: 12,
    speed: 15,
    chord: 0.3,
    altitude: 500,
    mach: 0.25,
    gradient: 4,
    section: stored.shown[0],
  };
  const PREDICTED = "Stored NeuralFoil predictions, computed offline at fixed conditions.";
  let current = null;
  const set = (key, text) => (event) => {
    state[key] = text ? event.target.value : +event.target.value;
    draw();
  };
  const curve = (id, re) => stored.polars[id][stored.reynolds.indexOf(re)];
  const lifting = (polar, y) =>
    ANGLES.map((a, i) => (i < polar.k[0] || i > polar.k[2] ? [null, null] : [polar.cl[i], y(polar, i), a]));

  function flow(v) {
    const model = teach.joukowski(state.angle, state.camber / 100, state.thickness / 100),
      a = (state.angle * Math.PI) / 180,
      W = 400;
    const at = (p) => {
      const x = p[0] - 0.5,
        y = p[1];
      return (
        (430 + (x * Math.cos(a) + y * Math.sin(a)) * W).toFixed(1) +
        " " +
        (190 - (y * Math.cos(a) - x * Math.sin(a)) * W).toFixed(1)
      );
    };
    const [qx, qy] = at([0.25, 0]).split(" ").map(Number),
      length = model.cl * 85,
      tip = qy - length,
      way = length >= 0 ? 1 : -1,
      lowest = Math.min(...model.cp.u.concat(model.cp.l).map((p) => p[1]));
    Object.assign(v, {
      flow: true,
      lines: model.lines.map((line) => ({ d: "M" + line.map(at).join("L") })),
      body: "M" + model.body.map(at).join("L") + "Z",
      arrow:
        Math.abs(length) < 4
          ? "M0 0"
          : `M${qx} ${qy}V${tip}M${qx - 7} ${tip + 10 * way}L${qx} ${tip}L${qx + 7} ${tip + 10 * way}`,
      ax: qx + 14,
      ay: Math.max(20, Math.min(350, tip + 14)),
      fl: "Lift, ideal cl " + minus(model.cl.toFixed(2)),
      fAria: `Streamlines around a section at ${state.angle} degrees with ideal lift coefficient ${model.cl.toFixed(2)}`,
      a: state.angle,
      setA: set("angle"),
      aL: minus(state.angle) + "°",
      c: state.camber,
      setC: set("camber"),
      cL: state.camber + "%",
      t: state.thickness,
      setT: set("thickness"),
      tL: state.thickness + "%",
      src: "Pressure on each surface from the same frictionless teaching model. The axis is inverted, as is usual, so suction plots upward.",
      chart: {
        title: "Pressure distribution",
        xl: "Chordwise position x/c",
        yl: "Pressure coefficient Cp",
        xs: "x/c",
        ys: "Cp",
        xd: 2,
        yd: 2,
        x0: 0,
        x1: 1,
        y0: Math.max(-6, Math.min(-1.5, lowest)),
        y1: 1,
        flipY: true,
        xn: 5,
        series: [
          { name: "Upper surface", color: "#38C9F5", w: 2.6, pts: model.cp.u },
          { name: "Lower surface", color: "#A08BFF", dash: "9 4", w: 2.4, pts: model.cp.l },
        ],
      },
    });
  }
  function reynoldsNumber(v) {
    const air = teach.atmosphere(state.altitude),
      value = (air.density * state.speed * state.chord) / air.viscosity;
    const nearest = stored.reynolds.reduce((best, re) =>
      Math.abs(Math.log(re / value)) < Math.abs(Math.log(best / value)) ? re : best,
    );
    Object.assign(v, {
      reyn: true,
      pick: true,
      v: state.speed,
      setV: set("speed"),
      vL: state.speed + " m/s",
      ch: state.chord,
      setCh: set("chord"),
      chL: state.chord.toFixed(2) + " m",
      h: state.altitude,
      setH: set("altitude"),
      hL: state.altitude + " m",
      re: reynolds(value),
      ma: (state.speed / air.sound).toFixed(3),
      src: `${PREDICTED} The closest stored curve to your Reynolds number is drawn, at Re ${reynolds(nearest)}. Nothing is interpolated.`,
      chart: {
        title: `L/D of ${byId[state.section].name} near your Reynolds number and at 3M`,
        xl: "Section lift coefficient cl",
        yl: "L/D",
        xs: "cl",
        ys: "L/D",
        xy: true,
        xd: 2,
        yd: 0,
        series: [
          ["Closest to yours, Re " + reynolds(nearest), nearest],
          ["Re 3M", 3e6],
        ].map(([name, re], i) => ({ ...STYLES[i], name, pts: lifting(curve(state.section, re), ratio) })),
      },
    });
  }
  function boundaryLayer(v) {
    const L = state.gradient;
    Object.assign(v, {
      pohl: true,
      l: L,
      setL: set("gradient"),
      lL: minus(L),
      src: "Educational profiles, not solver output. Laminar: Pohlhausen’s quartic approximation. Turbulent: the one-seventh power law for a flat plate, shown for reference.",
      pState:
        L > 0
          ? "Pressure falls along the surface. The profile is full and firmly attached."
          : L === 0
            ? "No pressure gradient: flat-plate flow."
            : L > -12
              ? "Pressure rises along the surface. Flow near the wall is slowing but still attached."
              : L === -12
                ? "Separation point: the velocity gradient at the wall is zero."
                : "Separated: flow next to the wall runs backwards.",
      chart: {
        title: "Velocity through the boundary layer",
        xl: "Local speed / outer speed",
        yl: "Height / layer thickness",
        xs: "u/U",
        ys: "y/δ",
        xy: true,
        xd: 2,
        yd: 2,
        x0: -0.2,
        x1: 1.05,
        y0: 0,
        y1: 1,
        xn: 5,
        series: [
          { name: "Laminar", color: "#38C9F5", w: 2.6, pts: teach.laminar(L) },
          { name: "Turbulent, flat plate", color: "#A08BFF", dash: "9 4", w: 2.4, pts: teach.turbulent() },
        ],
      },
    });
  }
  function machNumber(v) {
    const factor = teach.compressibility(state.mach);
    Object.assign(v, {
      machm: true,
      mv: state.mach,
      setM: set("mach"),
      mL: state.mach.toFixed(2),
      src: "Prandtl–Glauert rule, 1/√(1 − M²). A theoretical correction, not solver output. The rule fails as shocks appear. The Kutta engine uses NeuralFoil’s own Mach response instead, and stops at Mach 0.3.",
      chart: {
        title: "Growth of section lift with Mach number",
        xl: "Mach number",
        yl: "Lift relative to low speed",
        xs: "M",
        ys: "factor",
        xd: 2,
        yd: 2,
        y0: 1,
        y1: 1.55,
        legend: false,
        series: [
          {
            name: "Correction",
            color: "#38C9F5",
            w: 2.6,
            pts: Array.from({ length: 76 }, (_, i) => [i / 100, teach.compressibility(i / 100)]),
          },
        ],
        marks: [{ x: state.mach, y: factor, label: "× " + factor.toFixed(2), dy: -12 }],
      },
    });
  }
  function transition(v) {
    const { cases } = stored.transition,
      set4 = cases.map((c, i) => ({ ...STYLES[i], name: c.n, polar: c.polars[state.section] }));
    Object.assign(v, {
      pick: true,
      src: PREDICTED,
      chart: {
        ...K.charts(set4).ratio,
        title: `${byId[state.section].name} at Re 500k with four transition assumptions`,
      },
    });
  }
  function polar(v, key) {
    const chart = K.charts([
        { ...STYLES[0], name: byId[state.section].name + ", Re 1M", polar: curve(state.section, 1e6) },
      ])[key],
      p = curve(state.section, 1e6),
      best = p.k[3];
    if (key === "polar")
      chart.marks = [
        { x: p.cd[best], y: p.cl[best], label: "Best L/D " + ratio(p, best).toFixed(0), dy: 18 },
      ];
    Object.assign(v, { pick: true, src: PREDICTED, chart });
  }
  function selection(v, id) {
    const q = stored.selection[id],
      top = q.dots.filter((d) => d[3] < 4).sort((a, b) => a[3] - b[3]);
    Object.assign(v, {
      src: `NACA four-digit sections that pass the ${q.template.toLowerCase()} example. Pink marks its three highest-ranked: ${top.map((d) => byId[d[0]].name).join(", ")}. ${PREDICTED}`,
      chart: {
        title: `${q.label} against cruise L/D`,
        xl: "Cruise L/D",
        yl: q.label,
        xs: "L/D",
        ys: q.label.split(",")[0],
        xd: 0,
        yd: q.digits,
        dots: q.dots
          .slice()
          .reverse()
          .map(([key, x, y, rank]) => ({
            x,
            y,
            name: byId[key].name,
            r: rank < 4 ? 7 : 4.5,
            fill: rank < 4 ? "#FF3695" : "#2E86A3",
          })),
      },
    });
  }
  const MODELS = {
    flow,
    re: reynoldsNumber,
    bl: boundaryLayer,
    mach: machNumber,
    tr: transition,
    sel: selection,
  };
  const CURVES = ["lift", "drag", "polar", "ratio", "moment"];
  function draw() {
    const figure = current.querySelector(".visual"),
      model = figure.dataset.model;
    const values = {
      hasChart: true,
      lf: state.section,
      setF: set("section", true),
      foils: stored.shown.map((id) => ({ id, name: byId[id].name })),
    };
    if (model.startsWith("c:")) polar(values, CURVES[+model.slice(2)]);
    else MODELS[model](values, current.id);
    window.KuttaView.render(figure, template, values);
  }
  function open(first) {
    const id = location.hash.slice(1),
      next = lessons.find((lesson) => lesson.id === id) || lessons[1];
    if (current && next === current) return;
    current = next;
    lessons.forEach((lesson) => {
      lesson.hidden = lesson !== next;
    });
    links.forEach((link) => {
      if (link.hash.slice(1) === next.id) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    draw();
    // Wide screens keep the topic list in view. Narrow ones go straight to the lesson.
    if (window.innerWidth > 860) window.scrollTo(0, 0);
    else if (!first || id) next.scrollIntoView();
  }
  // Lesson links change the address without the browser's own jump to the heading.
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (
      !link ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !lessons.some((lesson) => lesson.id === link.hash.slice(1))
    )
      return;
    event.preventDefault();
    if (link.hash !== location.hash) history.pushState(null, "", link.hash);
    open(false);
  });
  window.addEventListener("popstate", () => requestAnimationFrame(() => open(false)));
  open(true);
})();
