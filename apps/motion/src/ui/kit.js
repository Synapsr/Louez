// The back office's small pieces, rebuilt in DOM with the app's own values (packages/ui and
// apps/web): buttons, badges, cards, keys, the reservation status cover. Real app sizes in CSS
// px; a scene scales the whole panel (CSS zoom) to reading size.
import { h } from "../lib/dom.js";
import { icon } from "./icons.js";
import { skySurface } from "./sky.js";

/** Reservation states, their badge ink, wash and text (globals.css « Status colours »), Ciel and icon. */
export const STATES = {
  pending: {
    fr: "En attente",
    en: "Pending",
    dot: "#c26f00",
    dotDark: "#f19b37",
    wash: "#fff1e2",
    washDark: "#372610",
    text: "#8e5400",
    textDark: "#f1c189",
    fill: "#f4a437",
    ciel: "ambre",
    icon: "clock",
  },
  quote: {
    fr: "Devis",
    en: "Quote",
    dot: "#8460d2",
    dotDark: "#ba98ff",
    wash: "#f4f0ff",
    washDark: "#2d253e",
    text: "#62479e",
    textDark: "#cfbeff",
    fill: "#8460d2",
    ciel: "violet",
    icon: "file-text",
  },
  payment: {
    fr: "Paiement en cours",
    en: "Payment in progress",
    dot: "#3f75dd",
    dotDark: "#74aeff",
    wash: "#e9f4ff",
    washDark: "#1e2a40",
    text: "#2e57a6",
    textDark: "#a6cbff",
    fill: "#3f75dd",
    ciel: "bleu",
    icon: "loader",
  },
  confirmed: {
    fr: "Confirmée",
    en: "Confirmed",
    dot: "#15915c",
    dotDark: "#5eca91",
    wash: "#e8f8ee",
    washDark: "#1a2f23",
    text: "#106c44",
    textDark: "#a0dbb7",
    fill: "#15915c",
    ciel: "jade",
    icon: "calendar-check",
  },
  ongoing: {
    fr: "En cours",
    en: "Ongoing",
    dot: "#3f75dd",
    dotDark: "#74aeff",
    wash: "#e9f4ff",
    washDark: "#1e2a40",
    text: "#2e57a6",
    textDark: "#a6cbff",
    fill: "#3f75dd",
    ciel: "bleu",
    icon: "timer",
  },
  completed: {
    fr: "Terminée",
    en: "Completed",
    dot: "#7c7a76",
    dotDark: "#b3b1ad",
    wash: "#f4f3f3",
    washDark: "#2b2a28",
    text: "#5c5a58",
    textDark: "#cccac8",
    fill: "#7c7a76",
    ciel: "lagon",
    icon: "circle-check",
  },
  cancelled: {
    fr: "Annulée",
    en: "Cancelled",
    dot: "#cb454a",
    dotDark: "#ff7f7f",
    wash: "#ffeceb",
    washDark: "#3d201f",
    text: "#983336",
    textDark: "#ffb0ad",
    fill: "#cb454a",
    ciel: "grenat",
    icon: "circle-x",
  },
};

/**
 * A button: `variant` default (ink pill) | outline | secondary | ghost; `size` sm 32 | md 36 |
 * lg 40 | xl 44; `shape` pill (controls) or rect (a button inside a card: corner-s, 6 px).
 */
export function button(
  label,
  { variant = "default", size = "md", shape = "pill", iconStart, iconEnd, className = "" } = {},
) {
  return h(
    `button.ui-button.ui-button--${variant}.ui-button--${size}.ui-button--${shape}`,
    { class: className, type: "button" },
    iconStart ? icon(iconStart, size === "sm" ? 14 : 16) : null,
    h("span.ui-button-label", label),
    iconEnd ? icon(iconEnd, size === "sm" ? 14 : 16) : null,
  );
}

/** The status badge: 22 px stone pill, 6 px coloured dot, 12 px words at 500. */
export function statusBadge(state, lang, { dark = false } = {}) {
  const s = STATES[state];
  const dot = h("span.ui-badge-dot", { style: { background: dark ? s.dotDark : s.dot } });
  const label = h("span.ui-badge-label", s[lang]);
  const el = h("span.ui-badge", { data: { state } }, dot, label);
  return { el, dot, label };
}

/** A « fact » badge: stone pill, 12 px line icon in secondary ink. */
export function factBadge(text, iconName) {
  return h(
    "span.ui-badge.ui-badge--fact",
    iconName ? icon(iconName, 12) : null,
    h("span.ui-badge-label", text),
  );
}

/** A « to do » badge: a wash of warning or error, words and icon in its hue. */
export function todoBadge(text, iconName, tone = "warning") {
  return h(
    `span.ui-badge.ui-badge--todo.ui-badge--${tone}`,
    iconName ? icon(iconName, 12) : null,
    h("span.ui-badge-label", text),
  );
}

/** The Outremer counter (notifications only): round 18 px, 10 px figures. */
export function counter(n) {
  return h("span.ui-counter.tnum", String(n));
}

/** A white card: 16 px corners, hairline, no fall. */
export function card(...children) {
  return h("div.ui-card", ...children);
}

/** The white key (IconTile key): a white tile with an ink (or status) glyph. */
export function whiteKey(iconName, { size = 48, color, glyph } = {}) {
  const radius = size >= 48 ? 16 : size >= 40 ? 12 : 8;
  return h(
    "div.ui-key",
    { style: { width: size, height: size, borderRadius: radius, color } },
    icon(iconName, glyph ?? Math.round(size * 0.5)),
  );
}

/**
 * StatusCover (the reservation counter card's head): a 64 px still-sky band 8 px inside the
 * card, 8 px corners, and a 48 px white key with the phase icon straddling its lower edge.
 */
export function statusCover(state, { live = false, width = "100%" } = {}) {
  const s = STATES[state];
  const sky = skySurface(s.ciel, { live, radius: 8 });
  Object.assign(sky.el.style, { left: "8px", top: "8px", right: "8px", height: "64px" });
  const key = whiteKey(s.icon, { size: 48, glyph: 22 });
  Object.assign(key.style, { position: "absolute", left: "16px", top: "48px" });
  const el = h("div.ui-status-cover", { style: { width, height: 104 } }, sky.el, key);
  return { el, sky, key };
}

/** A sky avatar: a round still Ciel with the person's initials in white. */
export function skyAvatar(initials, ciel = "lagon", size = 28) {
  const sky = skySurface(ciel, { live: false, radius: size / 2 });
  Object.assign(sky.el.style, { inset: 0 });
  return h(
    "span.ui-avatar",
    { style: { width: size, height: size, fontSize: Math.round(size * 0.38) } },
    sky.el,
    h("span.ui-avatar-initials", initials),
  );
}

/** A keyboard key, as `Kbd` draws it. */
export function kbd(...keys) {
  return h(
    "span.ui-kbd",
    keys.map((k) => h("kbd", k)),
  );
}
