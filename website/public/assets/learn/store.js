/* Learning progress, kept only in this browser. This is the one script on the site that uses localStorage.
 * Everything still works for the length of a visit when storage is blocked or full. */
(function () {
  "use strict";
  const KEY = "kutta-learn-1",
    empty = { done: [], saved: [], level: "intuitive", last: null };
  let state = { ...empty };
  try {
    const found = JSON.parse(localStorage.getItem(KEY)) || {},
      list = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);
    state = {
      done: list(found.done),
      saved: list(found.saved),
      level: found.level === "engineering" ? "engineering" : "intuitive",
      last: typeof found.last === "string" ? found.last : null,
    };
  } catch {
    // Storage is unavailable or damaged. Start empty.
  }
  function write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Progress then lasts until the page closes.
    }
  }
  const toggle = (key) => (id, on) => {
    if (id !== undefined) {
      state[key] = state[key].filter((other) => other !== id).concat(on ? [id] : []);
      write();
    }
    return state[key];
  };
  window.KuttaProgress = {
    done: toggle("done"),
    saved: toggle("saved"),
    save: toggle("saved"),
    level(value) {
      if (value) {
        state.level = value;
        write();
      }
      return state.level;
    },
    last: () => state.last,
    visit(id) {
      state.last = id;
      write();
    },
    clear() {
      state = { ...empty };
      write();
    },
  };
})();
