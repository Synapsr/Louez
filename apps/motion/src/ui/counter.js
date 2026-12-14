// The reservation's counter card (reservation-counter-panel.tsx): the StatusCover band with the
// state's still Ciel, the white key, the phase title, the primary SplitAction, the quiet note,
// the money rows, the open points and the last event. CSS px (384 wide); scenes zoom it.
// Every changing piece is a stack of states the timeline switches between (rolls, wipes, folds).
import { h } from "../lib/dom.js";
import { F } from "../lib/motion.js";
import { icon } from "./icons.js";
import { kbd } from "./kit.js";
import { skySurface } from "./sky.js";

/**
 * A line of text that rolls between states: out −40 % and fade (9 f `exit`), in from +40 %
 * (12 f `odo`). `states` are strings or nodes; `align` right keeps the end edge still.
 */
export function rollSlot(states, { className = "", align = "left" } = {}) {
  const items = states.map((s, i) =>
    h("span.roll-item", { class: i === 0 ? "is-current" : "" }, s),
  );
  const el = h("span.roll", { class: `${className} roll--${align}` }, items);
  items.slice(1).forEach((it) => window.gsap.set(it, { yPercent: 40, opacity: 0 }));
  let current = 0;
  return {
    el,
    items,
    /** Rolls to state `i` at frame `f`. */
    to(tl, i, f, { out = 9, inn = 12 } = {}) {
      tl.to(items[current], { yPercent: -40, opacity: 0, duration: F(out), ease: "exit" }, F(f));
      tl.fromTo(
        items[i],
        { yPercent: 40, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: F(inn), ease: "odo", immediateRender: false },
        F(f + Math.round(out / 3)),
      );
      current = i;
    },
  };
}

/** A stack of icons that cross-fade (12 f, scale 0.9 → 1 on the way in). */
function iconStack(names, size) {
  const items = names.map((n) => h("span.icon-stack-item", icon(n, size)));
  items.slice(1).forEach((it) => window.gsap.set(it, { opacity: 0 }));
  const el = h("span.icon-stack", items);
  let current = 0;
  return {
    el,
    to(tl, i, f) {
      tl.to(items[current], { opacity: 0, duration: F(12), ease: "lagon" }, F(f));
      tl.fromTo(
        items[i],
        { opacity: 0, scale: 0.9 },
        { opacity: 1, scale: 1, duration: F(12), ease: "lagon", immediateRender: false },
        F(f),
      );
      current = i;
    },
  };
}

/** A money row: label (and its detail line), value at the end. */
function moneyRow(label, value, { strong = false, detail, tone } = {}) {
  const valueEl = h("span.money-value.tnum", { class: tone ? `tone-${tone}` : "" }, value);
  const detailEl = detail != null ? h("span.money-detail", detail) : null;
  const el = h(
    "div.money-row",
    h("span.money-label", { class: strong ? "is-strong" : "" }, label, detailEl),
    valueEl,
  );
  return { el, valueEl, detailEl };
}

/** An open point: line icon, label and detail, an outline action. */
function pointRow(iconName, label, detail, action) {
  const lead = iconStack([iconName, "circle-check"], 16);
  const labelEl = h("span.point-label", label);
  const actionEl = h("span.point-action", action, icon("chevron-down", 12));
  const el = h(
    "div.point-row",
    h("span.point-icon", lead.el),
    h("span.point-text", labelEl, h("span.point-detail", detail)),
    actionEl,
  );
  return { el, lead, labelEl, actionEl };
}

/**
 * The counter card. `c` holds the strings and values of the story (see a30-copy.js):
 * c.titles[], c.subtitle, c.primary[] (labels), c.inStock, c.settled, c.closed, c.money, c.points,
 * c.last[]. Options: `dark` for the night variant (README loop), `live` skies never (stills).
 */
