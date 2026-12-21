// Frame-exact helpers shared by the films. Films count frames at 60 fps; F() converts.
// Everything here is built from `tl.set` and tweens, never callbacks, so any seek order gives
// the same frame (HyperFrames renders out of order across workers).
import { h } from "./dom.js";

/** Seconds of frame `f` at 60 fps (the films' unit). */
export const F = (f) => f / 60;

/** A small seeded PRNG (mulberry32): the same sequence on every render. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The frame at which each character of `text` appears, typed from `startFrame`.
 * Commands: perChar 2, afterSpace 4, jitter (±1 f, seeded). Speech: perChar 1, no jitter.
 * If `endBy` is given and the line would land later, spaces get shorter until it fits.
 */
export function typingSchedule(
  text,
  startFrame,
  { seed = 1, perChar = 2, afterSpace = 4, afterComma = 0, jitter = true, endBy } = {},
) {
  const build = (space) => {
    const rnd = mulberry32(seed);
    const frames = [];
    let f = startFrame;
    for (const c of Array.from(text)) {
      frames.push(f);
      let step = perChar + (jitter ? Math.round(rnd() * 2 - 1) : 0);
      if (c === " ") step += space;
      if (c === ",") step += afterComma;
      f += Math.max(1, step);
    }
    return frames;
  };
  let space = afterSpace;
  let frames = build(space);
  while (endBy != null && frames.at(-1) > endBy && space > 0) frames = build(--space);
  return frames;
}

/**
 * Puts `text` in `el` as one span per character, each hidden until its frame in `schedule`
 * (display: none, so a caret placed after them follows the last character shown).
 */
export function typeInto(tl, el, text, schedule) {
  const chars = Array.from(text).map((c) => h("span.ch", { style: { display: "none" } }, c));
  el.append(...chars);
  chars.forEach((span, i) => tl.set(span, { display: "inline" }, F(schedule[i])));
  return chars;
}

/** Shows `text` in `el` all at once at frame `f` (machine output appears whole). */
export function showAt(tl, el, f, { y = 0, duration = 0, ease = "lagon" } = {}) {
  if (duration)
    tl.fromTo(el, { opacity: 0, y }, { opacity: 1, y: 0, duration: F(duration), ease }, F(f));
  else tl.set(el, { opacity: 1 }, F(f));
}

/**
 * A caret's whole life as segments [fromFrame, toFrame, mode] with mode "blink" (18 f on,
 * 18 f off, on at every beat of 36 f), "solid" or "off". Frames outside every segment: off.
 */
export function caretTrack(tl, caret, segments) {
  tl.set(caret, { opacity: 0 }, 0);
  for (const [from, to, mode] of segments) {
    if (mode === "solid") {
      tl.set(caret, { opacity: 1 }, F(from));
    } else if (mode === "off") {
      tl.set(caret, { opacity: 0 }, F(from));
    } else {
      for (let f = from; f < to; f++) {
        const on = f % 36 < 18;
        if (f === from || f % 18 === 0) tl.set(caret, { opacity: on ? 1 : 0 }, F(f));
      }
    }
    tl.set(caret, { opacity: 0 }, F(to));
  }
}

/** A key or button press: down to 0.98 in 6 f, back in 12 f with a 0.6 % overshoot. */
export function press(tl, el, f, { depth = 0.98 } = {}) {
  tl.to(el, { scale: depth, duration: F(6), ease: "lagon" }, F(f));
  tl.to(el, { scale: 1.006, duration: F(7), ease: "lagon" }, F(f + 6));
  tl.to(el, { scale: 1, duration: F(5), ease: "sine.inOut" }, F(f + 13));
}

/** Ambient drift of a container: scale (and optionally position) linearly between frames. */
export function drift(tl, el, fromF, toF, from, to, origin) {
  tl.fromTo(
    el,
    { scale: from },
    {
      scale: to,
      duration: F(toF - fromF),
      ease: "none",
      ...(origin ? { transformOrigin: origin } : {}),
    },
    F(fromF),
  );
}

/** Draws an SVG path or line from nothing (stroke-dashoffset on a pathLength of 1). */
export function drawStroke(tl, el, f, frames, { ease = "glide", from = 1 } = {}) {
  el.setAttribute("pathLength", "1");
  el.style.strokeDasharray = "1";
  tl.fromTo(
    el,
    { strokeDashoffset: from },
    { strokeDashoffset: 0, duration: F(frames), ease },
    F(f),
  );
}
