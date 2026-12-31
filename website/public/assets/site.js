/* Header behavior shared by every page: narrows after a short scroll and opens the small-screen menu. */
(function () {
  "use strict";
  const root = document.documentElement;
  root.classList.remove("no-js");
  const header = document.querySelector(".hd"),
    toggle = header.querySelector(".mb"),
    menu = header.querySelector(".mn");
  let frame = 0;
  const update = () => {
    frame = 0;
    const narrow = header.dataset.sc === "1";
    if (narrow ? window.scrollY < 8 : window.scrollY > 28) header.dataset.sc = narrow ? "0" : "1";
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!frame) frame = requestAnimationFrame(update);
    },
    { passive: true },
  );
  update();
  const show = (open) => {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    toggle.querySelector("path").setAttribute("d", open ? "M5 5L15 15M15 5L5 15" : "M3 6H17M3 10H17M3 14H17");
  };
  toggle.addEventListener("click", () => show(menu.hidden));
  menu.addEventListener("click", (event) => {
    if (event.target.closest("a")) show(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !header.contains(event.target)) show(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || menu.hidden) return;
    show(false);
    toggle.focus({ preventScroll: true });
  });
})();
