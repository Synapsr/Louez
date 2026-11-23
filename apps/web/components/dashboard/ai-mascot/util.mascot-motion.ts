import type { AiMascotState } from "./ai-mascot";

/** At this width and below the mascot sits among icons: calm and simplified. */
export const CALM_MAX_SIZE = 28;

/** How long the eyelids stay shut, in ms (the CSS closes and opens them). */
export const BLINK_MS = 90;

export const isCalmSize = (size: number) => size <= CALM_MAX_SIZE;

/**
 * Blinking and glancing are the only motion driven from JS. Closed-eye moods
 * never blink; a calm (icon-sized) mascot at rest stays as still as the other
 * icons around it.
 */
export const hasIdleLife = (state: AiMascotState, calm: boolean) =>
  state !== "sleep" && state !== "empty" && !(calm && state === "idle");

/** Seconds before the next blink: 2.4 to 6 s, one time in five a quick double blink. */
export const nextBlinkDelay = (random: () => number = Math.random) =>
  random() < 0.2 ? 0.28 : 2.4 + random() * 3.6;

/** Where the eyes look next, in drawing units: half the time straight ahead. */
export const nextGlance = (random: () => number = Math.random): [number, number] =>
  random() < 0.5 ? [0, 0] : [(random() * 2 - 1) * 4, (random() * 2 - 1) * 2.5];

/** Seconds before the next glance. */
export const nextGlanceDelay = (random: () => number = Math.random) => 1.5 + random() * 3;

/** React ids carry characters that break `url(#…)` references. */
export const toSvgIdPrefix = (reactId: string) =>
  `mascot-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
