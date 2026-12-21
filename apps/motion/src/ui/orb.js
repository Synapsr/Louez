// The assistant's orb « Minuit » (ai-mascot.module.css): an ink disc holding one of the brand's
// lights, under grain. Its states are driven by the film's timeline (no CSS animation), so every
// frame is exact: rest = one turn in 18 s, think = one turn in 2.4 s, speak = swell 0.6 s.
import { h } from "../lib/dom.js";

export function orb(size = 48) {
  const glow = h("div.orb-glow");
  const flash = h("div.orb-flash");
  const el = h("div.orb", { style: { width: size, height: size } }, glow, flash);
  if (size < 28) el.dataset.small = "";
  return { el, glow, flash };
}

/** Turns the light at rest (18 s a turn) from `from` to `to` seconds of film. */
export function orbDrift(tl, o, from, to, { period = 18, start = 0 } = {}) {
  const turns = (to - from) / period;
  tl.fromTo(
    o.glow,
    { rotation: start },
    { rotation: start + 360 * turns, duration: to - from, ease: "none" },
    from,
  );
}

/** Thinking: the light orbits fast (2.4 s a turn). */
export function orbThink(tl, o, from, to, { period = 2.4 } = {}) {
  const turns = (to - from) / period;
  tl.to(o.glow, { rotation: `+=${360 * turns}`, duration: to - from, ease: "none" }, from);
}

/** Speaking: the light swells with the words (0.6 s a swell). */
export function orbSpeak(tl, o, from, to, { period = 0.6 } = {}) {
  const n = Math.max(1, Math.round((to - from) / period));
  const swell = gsapTimeline();
  for (let i = 0; i < n; i++) {
    swell.to(o.glow, {
      scale: 1.18,
      xPercent: -3,
      yPercent: -3,
      duration: period * 0.45,
      ease: "sine.inOut",
    });
    swell.to(o.glow, {
      scale: 1,
      xPercent: 0,
      yPercent: 0,
      duration: period * 0.55,
      ease: "sine.inOut",
    });
  }
  tl.add(swell, from);
}

/** Happy: a white flash and a pop. */
export function orbHappy(tl, o, at) {
  tl.fromTo(o.flash, { opacity: 0.5 }, { opacity: 0, duration: 1, ease: "power2.out" }, at);
  tl.fromTo(
    o.glow,
    { scale: 1 },
    { scale: 1.12, duration: 0.24, ease: "lagon", yoyo: true, repeat: 1 },
    at,
  );
}

const gsapTimeline = () => window.gsap.timeline();
