/* Presentation only. No analysis, ranking, database, solver or network operations. */
"use strict";
document.documentElement.classList.remove("no-js");
const header = document.querySelector(".site-header");
const toggle = document.querySelector(".menu-toggle");
const navGroups = document.querySelectorAll(".nav-links, .nav-actions");
function setMenu(open) {
  if (!toggle) return;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "Close" : "Menu";
  navGroups.forEach(group => group.classList.toggle("expanded", open));
}
toggle?.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && toggle?.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    toggle.focus();
  }
});
navGroups.forEach(group => group.addEventListener("click", event => {
  if (event.target.closest("a")) setMenu(false);
}));
window.matchMedia("(min-width: 761px)").addEventListener("change", () => setMenu(false));
function updateHeader() {
  header?.classList.toggle("scrolled", window.scrollY > 12);
}
window.addEventListener("scroll", updateHeader, { passive: true });
updateHeader();

// Both example snapshots are embedded in the document. Links only select them.
const exampleLinks = [...document.querySelectorAll(".example-switch a")];
const examples = [...document.querySelectorAll(".example-panel")];
function showExample() {
  if (!examples.length) return;
  const id = examples.some(example => "#" + example.id === location.hash)
    ? location.hash.slice(1) : examples[0].id;
  examples.forEach(example => { example.hidden = example.id !== id; });
  exampleLinks.forEach(link => {
    if (link.hash === "#" + id) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
}
window.addEventListener("hashchange", showExample);
showExample();
