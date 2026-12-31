/* Landing page: animated scene, its section picker, the evidence chart and the example mission bar. */
(function () {
  "use strict";
  const { byId, ratio, minus, ANGLES } = window.Kutta,
    learn = window.KUTTA_LEARN,
    $ = (id) => document.getElementById(id);
  const box = document.querySelector(".scene"),
    canvas = box.querySelector("canvas"),
    buttons = [...$("strip").querySelectorAll("button")],
    toggle = $("scene-toggle");
  const at = learn.reynolds.indexOf(5e5),
    polars = learn.shown.map((id) => learn.polars[id][at]);
  let scene = null,
    paused = false;

  function show(index) {
    const section = byId[learn.shown[index]],
      polar = polars[index],
      best = polar.k[3];
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    $("scene-now").textContent =
      `${section.name}, t/c ${section.t.toFixed(1)}%, camber ${section.c.toFixed(1)}%`;
    $("kv-ld").textContent = ratio(polar, best).toFixed(0);
    $("kv-cl").textContent = polar.cl[polar.k[2]].toFixed(2);
    $("kv-cm").textContent = minus(polar.cm[ANGLES.indexOf(0)].toFixed(3));
    const series = learn.shown.map((id, i) => ({
      name: byId[id].name,
      on: i === index,
      color: i === index ? "#38C9F5" : "#4A4E5E",
      w: i === index ? 3 : 1.5,
      pts: ANGLES.map((angle, q) =>
        q > polars[i].k[2] || q < polars[i].k[0]
          ? [null, null]
          : [polars[i].cl[q], ratio(polars[i], q), angle],
      ),
    }));
    window.KuttaChart.draw($("scene-chart"), {
      title: "Predicted lift-to-drag ratio at Re 500k",
      xl: "Section lift coefficient cl",
      yl: "L/D",
      xs: "cl",
      ys: "L/D",
      xy: true,
      xd: 2,
      yd: 0,
      x0: 0,
      x1: 1.8,
      y0: 0,
      legend: false,
      marks: [{ x: polar.cl[best], y: ratio(polar, best), label: section.name, dy: -10 }],
      series: series.sort((a, b) => a.on - b.on),
    });
  }
  // The still picture stays when data saving is on or the canvas is unavailable.
  const saving = navigator.connection && navigator.connection.saveData;
  if (!saving) {
    canvas.style.display = "block";
    scene = window.KuttaScene.start(canvas, { onPick: show });
    if (scene) box.classList.add("scene-on");
    else canvas.style.display = "none";
  }
  toggle.hidden = !scene || matchMedia("(prefers-reduced-motion: reduce)").matches;
  toggle.addEventListener("click", () => {
    paused = !paused;
    scene.pause(paused);
    toggle.textContent = paused ? "Play motion" : "Pause motion";
  });
  buttons.forEach((button, index) =>
    button.addEventListener("click", () => {
      if (scene) scene.pick(index);
      else show(index);
    }),
  );
  show(0);

  const missions = [...document.querySelectorAll("[data-study]")];
  missions.forEach((button) =>
    button.addEventListener("click", () => {
      missions.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      $("mission").textContent = button.dataset.text;
      $("mission-open").href = "demos.html#" + button.dataset.study;
    }),
  );
})();
