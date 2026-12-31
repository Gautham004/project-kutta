/* Learn landing page: search, filters, and progress kept in this browser. */
(function () {
  "use strict";
  // Lessons used to be sections of this page. Old links keep working.
  const MOVED = {
    lift: "lift",
    alpha: "angle-of-attack",
    camber: "camber",
    thick: "thickness",
    chord: "airfoil-geometry",
    cp: "pressure-coefficient",
    cl: "lift-and-drag-coefficients",
    clcl: "aircraft-and-section",
    cd: "lift-and-drag-coefficients",
    ld: "lift-to-drag-ratio",
    cm: "pitching-moment",
    polar: "drag-polar",
    stall: "stall",
    re: "reynolds-number",
    mach: "mach-number",
    bl: "boundary-layer",
    sep: "flow-separation",
    lam: "laminar-turbulent-layers",
    trans: "transition",
    endurance: "airfoils-for-endurance",
    highlift: "high-lift",
    stability: "airfoils-for-stability",
    tradeoffs: "structural-trade-offs",
  };
  const moved = MOVED[location.hash.slice(1)];
  if (moved) {
    location.replace("learn/" + moved + ".html");
    return;
  }
  const store = window.KuttaProgress,
    byId = (id) => document.getElementById(id),
    sections = [...document.querySelectorAll(".category")],
    cards = [...document.querySelectorAll(".card")],
    total = new Set(cards.map((card) => card.dataset.lesson)).size;
  byId("finder").append(byId("finder-template").content.cloneNode(true));
  const plain = (text) =>
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ");
  const texts = new Map(
    cards.map((card) => [
      card,
      " " +
        plain(
          card.textContent +
            " " +
            card.dataset.search +
            " " +
            card.closest(".category").querySelector("h2").textContent,
        ),
    ]),
  );
  function filter() {
    const words = plain(byId("search").value).trim().split(" ").filter(Boolean),
      category = byId("category").value,
      level = byId("level").value,
      show = byId("show").value,
      done = store.done(),
      saved = store.saved(),
      filtered = words.length || category || level || show,
      seen = new Set();
    cards.forEach((card) => {
      const id = card.dataset.lesson,
        text = texts.get(card);
      card.hidden =
        !words.every((word) => text.includes(" " + word)) ||
        (category && card.closest(".category").id !== category) ||
        (level && card.dataset.level !== level) ||
        (show === "todo" && done.includes(id)) ||
        (show === "saved" && !saved.includes(id)) ||
        // A lesson listed in two categories is shown once in search results.
        (filtered && !category && seen.has(id));
      if (!card.hidden) seen.add(id);
    });
    sections.forEach((section) => {
      section.hidden = !section.querySelector(".card:not([hidden])");
    });
    byId("nothing").hidden = seen.size > 0;
    byId("count").textContent = filtered
      ? seen.size + (seen.size === 1 ? " lesson" : " lessons")
      : done.length + " of " + total + " lessons finished";
  }
  function progress() {
    const done = store.done(),
      saved = store.saved();
    cards.forEach((card) => {
      const facts = card.querySelector(".facts");
      facts.querySelectorAll("[data-mark]").forEach((mark) => mark.remove());
      const add = (text, name) => {
        const mark = document.createElement("span");
        mark.dataset.mark = name;
        mark.textContent = text;
        facts.append(mark);
      };
      if (done.includes(card.dataset.lesson)) add("Finished", "done");
      if (saved.includes(card.dataset.lesson)) add("Bookmarked", "saved");
    });
    sections.forEach((section) => {
      const ids = [...section.querySelectorAll(".card")].map((card) => card.dataset.lesson),
        count = ids.filter((id) => done.includes(id)).length;
      section.querySelector("[data-progress]").textContent = count + " of " + ids.length + " finished";
    });
    const last = store.last() && cards.find((card) => card.dataset.lesson === store.last()),
      resume = byId("resume");
    resume.hidden = !last;
    if (last) {
      resume.href = last.querySelector("a").getAttribute("href");
      resume.textContent = "Back to " + last.querySelector("h3").textContent;
    }
    byId("reset").hidden = !done.length && !saved.length;
    filter();
  }
  ["search", "category", "level", "show"].forEach((id) => byId(id).addEventListener("input", filter));
  byId("reset").addEventListener("click", () => {
    if (!window.confirm("Clear finished lessons and bookmarks from this browser?")) return;
    store.clear();
    progress();
    byId("search").focus();
  });
  // Coming back with the browser's Back button shows the newest progress.
  window.addEventListener("pageshow", (event) => event.persisted && location.reload());
  progress();
})();
