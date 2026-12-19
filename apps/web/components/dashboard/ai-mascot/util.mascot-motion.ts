import type { AiMascotState } from "./ai-mascot";

/** States where the orb is at work: its light moves. */
const WORKING_STATES: ReadonlySet<AiMascotState> = new Set([
  "listen",
  "think",
  "speak",
  "happy",
  "oops",
]);

export const isWorkingState = (state: AiMascotState) => WORKING_STATES.has(state);

/** The state the orb shows: a hovered or focused orb at rest listens. */
export const shownState = (state: AiMascotState, hovered: boolean): AiMascotState =>
  hovered && state === "idle" ? "listen" : state;

/** Whether the orb's light should be moving right now. */
export const isEngaged = (state: AiMascotState, hovered: boolean) =>
  hovered || isWorkingState(state);
