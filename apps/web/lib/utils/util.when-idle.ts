/** The longest a callback waits for an idle moment before it runs anyway. */
const IDLE_TIMEOUT_MS = 2000;
/** Where the browser has no idle callbacks (Safari): a short wait past the first paint. */
export const IDLE_FALLBACK_DELAY_MS = 200;

/**
 * Runs `callback` once the browser is idle: after the page's first paint and the work that
 * makes it respond (hydration, first input). Returns what cancels it.
 */
export const whenIdle = (callback: () => void): (() => void) => {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => callback(), { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(callback, IDLE_FALLBACK_DELAY_MS);
  return () => clearTimeout(id);
};
