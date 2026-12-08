import type { AiMascotRole, AiMascotState } from "./ai-mascot";

/**
 * At this width and below the orb stays a static SVG (CSS does its few
 * moves): the shader would cost more than it shows among icons.
 */
export const STATIC_MAX_SIZE = 24;

/** After this long without an event, a live orb at rest freezes back to its SVG. */
export const FREEZE_AFTER_MS = 8000;

/** The device pixel ratio the shader renders at, at most. */
export const MAX_DPR = 1.5;

export const isLiveSize = (size: number) => size > STATIC_MAX_SIZE;

/** States where the orb is at work: they wake the shader. */
const WORKING_STATES: ReadonlySet<AiMascotState> = new Set(["listen", "think", "speak", "happy", "oops"]);

export const isWorkingState = (state: AiMascotState) => WORKING_STATES.has(state);

/** The state the orb shows: a hovered or focused orb at rest listens. */
export const shownState = (state: AiMascotState, hovered: boolean): AiMascotState =>
  hovered && state === "idle" ? "listen" : state;

/** Whether the orb should be animating right now (before the freeze delay). */
export const isEngaged = (state: AiMascotState, hovered: boolean) => hovered || isWorkingState(state);

/** Frames per second the live orb asks for: busy states are smooth, rest is cheap. */
export const frameRateOf = (state: AiMascotState, engaged: boolean) => {
  if (engaged) return 60;
  if (state === "sleep" || state === "tired" || state === "empty") return 15;
  return 24;
};

/** `blush`: the soft second light that drifts inside the sphere. */
export type OrbPalette = { deep: string; sky: string; light: string; rim: string; blush: string };

/**
 * One Lumière per costume (globals.css, Lumières): the dashboard assistant
 * wears the Prisme (outremer → lilac → pearl); the shop's advisor and the
 * voice line keep their own colours (they draw a tile, not the orb).
 */
const PALETTES: Record<Exclude<AiMascotRole, "none">, OrbPalette> = {
  assistant: { deep: "#1f3fe6", sky: "#a68cff", light: "#fff3f8", rim: "#b9d2ff", blush: "#ffbfe6" },
  advisor: { deep: "#2846c8", sky: "#74c6f4", light: "#effcff", rim: "#5ce1e6", blush: "#c9ecff" },
  voice: { deep: "#1f56c4", sky: "#5edfc2", light: "#f1fff9", rim: "#b6f5e6", blush: "#d2fff1" },
};

export const paletteOf = (role: AiMascotRole): OrbPalette =>
  PALETTES[role === "none" ? "assistant" : role];

/** React ids carry characters that break `url(#…)` references. */
export const toSvgIdPrefix = (reactId: string) =>
  `mascot-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
