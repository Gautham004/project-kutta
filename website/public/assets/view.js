/* A small template renderer for the interactive parts of the site. Presentation only.
 *
 * Markup lives in <template> elements, close to the original design. Inside them:
 *   {{ path }}                         text or attribute value looked up in the current values
 *   <template data-if="path">          rendered when the value is truthy
 *   <template data-for="item in path"> repeated for each entry
 *   data-on-click / -input / -...      event handler looked up in the values
 *   data-ref="path"                    function called with the created element
 *   data-chart="path"                  chart drawn from a specification
 * Paths are plain lookups. No expression is evaluated.
 */
(function () {
  "use strict";
  const HOLE = /\{\{\s*([\w.]+)\s*\}\}/g;
  const lookup = (scope, path) =>
    path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), scope);
  const WHOLE = /^\{\{\s*([\w.]+)\s*\}\}$/;
  function fill(text, scope) {
    return text.replace(HOLE, (_, path) => {
      const value = lookup(scope, path);
      return value == null ? "" : value;
    });
  }
  const children = (node) => (node.content || node).childNodes;

  function build(nodes, scope, out) {
    nodes.forEach((node) => {
      if (node.nodeType === 3) {
        if (!node.data.trim() && node.data.includes("\n")) return;
        out.push({ source: node, text: fill(node.data, scope) });
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.localName === "template") {
        const repeat = node.getAttribute("data-for");
        if (repeat) {
          const [name, path] = repeat.split(" in ");
          (lookup(scope, path) || []).forEach((item) =>
            build(children(node), Object.assign(Object.create(scope), { [name]: item }), out),
          );
        } else if (lookup(scope, node.getAttribute("data-if"))) build(children(node), scope, out);
        return;
      }
      const item = { source: node, attributes: {}, events: {}, children: [] };
      for (const { name, value } of node.attributes) {
        if (name.startsWith("data-on-")) item.events[name.slice(8)] = lookup(scope, value);
        else if (name === "data-ref") item.ref = lookup(scope, value);
        else if (name === "data-chart") item.chart = lookup(scope, value);
        else {
          const whole = WHOLE.exec(value); // a lone lookup keeps its type, so false can remove an attribute
          item.attributes[name] = whole ? lookup(scope, whole[1]) : fill(value, scope);
        }
      }
      build(node.childNodes, scope, item.children);
      out.push(item);
    });
    return out;
  }

  function create(item) {
    if (item.text !== undefined) return document.createTextNode(item.text);
    const element = document.createElementNS(item.source.namespaceURI, item.source.localName);
    element.kutta = { events: {}, attributes: {} };
    return element;
  }
  function update(element, item) {
    if (item.text !== undefined) {
      if (element.data !== item.text) element.data = item.text;
      return;
    }
    const memory = element.kutta;
    patch(element, item.children);
    Object.entries(item.attributes).forEach(([name, value]) => {
      if (name === "checked") element.checked = !!value;
      else if (name === "value" && "value" in element) {
        if (element.value !== String(value)) element.value = value;
        if (element.localName === "option") element.setAttribute("value", value);
      } else if (memory.attributes[name] !== value) {
        if (value == null || value === false) element.removeAttribute(name);
        else element.setAttribute(name, value);
      }
    });
    memory.attributes = item.attributes;
    Object.entries(item.events).forEach(([name, handler]) => {
      if (!(name in memory.events))
        element.addEventListener(name, (event) => memory.events[name] && memory.events[name](event));
      memory.events[name] = handler;
    });
    if (item.ref && memory.ref !== item.ref) (memory.ref = item.ref)(element);
    if ("chart" in item) window.KuttaChart.draw(element, item.chart);
  }
  function patch(parent, items) {
    const old = new Map();
    (parent.kuttaNodes || []).forEach(({ source, node }) =>
      old.has(source) ? old.get(source).push(node) : old.set(source, [node]),
    );
    const next = items.map((item) => {
      const reuse = old.get(item.source);
      const node = reuse && reuse.length ? reuse.shift() : create(item);
      return { source: item.source, node, item };
    });
    old.forEach((nodes) => nodes.forEach((node) => node.remove()));
    let previous = null;
    next.forEach(({ node }) => {
      const place = previous ? previous.nextSibling : parent.firstChild;
      if (node !== place) parent.insertBefore(node, place);
      previous = node;
    });
    parent.kuttaNodes = next.map(({ source, node }) => ({ source, node }));
    next.forEach(({ node, item }) => update(node, item));
  }

  window.KuttaView = {
    template(html) {
      const element = document.createElement("template");
      element.innerHTML = html;
      return element;
    },
    render(host, template, values) {
      if (!host.kuttaNodes) host.textContent = "";
      patch(host, build(children(template), values, []));
    },
  };
})();
