/** The query key every page's dev states read (`DevStatesMenu`). */
export const DEV_STATE_PARAM = "devState";

/** Pages read their dev states only in development. */
export const DEV_STATES_ENABLED = process.env.NODE_ENV === "development";

/**
 * A page's dev states, `real` first: reads `?devState=` as one of them, or
 * `real`. Outside development, always `real`.
 */
export const parseDevState = <State extends string>(
  states: readonly State[],
  value: unknown,
): State | "real" =>
  DEV_STATES_ENABLED && (states as readonly unknown[]).includes(value) ? (value as State) : "real";
