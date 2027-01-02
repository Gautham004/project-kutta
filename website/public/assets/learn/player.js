/* Learn animation player. A figure file calls KuttaFigure.define(name, definition); a lesson places
 * <figure class="fig" data-figure="name" data-params='{"key": value}'> with a still picture inside.
 *
 * definition = {
 *   ratio, narrow      height divided by width on wide and narrow screens
 *   model              "concept" (illustration) "analytic" (numbers follow a stated formula) or "stored" (saved predictions)
 *   note               one or two sentences on what the picture is based on
 *   legend(p)          [[color, meaning, "line" | "dash" | "dot" | "area"], ...]
 *   controls(p)        [{key, label, min, max, step, value, format} or {key, label, value, options: [[value, label], ...]}]
 *   init(p)            returns the animation state
 *   step(s, dt, p, v)  advances the state by dt seconds
 *   draw(g, s, p, v)   draws one frame; v = {w, h, narrow, t}
 *   readouts(p, s)     optional [[label, value], ...]
 *   still              seconds to run before the still picture and the reduced-motion frame
 * } */
(function () {
  "use strict";
  const registry = {},
    waiting = [],
    reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const element = (tag, attributes = {}, ...children) => {
    const node = document.createElement(tag);
    Object.entries(attributes).forEach(([key, value]) => {
      if (key === "class") node.className = value;
      else if (key in node && typeof value !== "string") node[key] = value;
      else node.setAttribute(key, value);
    });
    node.append(...children);
    return node;
  };
  const SPEEDS = [
    ["0.25", "¼× slow motion"],
    ["0.5", "½×"],
    ["1", "1×"],
    ["2", "2×"],
  ];

  function mount(host) {
    const definition = registry[host.dataset.figure];
    if (!definition) {
      if (!waiting.includes(host)) waiting.push(host);
      return;
    }
    if (host.player) return;
    const fixed = JSON.parse(host.dataset.params || "{}"),
      still = host.querySelector("img"),
      stage = host.querySelector(".stage"),
      canvas = element("canvas", { role: "img", "aria-label": still ? still.alt : "" }),
      g = canvas.getContext("2d");
    if (!g) return;
    const start = () => {
      const p = {};
      definition.controls({ ...fixed }).forEach((c) => {
        p[c.key] = c.value;
      });
      return { ...p, ...fixed };
    };
    let p = start(),
      state = null,
      time = 0,
      playing = false,
      visible = false,
      frame = 0,
      last = 0,
      rate = 1,
      sharpness = 2, // most canvas pixels per CSS pixel
      cost = 0, // recent time for one frame, in milliseconds
      lastReadout = 0;
    const view = { w: 0, h: 0, narrow: false, t: 0 },
      fields = [];

    const controls = element("div", { class: "fig-controls" }),
      readouts = element("dl", { class: "fig-readouts", "aria-live": "off" }),
      legend = element("ul", { class: "fig-legend" });
    const play = element("button", { type: "button", class: "q fig-play" }),
      reset = element("button", { type: "button", class: "q" }, "Reset"),
      speed = element(
        "select",
        { class: "f", "aria-label": "Playback speed" },
        ...SPEEDS.map(([value, label]) => element("option", { value }, label)),
      );
    speed.value = "1";
    const bar = element(
      "div",
      { class: "fig-bar" },
      play,
      reset,
      element("label", { class: "fig-speed" }, element("span", { class: "s" }, "Speed"), speed),
    );

    function buildControls() {
      controls.textContent = "";
      fields.length = 0;
      definition
        .controls(p)
        .filter((c) => !(c.key in fixed) || c.show)
        .forEach((c) => {
          if (c.options) {
            const buttons = c.options.map(([value, label]) => {
              const b = element(
                "button",
                { type: "button", class: "g", "aria-pressed": String(p[c.key] === value) },
                label,
              );
              b.addEventListener("click", () => {
                p[c.key] = value;
                buttons.forEach((other, i) =>
                  other.setAttribute("aria-pressed", String(c.options[i][0] === value)),
                );
                changed(c.key);
              });
              return b;
            });
            controls.append(
              element(
                "div",
                { class: "fig-field" },
                element("span", { id: `${host.id}-${c.key}` }, c.label),
                element(
                  "div",
                  { class: "seg", role: "group", "aria-labelledby": `${host.id}-${c.key}` },
                  ...buttons,
                ),
              ),
            );
          } else {
            const value = element("span", { class: "m" }),
              input = element("input", {
                type: "range",
                min: String(c.min),
                max: String(c.max),
                step: String(c.step),
              }),
              show = () => {
                const label = c.format ? c.format(p[c.key]) : String(p[c.key]);
                value.textContent = label;
                input.setAttribute("aria-valuetext", label);
              };
            input.value = p[c.key];
            show();
            input.addEventListener("input", () => {
              p[c.key] = +input.value;
              show();
              changed(c.key);
            });
            controls.append(
              element("label", { class: "fig-field" }, element("span", {}, c.label + ": ", value), input),
            );
          }
        });
      controls.hidden = !controls.children.length;
    }
    function changed(key) {
      if (definition.change) definition.change(state, p, key);
      showReadouts(true);
      showLegend();
      if (!playing) draw();
    }
    function showReadouts(now) {
      if (!definition.readouts || (!now && performance.now() - lastReadout < 200)) return;
      lastReadout = performance.now();
      const rows = definition.readouts(p, state) || [];
      while (readouts.children.length > rows.length) readouts.lastChild.remove();
      rows.forEach(([label, value], i) => {
        let row = readouts.children[i];
        if (!row)
          readouts.append(
            (row = element("div", {}, element("dt", { class: "s" }), element("dd", { class: "m" }))),
          );
        if (row.firstChild.textContent !== label) row.firstChild.textContent = label;
        if (row.lastChild.textContent !== value) row.lastChild.textContent = value;
      });
    }
    function showLegend() {
      const key = JSON.stringify(definition.legend(p));
      if (legend.dataset.key === key) return;
      legend.dataset.key = key;
      legend.textContent = "";
      definition.legend(p).forEach(([color, meaning, kind = "line"]) => {
        const mark = element("span", { class: "mark " + kind, "aria-hidden": "true" });
        mark.style.setProperty("--c", color);
        legend.append(element("li", {}, mark, meaning));
      });
    }
    function advance(seconds) {
      const steps = Math.max(1, Math.ceil(seconds / (1 / 30) - 1e-6));
      for (let i = 0; i < steps; i++) {
        time += seconds / steps;
        view.t = time;
        definition.step(state, seconds / steps, p, view);
      }
    }
    function draw() {
      if (!view.w || !state) return;
      const scale = canvas.width / view.w;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.globalAlpha = 1;
      g.fillStyle = window.KuttaDraw.COLOR.back;
      g.fillRect(0, 0, view.w, view.h);
      definition.draw(g, state, p, view);
    }
    function size() {
      const w = Math.round(stage.clientWidth);
      if (!w) return;
      view.narrow = w < 620;
      const h = Math.round(w * (view.narrow ? definition.narrow || 0.95 : definition.ratio || 0.52)),
        density = Math.min(sharpness, window.devicePixelRatio || 1);
      if (w === view.w && h === view.h && canvas.width === Math.round(w * density)) return;
      view.w = w;
      view.h = h;
      canvas.width = Math.round(w * density);
      canvas.height = Math.round(h * density);
      canvas.style.height = h + "px";
      draw();
    }
    // Steps are capped, so a slow computer slows the motion down instead of falling behind.
    function tick(now) {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const begun = performance.now();
      advance(dt * rate);
      draw();
      // On a slow device, a less sharp picture keeps the motion smooth.
      cost += 0.05 * (performance.now() - begun - cost);
      if (cost > 12 && sharpness > 1) {
        sharpness = Math.max(1, sharpness - 0.5);
        cost = 0;
        size();
      }
      showReadouts(false);
      schedule();
    }
    function schedule() {
      if (!frame && playing && visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    function resume() {
      if (!frame) last = performance.now();
      schedule();
    }
    function setPlaying(on) {
      playing = on;
      play.textContent = on ? "Pause" : "Play";
      play.setAttribute("aria-label", on ? "Pause animation" : "Play animation");
      if (on) resume();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }
    function restart() {
      p = start();
      time = 0;
      view.t = 0;
      state = definition.init(p, view);
      buildControls();
      showLegend();
      if (definition.warm || !playing) advance(playing ? definition.warm : definition.still || 4);
      draw();
      showReadouts(true);
    }

    stage.append(canvas);
    host.classList.add("live");
    play.addEventListener("click", () => setPlaying(!playing));
    reset.addEventListener("click", restart);
    speed.addEventListener("change", () => {
      rate = +speed.value;
    });
    stage.after(
      bar,
      controls,
      readouts,
      legend,
      element(
        "p",
        { class: "fig-note" },
        element(
          "strong",
          {},
          { analytic: "Calculated. ", stored: "Stored predictions. " }[definition.model] || "Illustration. ",
        ),
        typeof definition.note === "function" ? definition.note(p) : definition.note,
      ),
    );
    readouts.hidden = !definition.readouts;
    view.w = 0;
    size();
    setPlaying(!reduced.matches);
    restart();
    new ResizeObserver(size).observe(stage);
    new IntersectionObserver(
      (entries) => {
        visible = entries[entries.length - 1].isIntersecting;
        if (visible) resume();
      },
      { rootMargin: "40px" },
    ).observe(stage);
    document.addEventListener("visibilitychange", resume);
    reduced.addEventListener("change", () => setPlaying(!reduced.matches));
    // Used by the picture generator and the tests.
    host.player = {
      still(change) {
        setPlaying(false);
        Object.assign(p, change || {});
        state = definition.init(p, view);
        time = 0;
        advance(definition.still || 4);
        draw();
      },
      get running() {
        return !!frame;
      },
      get params() {
        return p;
      },
      get state() {
        return state;
      },
      advance,
      draw,
    };
  }
  window.KuttaFigure = {
    define(name, definition) {
      registry[name] = definition;
      waiting.splice(0).forEach(mount);
    },
    mountAll: () => document.querySelectorAll("[data-figure]").forEach(mount),
    names: registry,
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", window.KuttaFigure.mountAll);
  else window.KuttaFigure.mountAll();
})();
