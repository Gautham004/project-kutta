/* Read-only study viewer. Every number, rank and explanation comes from data/studies.js: output of the Kutta
 * ranking engine, frozen offline. This file selects, sorts, filters and formats stored values. It does not
 * predict, score or rank. */
(function () {
  "use strict";
  const K = window.Kutta,
    { byId, minus, reynolds, STYLES, ANGLES, meta } = K,
    STUDIES = window.KUTTA_STUDIES,
    TOPICS = window.KUTTA_TOPICS;
  const TABS = [
    ["overview", "Overview"],
    ["rankings", "Rankings"],
    ["performance", "Mission Performance"],
    ["trade", "Trade Space"],
    ["sensitivity", "Sensitivity"],
    ["excluded", "Excluded"],
  ];
  const TAIL = "Outside the accepted range";
  // Conditions with the same Reynolds and Mach number share one set of curves.
  STUDIES.forEach((study) =>
    Object.keys(study.polars).forEach((key) => {
      if (typeof study.polars[key] === "string") study.polars[key] = study.polars[study.polars[key]];
    }),
  );
  const host = document.getElementById("study"),
    template = document.getElementById("study-template"),
    drawer = document.getElementById("drawer"),
    drawerTemplate = document.getElementById("drawer-template");
  const switches = [...document.querySelectorAll("[data-study]")],
    wide = [...document.querySelectorAll(".study-static")];
  wide.forEach((section) => section.remove());
  host.hidden = false;
  const fresh = () => ({
    tab: "overview",
    selected: null,
    detail: false,
    view: "split",
    sort: "rank",
    query: "",
    filter: "",
    condition: "Cruise",
    reason: "",
    all: false,
    everyRow: false,
    long: false,
    axes: 0,
    sweep: 0,
    show: "rank",
  });
  const state = { study: "uav", width: 390, term: null, ...fresh() };
  const name = (id) => byId[id].name,
    fixed = (value, digits) => (value == null ? "–" : minus(value.toFixed(digits)));
  const set = (change) => {
    Object.assign(state, change);
    draw();
  };
  const keep = (change) => {
    set(change);
    remember();
  };
  let splitElement = null,
    detailElement = null,
    opener = null;

  /* The address keeps the study, tab and selection: #uav/rankings/naca4412. For the trade space the last part is the axis pair. */
  function remember() {
    const last = state.tab === "trade" ? state.axes : state.selected;
    const hash =
      "#" +
      [state.study, state.tab, last]
        .filter((part, i) => part != null && !(i === 1 && part === "overview" && last == null))
        .join("/");
    if (hash !== location.hash) history.replaceState(null, "", hash);
  }
  function read() {
    const [id, tab, last] = decodeURIComponent(location.hash.slice(1)).split("/");
    const study = STUDIES.find((item) => item.id === id) || STUDIES[0];
    const change = { ...fresh(), study: study.id };
    if (TABS.some((item) => item[0] === tab)) change.tab = tab;
    const condition = study.conditions.some((item) => item.n === "Cruise") ? "Cruise" : study.conditions[0].n;
    change.condition = condition;
    if (tab === "trade") change.axes = study.pareto[+last] ? +last : 0;
    else if (study.pass.concat(study.out).some((row) => row.id === last))
      Object.assign(change, { selected: last, detail: true });
    set(change);
  }
  const ask = (id) => (event) => {
    opener = event && event.currentTarget;
    set({ term: id });
    const close = drawer.querySelector("button");
    if (close) close.focus();
  };
  function closeTerm() {
    set({ term: null });
    if (opener && opener.isConnected) opener.focus();
  }
  const pick = (id) => {
    keep({ selected: id, detail: true });
    if (detailElement) detailElement.scrollTop = 0;
    if (window.innerWidth <= 860) document.getElementById("study").scrollIntoView();
  };
  const segments = (options, current, choose) =>
    options.map((option) => ({
      label: option[1],
      on: String(option[0] === current),
      set: () => choose(option[0]),
    }));

  const cruiseOf = (study) => study.conditions.find((item) => item.n === "Cruise") || study.conditions[0];
  function detailValues(study, row) {
    const section = byId[row.id],
      ranked = row.rank != null;
    const condition = study.conditions.find((item) => item.n === state.condition) || cruiseOf(study);
    const polar = study.polars[condition.n][row.id],
      point = row.pts[condition.n],
      charts = K.charts([{ name: section.name, ...STYLES[0], polar }], ask, null, TAIL);
    const X = (x) => 30 + 800 * x,
      Y = (y) => 142 - 800 * y;
    const [top, bottom] = K.surfaces(section, section.xt / 100),
      camber = section.xc == null ? null : K.surfaces(section, section.xc / 100);
    if (point) {
      const spots = {
        lift: [point.a, condition.cl],
        polar: [point.cd, condition.cl],
        ratio: [condition.cl, point.ld],
        moment: [point.a, point.cm],
      };
      Object.entries(spots).forEach(([key, [x, y]]) => {
        charts[key].marks = [
          { x, y, label: `${condition.n}, cl ${condition.cl.toFixed(2)}`, dy: key === "moment" ? -12 : 20 },
        ];
      });
    }
    const points = Object.values(row.pts).filter(Boolean),
      most = points.length ? Math.max(...points.map((p) => Math.abs(p.err))) : null,
      steepest = points.length ? Math.max(...points.map((p) => p.a)) : null;
    const state2 = (p) => (!p ? "No match" : p.ok ? "Met" : "Over a limit");
    return {
      name: section.name,
      line: ranked
        ? `Rank ${row.rank} of ${study.pass.length}, score ${row.score.toFixed(1)}`
        : "Excluded by the engine",
      ok: ranked,
      bad: !ranked,
      fails: row.fails || [],
      mini: K.path(section, 112, 4, 20),
      big: K.path(section, 800, 30, 142),
      cam: camber ? K.camberPath(section, 800, 30, 142) : "M0 0",
      tm: `M${X(section.xt / 100)} ${Y(top).toFixed(1)}V${Y(bottom).toFixed(1)}`,
      hasC: !!camber,
      ccx: camber && X(section.xc / 100),
      ccy: camber && Y((camber[0] + camber[1]) / 2).toFixed(1),
      tx: 30,
      tl: `t/c ${section.t.toFixed(1)}% at ${section.xt.toFixed(0)}% c`,
      cl: camber ? `camber ${section.c.toFixed(1)}% at ${section.xc.toFixed(0)}% c` : "symmetric",
      aria: `${section.name} profile, ${section.t.toFixed(1)}% thick, ${section.c.toFixed(1)}% camber`,
      kv: [
        ["Cruise L/D", fixed(row.ld, 0)],
        ["Cruise cd", fixed(row.cd, 5)],
        ["cm at cruise", fixed(row.cm, 3)],
        ["Largest angle used", steepest == null ? "–" : fixed(steepest, 1) + "°"],
        ["Maximum thickness", row.t.toFixed(1) + "% c"],
        ["Lowest confidence", row.conf == null ? "–" : row.conf.toFixed(1) + "%"],
        ["Largest cl mismatch", fixed(most, 4)],
      ].map(([k, v]) => ({ k, v })),
      why: row.why,
      trade: row.trade,
      poor: points.length
        ? "Section data only. Drag of the wing, trim, stall margin and structure are not assessed."
        : "",
      st: (row.strengths || []).map((t) => ({ t })),
      li: (row.limits || []).map((t) => ({ t })),
      score: ranked ? row.score.toFixed(1) : "",
      bars: ranked
        ? study.objectives.map((o) => {
            const [[low, high], score, points] = row.obj[o.k],
              from = fixed(low, o.digits),
              to = fixed(high, o.digits);
            return {
              n: o.n,
              u: `${fixed(o.bad, o.digits)} scores 0, ${fixed(o.good, o.digits)} scores 100`,
              rel: o.rel,
              v: from === to ? from : from + "–" + to,
              s: score.toFixed(0),
              pct: score + "%",
              c: score < 40 ? "#FFC76B" : "#38C9F5",
              w: o.weight.toFixed(0) + "%",
              p: points.toFixed(1),
              ask: ask(o.learn),
            };
          })
        : [],
      dirn: "Each preference is scored between two fixed reference values, so adding or removing a candidate does not change any other score. Values are the range over the mission phases. Scores are averaged with the phase weights.",
      hasCh: true,
      cs: segments(
        study.conditions.map((c) => [c.n, c.n]),
        condition.n,
        (n) => set({ condition: n }),
      ),
      cline: `${condition.v} m/s, Re ${reynolds(condition.re)}, M ${condition.mach.toFixed(2)}, target cl ${condition.cl.toFixed(2)} (${condition.src})`,
      charts: ["lift", "polar", "ratio", "moment"].map((key) => ({ s: charts[key] })),
      conds: study.conditions.map((c) => {
        const p = row.pts[c.n];
        return {
          n: c.n,
          re: reynolds(c.re),
          cl: c.cl.toFixed(2),
          a: p ? fixed(p.a, 1) + "°" : "–",
          cd: fixed(p && p.cd, 5),
          ld: fixed(p && p.ld, 0),
          cm: fixed(p && p.cm, 3),
          cf: p ? p.conf.toFixed(0) + "%" : "–",
          pt: p ? p.score.toFixed(0) : "–",
          z: state2(p),
          bg: p && p.ok ? "transparent" : "#3F2F14",
        };
      }),
      prov: `Geometry: ${meta.geometry}. Coefficients: ${meta.solver.name} ${meta.solver.version}, “${meta.solver.model}” model, through the Kutta engine adapter v${meta.solver.adapter_version}. Ranking: ${meta.ranking}. ${study.transition}.`,
      confT: `${row.conf == null ? "No prediction was made." : row.conf.toFixed(1) + "% at the least certain mission condition."} It tells how likely XFOIL is to converge there. It is not an error estimate.`,
      meas: study.measured,
    };
  }

  function overview(study, rs) {
    const leader = study.pass[0],
      S = study.sensitivity;
    rs.short = study.pass.slice(0, 3).map((row) => {
      const [low, high, outs, cases] = row.range;
      return {
        rank: row.rank,
        name: name(row.id),
        d: K.path(byId[row.id], 330, 5, 58),
        score: row.score.toFixed(1),
        ld: row.ld.toFixed(0),
        am: fixed(row.amax, 1),
        tc: row.t.toFixed(1),
        best: `Scores best on ${row.best.toLowerCase()}.${row.tie ? " Near tie with first place." : ""}`,
        sens: `Ranks ${low === high ? low : low + " to " + high} across ${cases} sensitivity cases${outs ? `, excluded in ${outs}` : ""}.`,
        pick: () => {
          keep({ tab: "rankings" });
          pick(row.id);
        },
      };
    });
    const has = (row, ...codes) => row.fails.some((f) => codes.includes(f.code)),
      matched =
        study.count - study.geometryExcluded - study.out.filter((row) => has(row, "lift", "confidence")).length;
    rs.disc = [
      [study.count, "Start from the candidates", "NACA four-digit sections in this study"],
      [
        study.count - study.geometryExcluded,
        "Check the geometry",
        study.geometryExcluded + " are thinner than the limit",
      ],
      [matched, "Match the lift", "reach every target cl with accepted predictions"],
      [study.pass.length, "Apply the limits", "stay within the angle limit in every phase"],
      [study.pass.length, "Score and rank", "ordered by the study’s preferences"],
    ].map(([v, n, d]) => ({ v, n, d }));
    rs.drive = study.drive.map((item) => ({ n: item.n, pct: item.pct + "%", ask: ask(item.learn) }));
    const errors = study.pass.flatMap((row) => Object.values(row.pts).map((p) => Math.abs(p.err)));
    rs.rel = [
      [
        Math.min(...study.pass.map((row) => row.conf)).toFixed(1) + "%",
        "Lowest solver confidence",
        "among ranked sections. At least 90% is required.",
      ],
      [
        (study.flagged.low_reynolds || 0) + "%",
        "Low-Reynolds warning",
        "share of the phase weight where laminar separation can spoil predictions",
      ],
      [
        (study.flagged.outside_published_accuracy_conditions || 0) + "%",
        "Outside published accuracy tests",
        "share of the phase weight that NeuralFoil’s own comparison with XFOIL does not cover",
      ],
      [
        Math.max(...errors).toFixed(4),
        "Largest cl mismatch",
        "numerical tolerance of the lift matching, not a prediction error",
      ],
    ].map(([v, n, d]) => ({ v, n, d }));
    rs.meas = study.measured;
    rs.req = study.conditions.map((c) => ({
      n: c.n,
      v: c.v,
      re: reynolds(c.re),
      mach: c.mach.toFixed(2),
      cl: c.cl.toFixed(2),
      w: +c.weight.toFixed(1) + "%",
    }));
    const [from, to, step] = study.limits.search;
    rs.lim = [
      ["≥ " + study.limits.tmin.toFixed(0) + "% c", "maximum thickness"],
      ["≤ " + study.limits.angle + "°", "angle of attack at each target cl"],
      ["≥ " + study.limits.confidence + "%", "solver confidence up to the target"],
      [minus(from) + "° to " + to + "°", `angles searched, every ${step}°`],
    ].map(([v, n]) => ({ v, n }));
    rs.bounds = study.objectives.map((o) => ({
      t: `${o.n}, weight ${o.weight.toFixed(0)}%. ${o.unit}: ${fixed(o.bad, o.digits)} scores 0 and ${fixed(o.good, o.digits)} scores 100.`,
    }));
    rs.caveats = study.engine.limitations.map((t) => ({ t }));
    rs.fm = `assets/studies/${study.id}-mission.json`;
    rs.fp = `assets/studies/${study.id}-policy.json`;
    rs.cmd = `kutta rank evaluate ${study.id}-mission.json ${study.id}-policy.json \\\n  --naca ${[...new Set(study.pass.concat(study.out).map((row) => row.id.replace("naca", "")))].sort().join(" ").replace(/((?:\d{4} ){14})/g, "$1\\\n  ")}`;
    const ties = study.pass.filter((row) => row.tie).map((row) => name(row.id));
    rs.tieT = ties.length
      ? `${ties.join(", ")} ${ties.length > 1 ? "are" : "is"} within ${study.tie} points of first place. That is a chosen threshold, not a measured uncertainty.`
      : `No section is within ${study.tie} points of first place, the near-tie threshold.`;
    const out = S.lost.filter((item) => item[1] == null).length;
    rs.sensT = S.lost.length
      ? `${name(leader.id)} loses first place in ${S.lost.length} of ${S.cases.length} sensitivity cases${out ? `, and is excluded in ${out} of them` : ""}.`
      : `${name(leader.id)} keeps first place in every sensitivity case.`;
  }

  function rankings(study, rs, selected) {
    const columns = [
      ["rank", "Score", "", (r) => r.rank],
      ["t", "t/c, %", "r", (r) => -r.t],
      ["ld", "Cruise L/D", "r", (r) => -r.ld],
      ["am", "largest α", "r", (r) => r.amax],
      ["cm", "cm cruise", "r", (r) => Math.abs(r.cm)],
      ["conf", "Convergence", "r", (r) => -r.conf],
    ];
    const order = columns.find((column) => column[0] === state.sort)[3],
      plain = (text) => text.toLowerCase().replace(/[\s-]/g, "");
    const filters = {
      "": () => true,
      tie: (r) => r.tie || r.rank === 1,
      firm: (r) => r.range[2] <= 1,
      conf: (r) => r.conf >= 95,
    };
    const rows = study.pass
      .filter((r) => plain(name(r.id)).includes(plain(state.query)) && filters[state.filter](r))
      .sort((a, b) => order(a) - order(b) || a.rank - b.rank);
    const common = (r) => ({
      rank: r.rank,
      name: name(r.id),
      score: r.score.toFixed(1),
      pct: r.score.toFixed(0) + "%",
      ld: r.ld.toFixed(0),
      am: fixed(r.amax, 1) + "°",
      cm: fixed(r.cm, 3),
      conf: r.conf.toFixed(0) + "%",
      tie: r.tie,
      tieT: "Near tie with first",
      on: String(r.id === selected.id),
    });
    Object.assign(rs, {
      split: state.view === "split",
      tableV: state.view !== "split",
      vws: segments(
        [
          ["split", "Split view"],
          ["table", "Full table"],
        ],
        state.view,
        (view) => set({ view }),
      ),
      tie: study.tie,
      rq: state.query,
      setRq: (e) => set({ query: e.target.value }),
      rf: state.filter,
      setRf: (e) => set({ filter: e.target.value }),
      sort: state.sort,
      setSort: (e) => set({ sort: e.target.value }),
      clearF: () => set({ query: "", filter: "" }),
      noList: !rows.length,
      sorts: [
        ["rank", "Sort by rank"],
        ["ld", "Sort by cruise L/D"],
        ["am", "Sort by smallest angle"],
        ["cm", "Sort by smallest |cm|"],
        ["t", "Sort by thickness"],
        ["conf", "Sort by confidence"],
      ].map(([k, n]) => ({ k, n })),
      rfs: [
        ["", "All eligible"],
        ["tie", "Near ties with first"],
        ["firm", "Excluded in one case at most"],
        ["conf", "Confidence 95% or more"],
      ].map(([k, n]) => ({ k, n })),
      shown:
        rows.length === study.pass.length
          ? rows.length + " eligible"
          : `${rows.length} of ${study.pass.length} shown`,
      lw: state.width,
      cols: state.width + "px 12px minmax(0, 1fr)",
      dvd: state.detail ? "1" : "0",
      backList: () => set({ detail: false }),
      spRef: (el) => {
        splitElement = el;
      },
      detRef: (el) => {
        detailElement = el;
      },
      grab,
      gripKey: (e) => {
        const step = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0;
        if (step) {
          e.preventDefault();
          set({ width: Math.min(620, Math.max(300, state.width + step)) });
        }
      },
      list: rows.map((r) => ({
        ...common(r),
        d: K.path(byId[r.id], 112, 4, 21),
        d1: r.id === selected.id ? "1" : "0",
        al: `${name(r.id)}, rank ${r.rank}, score ${r.score.toFixed(1)}`,
        pick: () => pick(r.id),
      })),
      heads: columns.map(([k, l, cls]) => ({
        l,
        cls,
        as: state.sort === k ? "descending" : "none",
        line: state.sort === k ? "#FF3695" : "transparent",
        sort: () => set({ sort: k }),
      })),
      rows: rows.slice(0, state.everyRow ? undefined : 12).map((r) => ({
        ...common(r),
        d: K.path(byId[r.id], 112, 4, 20),
        t: r.t.toFixed(1),
        range: r.range[0] + "–" + (r.range[2] ? "out" : r.range[1]),
        rbg: r.range[2] || r.range[1] - r.rank >= 3 ? "#3F2F14" : "transparent",
        bg: r.id === selected.id ? "#33202E" : "transparent",
        pick: () => {
          set({ view: "split" });
          pick(r.id);
        },
      })),
      togAll: () => set({ everyRow: !state.everyRow }),
      allLabel:
        rows.length <= 12
          ? "Choose a row to open its details beside the list"
          : state.everyRow
            ? "Show 12"
            : "Show all " + rows.length,
    });
  }
  function grab(event) {
    const from = event.clientX,
      width = state.width,
      limit = Math.max(300, Math.min(620, splitElement.clientWidth - 420));
    const move = (e) => set({ width: Math.round(Math.min(limit, Math.max(300, width + e.clientX - from))) });
    const stop = () =>
      ["pointermove", "pointerup", "pointercancel"].forEach((type) =>
        window.removeEventListener(type, type === "pointermove" ? move : stop),
      );
    event.preventDefault();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function performance(study, rs, selected) {
    const q = study.conditions.find((c) => c.n === state.condition) || cruiseOf(study),
      rows = study.pass.slice().sort((a, b) => b.pts[q.n].ld - a.pts[q.n].ld),
      best = rows[0].pts[q.n].ld;
    const top = study.pass.slice(0, 3).concat(selected.rank > 3 ? [selected] : []),
      polar = (row) => study.polars[q.n][row.id];
    rs.pconds = segments(
      study.conditions.map((c) => [c.n, c.n]),
      q.n,
      (n) => set({ condition: n }),
    );
    rs.pline = `${q.v} m/s, Re ${reynolds(q.re)}, M ${q.mach.toFixed(2)}, cl ${q.cl.toFixed(2)} (${q.src})`;
    rs.ptitle = "Performance at " + q.n.toLowerCase();
    const shown = state.all ? rows : rows.slice(0, 10).concat(rows.indexOf(selected) >= 10 ? [selected] : []);
    rs.prows = shown.map((row) => {
      const p = row.pts[q.n],
        bg = row === selected ? "#33202E" : "transparent";
      return {
        bg,
        rank: row.rank,
        name: name(row.id),
        a: fixed(p.a, 1) + "°",
        cd: p.cd.toFixed(5),
        ld: p.ld.toFixed(0),
        pct: ((100 * p.ld) / best).toFixed(0) + "%",
        cm: fixed(p.cm, 3),
        pt: p.score.toFixed(0),
        cf: p.conf.toFixed(1) + "%",
        pick: () => keep({ selected: row.id }),
      };
    });
    rs.more = rows.length > 10;
    rs.togPerf = () => set({ all: !state.all });
    rs.perfL = state.all ? "Show the best 10" : "Show all " + rows.length;
    const n = study.conditions.length;
    rs.pc1 = {
      title: "L/D across the mission",
      xl: "Condition: " + study.conditions.map((c, i) => i + 1 + " " + c.n.toLowerCase()).join(", "),
      yl: "L/D",
      xs: "Condition",
      ys: "L/D",
      xd: 0,
      yd: 0,
      y0: 0,
      x0: 0.8,
      x1: n + 0.2,
      xn: n,
      step: true,
      markers: true,
      learn: ask("ld"),
      series: top.map((row, i) => ({
        ...STYLES[i],
        name: name(row.id),
        pts: study.conditions.map((c, j) => [j + 1, row.pts[c.n].ld]),
      })),
    };
    rs.pc2 = {
      title: "Drag polars at " + q.n.toLowerCase(),
      xl: "Section drag coefficient cd",
      yl: "Section lift coefficient cl",
      xs: "cd",
      ys: "cl",
      xd: 4,
      yd: 2,
      xy: true,
      x0: 0,
      x1: 0.04,
      xn: 4,
      learn: ask("polar"),
      tail: TAIL,
      series: top.map((row, i) => {
        const z = polar(row);
        return {
          ...STYLES[i],
          name: name(row.id),
          cut: z.k[2],
          pts: ANGLES.map((a, k) => [z.cd[k], z.cl[k], a]),
        };
      }),
      marks: [{ x: top[0].pts[q.n].cd, y: q.cl, label: "target cl " + q.cl.toFixed(2), dy: 18 }],
    };
  }

  function trade(study, selected) {
    const pair = study.pareto[state.axes],
      leaders = study.pass.slice(0, 3).map((row) => row.id),
      unit = (text) => text.replace(/, [^,]*$/, "");
    const label = (axis) => `${axis.n} (${axis.dir === "max" ? "higher" : "lower"} is better)`,
      rank = Object.fromEntries(study.pass.map((row) => [row.id, row.rank]));
    const dots = pair.pts
      .map(([id, x, y, ok, front]) => ({
        x,
        y,
        id,
        name: name(id),
        order: ok + front + (id === selected.id ? 3 : 0),
        note: ok ? `Rank ${rank[id]}${front ? ", Pareto-optimal" : ""}` : "Excluded",
        r: id === selected.id ? 8 : front ? 6.5 : 5,
        shape: front ? "di" : "",
        fill: !ok ? "#15161C" : leaders.includes(id) ? "#FF3695" : front ? "#A08BFF" : "#2E86A3",
        stroke: ok || id === selected.id ? "#ECEEF4" : "#62677A",
        sw: id === selected.id ? 3 : front ? 1.6 : 1,
      }))
      .sort((a, b) => a.order - b.order);
    const at = Object.fromEntries(pair.pts.map((point) => [point[0], point])),
      circle = "M9 4a5 5 0 1 0 .01 0Z",
      diamond = "M9 1.5L16.5 9L9 16.5L1.5 9Z",
      count = pair.front.length;
    return {
      i: String(state.axes),
      set: (e) => keep({ axes: +e.target.value }),
      pairs: study.pareto.map((p, k) => ({ k: String(k), n: p.y.n + " against " + p.x.n })),
      spec: {
        title: pair.x.n + " and " + pair.y.n,
        xl: label(pair.x),
        yl: pair.y.n,
        xs: unit(pair.x.n),
        ys: unit(pair.y.n),
        xd: pair.x.d,
        yd: pair.y.d,
        learn: ask("pareto"),
        dots,
        front: pair.front.map((id) => at[id].slice(1, 3)),
        onPick: (id) => set({ selected: id }),
      },
      key: [
        [circle, "#2E86A3", "#ECEEF4", 1, "Eligible"],
        [circle, "#15161C", "#62677A", 1, "Excluded"],
        [diamond, "#A08BFF", "#ECEEF4", 1.5, "Pareto-optimal"],
        [circle, "#FF3695", "#ECEEF4", 1, "Top three (pink)"],
      ].map(([d, f, s, w, t]) => ({ d, f, s, w, t })),
      text: `${count} of ${study.pass.length} eligible sections cannot be beaten on both axes at once. Choosing between them is a judgment about which quality matters more. The dashed line only joins the points. This comparison is drawn from the engine’s results. It is not part of the score.`,
      miss: pair.missing ? pair.missing + " sections have no matched prediction for these axes and are not drawn." : "",
      list: pair.front.map((id) => ({
        name: name(id),
        v: fixed(at[id][1], pair.x.d) + " / " + fixed(at[id][2], pair.y.d),
        on: String(id === selected.id),
        bg: id === selected.id ? "#33202E" : "transparent",
        pick: () => set({ selected: id }),
      })),
    };
  }

  function sensitivity(study, selected) {
    const S = study.sensitivity,
      sweep = study.sweeps[state.sweep],
      ranked = state.show === "rank",
      good = sweep.pts.filter((p) => p.ok),
      value = (x) => minus(x.toFixed(sweep.d));
    const cell = (row, c) => {
      const rank = c.rank[row.id];
      if (!rank) return { v: "out", bg: "#3A3D4A", t: "Excluded: " + c.l };
      const move = rank - row.rank;
      return {
        v: String(rank),
        t: `${c.l}: rank ${rank}, score ${c.score[row.id].toFixed(1)} (study ${row.score.toFixed(1)})`,
        bg:
          move >= 5
            ? "#8A5A14"
            : move >= 2
              ? "#4A3819"
              : move <= -5
                ? "#1A7391"
                : move <= -2
                  ? "#173F4F"
                  : "#15161C",
      };
    };
    const best = {};
    good.forEach((p) =>
      Object.entries(p.rank).forEach(([id, rank]) => {
        best[id] = Math.min(best[id] || 99, rank);
      }),
    );
    const ids = [
        ...new Set(
          study.pass
            .slice(0, 5)
            .map((row) => row.id)
            .concat(Object.keys(best).filter((id) => best[id] === 1)),
        ),
      ].slice(0, 8),
      lines = STYLES.concat([
        { color: "#8A90A6", dash: "", w: 2 },
        { color: "#7FDDF9", dash: "6 3", w: 2 },
        { color: "#FF9BCB", dash: "", w: 1.6 },
      ]);
    const most = Math.max(...ids.map((id) => Math.max(...good.map((p) => p.rank[id] || 0)))),
      leader = study.pass[0].id,
      a = good[0],
      b = good[good.length - 1],
      place = (p) => (p.rank[leader] ? "rank " + p.rank[leader] : "excluded");
    const first = good.map((p) => Object.keys(p.rank).find((id) => p.rank[id] === 1)),
      changes = good.flatMap((p, i) =>
        i && first[i] !== first[i - 1]
          ? [`${first[i] ? name(first[i]) : "no section"} from ${value(p.x)}`]
          : [],
      );
    return {
      steady: S.steady.length
        ? S.steady.map(([id, share]) => `${name(id)} (${share}% of cases in the top five)`).join(", ") + "."
        : "No section stays in the top five in at least 80% of cases.",
      touchy: S.touchy.length
        ? S.touchy.map(([id, from, to, label]) => ({
            t: `${name(id)}: ${from} → ${to || "excluded"} in the case “${label}”.`,
          }))
        : [{ t: "None of the top ten falls five places or more." }],
      cols: S.cases.map((c) => ({ s: c.s, l: c.l })),
      tw: 210 + S.cases.length * 50 + "px",
      cap: `The first ${S.cases.filter((c) => c.g === "w").length} columns double that one objective’s weight. Point at a cell for the score.`,
      rows: study.pass.map((row) => ({
        bg: row === selected ? "#33202E" : "transparent",
        name: name(row.id),
        base: row.rank,
        pick: () => keep({ selected: row.id }),
        cells: S.cases.map((c) => cell(row, c)),
      })),
      key: [
        ["#1A7391", "Up 5 or more"],
        ["#173F4F", "Up 2 to 4"],
        ["#15161C", "Within 1"],
        ["#4A3819", "Down 2 to 4"],
        ["#8A5A14", "Down 5 or more"],
        ["#3A3D4A", "Excluded"],
      ].map(([c, t]) => ({ c, t })),
      sw: String(state.sweep),
      setSw: (e) => set({ sweep: +e.target.value }),
      sws: study.sweeps.map((s, k) => ({ k: String(k), n: s.n })),
      swy: state.show,
      setSwy: (e) => set({ show: e.target.value }),
      chart: {
        title: ranked ? "Ranking change" : "Score change",
        xl: sweep.n,
        yl: ranked ? "Rank, 1 at the top" : "Overall suitability score",
        xs: "",
        ys: ranked ? "rank" : "score",
        xd: sweep.d,
        yd: ranked ? 0 : 1,
        flipY: ranked,
        y0: ranked ? 0.4 : undefined,
        y1: ranked ? most + 0.6 : undefined,
        yn: ranked ? Math.min(8, most) : 5,
        step: ranked,
        ends: true,
        mr: 100,
        markers: true,
        legend: false,
        series: ids.map((id, i) => ({
          ...lines[i],
          name: name(id),
          pts: sweep.pts.map((p) => [p.x, (p.ok && p[state.show][id]) || null]),
        })),
      },
      swt: `${name(leader)} goes from ${place(a)} at ${value(a.x)} to ${place(b)} at ${value(b.x)}. ${changes.length ? `First place changes ${changes.length > 1 ? changes.length + " times" : "once"}: ${changes.join(", ")}.` : "First place does not change."}`,
      swn: sweep.now == null ? "No value is set in this study." : `The study value is ${value(sweep.now)}.`,
    };
  }

  function excluded(study, rs) {
    const names = {
        lift: "Lift capability",
        thickness: "Thickness",
        angle: "Angle-of-attack limit",
        confidence: "Solver confidence",
      },
      counts = {};
    study.out.forEach((row) =>
      new Set(row.fails.map((f) => f.code)).forEach((code) => {
        counts[code] = (counts[code] || 0) + 1;
      }),
    );
    const rows = study.out.filter((row) => !state.reason || row.fails.some((f) => f.code === state.reason));
    Object.assign(rs, {
      exf: state.reason,
      setExf: (e) => set({ reason: e.target.value }),
      exfs: Object.keys(counts).map((k) => ({ k, n: `${names[k] || k} (${counts[k]})` })),
      exT: `${rows.length} of ${study.out.length} excluded sections shown.`,
      outs: rows.map((row) => ({ n: name(row.id), d: K.path(byId[row.id], 112, 4, 20), why: row.fails })),
    });
  }

  function values() {
    const study = STUDIES.find((item) => item.id === state.study),
      cruise = cruiseOf(study),
      craft = study.aircraft,
      tab = (k) => () => keep({ tab: k });
    const selected = study.pass.concat(study.out).find((row) => row.id === state.selected) || study.pass[0],
      ranked = selected.rank != null ? selected : study.pass[0],
      [first, second] = study.pass;
    const rs = {
      name: study.title,
      lead: `${name(first.id)} ranks first, ${(first.score - second.score).toFixed(1)} points ahead of ${name(second.id)}.`,
      brief: true,
      briefT: `${cruise.v} m/s, Re ${reynolds(cruise.re)}, M ${cruise.mach.toFixed(2)}, cl ${cruise.cl.toFixed(2)}. ${study.pass.length} of ${study.count} are eligible.`,
      long: state.long,
      sumL: state.long ? "Hide conditions and method" : "Conditions and method",
      togSum: () => set({ long: !state.long }),
      notes: study.notes.map((t) => ({ t })),
      sum: [
        [
          "Aircraft",
          `${craft.mass.toLocaleString("en-US")} kg, ${craft.span} m span\n${craft.area} m² wing area`,
        ],
        [
          "Cruise condition",
          `${cruise.v} m/s at ${craft.altitude} m\nRe ${reynolds(cruise.re)}, M ${cruise.mach.toFixed(2)}`,
        ],
        [
          "Cruise lift",
          `Aircraft CL ${cruise.CL.toFixed(2)}\nSection cl ${cruise.cl.toFixed(2)}, ${cruise.src}`,
        ],
        [
          "Limits",
          `Thickness at least ${study.limits.tmin.toFixed(0)}%\nAngle at most ${study.limits.angle}°\nConfidence at least ${study.limits.confidence}%`,
        ],
        [
          "Method",
          `${meta.solver.name} ${meta.solver.version}, precomputed\n${study.transition}\nFixed scoring bounds`,
        ],
      ].map(([k, v]) => ({ k, v })),
      tabs: TABS.map(([k, label], i) => ({
        id: "tab-" + k,
        label: k === "excluded" ? `${label} (${study.out.length})` : label,
        on: String(state.tab === k),
        tab: state.tab === k ? "0" : "-1",
        set: tab(k),
        index: i,
      })),
      t: { [state.tab]: true },
      toSens: tab("sensitivity"),
      toTrade: tab("trade"),
      toDet: tab("rankings"),
      strip: state.tab !== "rankings" && state.tab !== "excluded",
    };
    const result = {
      rs,
      su: detailValues(study, selected),
      pf: {},
      sn: {},
      ask: { conf: ask("conf"), method: ask("method"), pareto: ask("pareto"), tie: ask("tie") },
    };
    if (state.tab === "overview") overview(study, rs);
    if (state.tab === "rankings") rankings(study, rs, selected);
    if (state.tab === "performance") performance(study, rs, ranked);
    if (state.tab === "trade") result.pf = trade(study, selected);
    if (state.tab === "sensitivity") result.sn = sensitivity(study, ranked);
    if (state.tab === "excluded") excluded(study, rs);
    return result;
  }
  function draw() {
    window.KuttaView.render(host, template, values());
    switches.forEach((link) => link.setAttribute("aria-pressed", String(link.dataset.study === state.study)));
    const topic = TOPICS.topics.find((t) => t.id === state.term),
      term = topic || TOPICS.terms.find((t) => t.id === state.term);
    window.KuttaView.render(drawer, drawerTemplate, {
      on: !!term,
      term,
      lesson: !!topic,
      link: topic && "learn/" + topic.page + ".html",
      close: closeTerm,
    });
  }

  switches.forEach((button) =>
    button.addEventListener("click", () => keep({ ...fresh(), study: button.dataset.study, term: null })),
  );
  host.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step || event.target.getAttribute("role") !== "tab") return;
    const next =
      TABS[(TABS.findIndex((item) => item[0] === state.tab) + step + TABS.length) % TABS.length][0];
    keep({ tab: next });
    document.getElementById("tab-" + next).focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.term) closeTerm();
  });
  window.addEventListener("hashchange", read);
  read();
})();
