// A tiny element builder: h("div.card#hero", { style: {…}, data: {…} }, children…).
const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "clipPath",
  "mask",
  "linearGradient",
  "radialGradient",
  "stop",
  "ellipse",
  "use",
]);

const parseTag = (spec) => {
  const [, tag = "div", rest = ""] = /^([a-zA-Z][\w-]*)?(.*)$/.exec(spec);
  const classes = [];
  let id = null;
  for (const [, kind, name] of rest.matchAll(/([.#])([\w-]+)/g)) {
    if (kind === ".") classes.push(name);
    else id = name;
  }
  return { tag, classes, id };
};

export function h(spec, props, ...children) {
  if (props == null || typeof props !== "object" || props instanceof Node || Array.isArray(props)) {
    if (props != null) children.unshift(props);
    props = {};
  }
  const { tag, classes, id } = parseTag(spec);
  const el = SVG_TAGS.has(tag)
    ? document.createElementNS(SVG_NS, tag)
    : document.createElement(tag);
  if (id) el.id = id;
  if (classes.length) el.classList.add(...classes);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") el.classList.add(...String(value).split(/\s+/).filter(Boolean));
    else if (key === "style") {
      if (typeof value === "string") el.setAttribute("style", value);
      else
        for (const [k, v] of Object.entries(value)) {
          if (v == null) continue;
          if (k.startsWith("--")) el.style.setProperty(k, v);
          else el.style[k] = typeof v === "number" && !UNITLESS.has(k) ? `${v}px` : v;
        }
    } else if (key === "data") for (const [k, v] of Object.entries(value)) el.dataset[k] = v;
    else if (key === "html") el.innerHTML = value;
    else if (key === "text") el.textContent = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  append(el, children);
  return el;
}

const UNITLESS = new Set([
  "opacity",
  "zIndex",
  "flex",
  "flexGrow",
  "flexShrink",
  "fontWeight",
  "lineHeight",
  "order",
  "scale",
  "zoom",
]);

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Parses an SVG/HTML string into its first element. */
export function fromHTML(markup) {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export const qs = (root, sel) => root.querySelector(sel);
export const qsa = (root, sel) => Array.from(root.querySelectorAll(sel));