export function counterCard(c, { dark = false } = {}) {
  // StatusCover: four stills stacked, each next one wiped in over the last.
  const skies = ["ambre", "jade", "bleu", "lagon"].map((name, i) => {
    const s = skySurface(name, { live: false });
    Object.assign(s.el.style, { inset: "0" });
    if (i > 0) window.gsap.set(s.el, { clipPath: "inset(0% 100% 0% 0%)" });
    return s;
  });
  const band = h(
    "div.counter-band",
    skies.map((s) => s.el),
  );
  const keyIcons = iconStack(["clock", "calendar-check", "timer", "circle-check"], 20);
  const key = h("div.counter-key", keyIcons.el);

  // Title: the phase. State 1 rolls only its last word (« jours » → « minutes »).
  const lastWord = rollSlot(c.titleWord, { className: "title-word" });
  const titleStates = [
    c.titles[0],
    h("span", c.titles[1], lastWord.el),
    c.titles[2],
    c.titles[3],
    c.titles[4],
  ];
  const title = rollSlot(titleStates, { className: "counter-title" });
  const subtitle = h("div.counter-subtitle", c.subtitle);
  const closed = h("div.counter-subtitle.counter-closed", c.closed);
  closed.style.height = "0px";
  window.gsap.set(closed, { opacity: 0 });

  // The primary SplitAction (lg, a rectangle in a card) and its labels.
  const primaryIcons = iconStack(
    ["check", "arrow-up-right", "arrow-up-right", "arrow-down-left"],
    16,
  );
  const primaryLabel = rollSlot(c.primary, { className: "primary-label" });
  const primary = h(
    "div.split-action",
    h("span.split-main", primaryIcons.el, primaryLabel.el),
    h("span.split-divider"),
    h("span.split-chevron", icon("chevron-down", 16)),
  );

  // Quiet notes: « En stock à ces dates », later « Tout est réglé ».
  const inStock = h("div.counter-quiet", icon("circle-check", 16), h("span", c.inStock));
  const settled = h("div.counter-quiet", icon("circle-check", 16), h("span", c.settled));
  settled.style.height = "0px";
  window.gsap.set(settled, { opacity: 0 });

  // Money.
  const m = c.money;
  const total = moneyRow(m.total[0], m.total[1], { strong: true });
  const paidValue = rollSlot([m.paid[1], m.paid[2]], { align: "right" });
  const paid = moneyRow(m.paid[0], paidValue.el, { tone: "muted" });
  const dueValue = rollSlot([m.due[1], m.due[2]], { align: "right" });
  const due = moneyRow(m.due[0], dueValue.el, { tone: "warning" });
  const depositDetail = rollSlot(m.depositDetails);
  const deposit = moneyRow(m.deposit[0], m.deposit[1], { detail: depositDetail.el });
  const invoice = moneyRow(m.invoice[0], m.invoice[1], { tone: "muted" });
  invoice.el.style.height = "0px";
  window.gsap.set(invoice.el, { opacity: 0 });
  const money = h("div.counter-money", total.el, paid.el, due.el, deposit.el, invoice.el);

  // Open points before the day (contract, money due, deposit).
  const points = c.points.rows.map(([ic, label, detail, action]) =>
    pointRow(ic, label, detail, action),
  );
  const pointsBlock = h(
    "div.counter-points",
    h("div.points-heading", c.points.heading),
    points.map((p) => p.el),
  );
  pointsBlock.style.height = "0px";
  window.gsap.set(pointsBlock, { opacity: 0 });

  const last = rollSlot(c.last, { className: "last-text" });
  const lastRow = h("div.counter-last", last.el, kbd("⇧", "H"), icon("chevron-right", 14));

  const head = h("div.counter-head", title.el, subtitle, closed, primary, inStock, settled);
  const el = h(
    "div.counter",
    { class: dark ? "dark" : "" },
    band,
    key,
    head,
    money,
    pointsBlock,
    lastRow,
  );

  return {
    el,
    band,
    skies,
    key,
    keyIcons,
    title,
    lastWord,
    subtitle,
    closed,
    primary,
    primaryIcons,
    primaryLabel,
    inStock,
    settled,
    money,
    rows: { total, paid, due, deposit, invoice },
    paidValue,
    dueValue,
    depositDetail,
    pointsBlock,
    points,
    lastRow,
    last,
    /** Wipes sky i in over the previous one (36 f `glide`) and switches the key's icon. */
    sky(tl, i, f) {
      tl.fromTo(
        skies[i].el,
        { clipPath: "inset(0% 100% 0% 0%)" },
        { clipPath: "inset(0% 0% 0% 0%)", duration: F(36), ease: "glide", immediateRender: false },
        F(f),
      );
      keyIcons.to(tl, i, f);
    },
  };
}

/** Folds an element (height → 0 and fade), `frames` long. */
export function fold(tl, el, f, frames = 12) {
  tl.to(
    el,
    {
      height: 0,
      opacity: 0,
      marginTop: 0,
      marginBottom: 0,
      paddingTop: 0,
      paddingBottom: 0,
      duration: F(frames),
      ease: "lagon",
    },
    F(f),
  );
}

/** Unfolds an element to its natural height (measured now), `frames` long. */
export function unfold(tl, el, f, frames = 18) {
  const prev = el.style.height;
  el.style.height = "auto";
  const full = el.getBoundingClientRect().height / zoomOf(el);
  el.style.height = prev;
  tl.to(el, { height: full, opacity: 1, duration: F(frames), ease: "lagon" }, F(f));
}

const zoomOf = (el) => {
  let z = 1;
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const v = parseFloat(getComputedStyle(n).zoom);
    if (v && v !== 1) z *= v;
  }
  return z;
};
