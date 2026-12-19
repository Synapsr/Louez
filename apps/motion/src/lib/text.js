// Word-level text: split a line into words that move on their own, and the reveals the films use.
import { h } from "./dom.js";

/**
 * Wraps each word of `el` (text nodes only, nested inline elements kept) in
 * <span class="w"><span class="wi">word</span></span>. Spaces stay real spaces, so the line
 * breaks and kerns as typed. Returns the inner spans, in reading order.
 */
export function splitWords(el) {
  const inner = [];
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part) && !/ | /.test(part)) {
            frag.append(document.createTextNode(part));
            continue;
          }
          const wi = h("span.wi", part);
          inner.push(wi);
          frag.append(h("span.w", wi));
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && !child.classList.contains("w")) {
        walk(child);
      }
    }
  };
  walk(el);
  return inner;
}

/**
 * The app's reference reveal (welcome overlay): words rise 18 px out of a 10 px blur, 0.8 s
 * each, 0.11 s apart, on the `welcome` curve. Returns the time the last word lands.
 */
export function revealWords(
  tl,
  words,
  at,
  { stagger = 0.11, duration = 0.8, y = 18, blur = 10, ease = "welcome" } = {},
) {
  tl.fromTo(
    words,
    { y, opacity: 0, filter: `blur(${blur}px)` },
    { y: 0, opacity: 1, filter: "blur(0px)", duration, ease, stagger },
    at,
  );
  return at + duration + stagger * Math.max(0, words.length - 1);
}

/** The welcome overlay's exit: the whole line sinks back into a blur (0.7 s). */
export function exitLine(tl, el, at, { duration = 0.6, y = -10, blur = 8, scale = 0.97 } = {}) {
  tl.to(el, { y, opacity: 0, scale, filter: `blur(${blur}px)`, duration, ease: "exit" }, at);
  return at + duration;
}

/** Types `text` into `el` character by character from `at`, `cps` characters per second. */
export function typeText(tl, el, text, at, { cps = 38, caret } = {}) {
  const chars = Array.from(text);
  const state = { n: 0 };
  const duration = chars.length / cps;
  tl.fromTo(
    state,
    { n: 0 },
    {
      n: chars.length,
      duration,
      ease: "none",
      onUpdate() {
        el.textContent = chars.slice(0, Math.round(state.n)).join("");
      },
    },
    at,
  );
  if (caret) tl.set(caret, { opacity: 1 }, at);
  return at + duration;
}

/** Rolls the number shown in `el` from `from` to `to`, formatted by `format`. */
export function rollNumber(
  tl,
  el,
  from,
  to,
  at,
  { duration = 0.8, ease = "lagon", format = (n) => String(Math.round(n)) } = {},
) {
  const state = { v: from };
  tl.fromTo(
    state,
    { v: from },
    {
      v: to,
      duration,
      ease,
      onUpdate() {
        el.textContent = format(state.v);
      },
    },
    at,
  );
  return at + duration;
}
