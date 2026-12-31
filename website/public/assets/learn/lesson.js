/* Lesson pages: level of detail, knowledge check, progress, bookmarks and term pop-ups.
 * Progress and bookmarks stay in this browser (see store.js). */
(function () {
  "use strict";
  const page = document.querySelector("main[data-lesson]"),
    id = page.dataset.lesson,
    store = window.KuttaProgress;

  // Level of detail. The choice is remembered for the next lesson.
  const details = document.getElementById("engineering"),
    levels = [...page.querySelectorAll("button[data-level]")];
  function level(value, keep) {
    details.open = value === "engineering";
    levels.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.level === value)));
    if (keep) store.level(value);
  }
  levels.forEach((button) => button.addEventListener("click", () => level(button.dataset.level, true)));
  level(store.level());

  // Knowledge check. A right answer completes the lesson.
  const quiz = page.querySelector(".quiz"),
    why = quiz.querySelector(".why"),
    answers = [...quiz.querySelectorAll(".answer")],
    explanation = why.innerHTML;
  why.textContent = "";
  answers.forEach((button) =>
    button.addEventListener("click", () => {
      const right = button.dataset.right === "true";
      answers.forEach((other) => delete other.dataset.state);
      button.dataset.state = right ? "right" : "wrong";
      why.innerHTML = right
        ? "<strong>Right.</strong> " + explanation
        : "<strong>Not quite.</strong> Have another look at the animation, then try again.";
      if (right) {
        store.done(id, true);
        marks();
      }
    }),
  );

  const bookmark = page.querySelector("[data-bookmark]");
  const saved = () => {
    const on = store.saved().includes(id);
    bookmark.setAttribute("aria-pressed", String(on));
    bookmark.textContent = on ? "Bookmarked" : "Bookmark";
  };
  bookmark.addEventListener("click", () => {
    store.save(id, !store.saved().includes(id));
    saved();
  });
  saved();
  function marks() {
    const finished = store.done();
    page.querySelectorAll("aside a[data-lesson]").forEach((link) => {
      const on = finished.includes(link.dataset.lesson);
      link.classList.toggle("done", on);
      if (on && !link.querySelector(".sr"))
        link.insertAdjacentHTML("beforeend", '<span class="sr"> (finished)</span>');
    });
  }
  marks();
  store.visit(id);

  // Glossary terms open a small definition. Without a script they lead to the glossary page.
  const pop = document.createElement("div");
  pop.className = "pop p";
  pop.setAttribute("role", "dialog");
  pop.hidden = true;
  let opener = null;
  const close = (focus) => {
    if (pop.hidden) return;
    pop.hidden = true;
    if (focus && opener) opener.focus();
  };
  page.addEventListener("click", (event) => {
    const link = event.target.closest("a.term");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const entry = window.KUTTA_TERMS[link.hash.slice(1)];
    if (!entry) return;
    event.preventDefault();
    opener = link;
    pop.replaceChildren();
    const title = document.createElement("strong"),
      text = document.createElement("p"),
      button = document.createElement("button");
    title.textContent = entry[0];
    text.textContent = entry[1];
    button.type = "button";
    button.className = "x";
    button.textContent = "Close";
    button.addEventListener("click", () => close(true));
    pop.setAttribute("aria-label", entry[0]);
    pop.append(title, text, button);
    page.append(pop);
    pop.hidden = false;
    const at = link.getBoundingClientRect(),
      room = document.documentElement.clientWidth;
    pop.style.left = Math.max(12, Math.min(at.left, room - pop.offsetWidth - 12)) + window.scrollX + "px";
    pop.style.top = at.bottom + window.scrollY + 8 + "px";
    button.focus({ preventScroll: true });
  });
  document.addEventListener("keydown", (event) => event.key === "Escape" && close(true));
  document.addEventListener("pointerdown", (event) => {
    if (!pop.contains(event.target) && !event.target.closest("a.term")) close(false);
  });
})();
