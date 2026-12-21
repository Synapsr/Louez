import type { HapticStyle } from "@/lib/native/protocol";

/**
 * How far apart the page sends two haptics. The app plays at most one
 * haptic per 80 ms: the builds already installed drop any second one inside
 * that window, whatever its kind (apps/mobile/src/bridge/request-gate.ts;
 * newer builds pace a tap's tick and an outcome apart). A haptic right after
 * another waits its turn here instead, too short a wait to feel.
 */
export const HAPTIC_SPACING_MS = 100;
/** A tap's tick that would wait longer than this is no longer that tap's: it is dropped. */
export const HAPTIC_MAX_WAIT_MS = 120;
/** An outcome (success, warning, error) waits up to this long: what ended is always told. */
export const OUTCOME_MAX_WAIT_MS = 1000;

const OUTCOME_HAPTICS: ReadonlySet<HapticStyle> = new Set<HapticStyle>([
  "success",
  "warning",
  "error",
]);

/** When each haptic is sent. Pure (the time is given), so it is tested without a page. */
export class HapticPace {
  /** When the next haptic may be sent. */
  private nextAt = Number.NEGATIVE_INFINITY;

  /** How long a haptic of `style` asked for at `now` waits before it is sent, or null: dropped. */
  wait(style: HapticStyle, now: number): number | null {
    const at = Math.max(now, this.nextAt);
    const wait = at - now;
    if (wait > (OUTCOME_HAPTICS.has(style) ? OUTCOME_MAX_WAIT_MS : HAPTIC_MAX_WAIT_MS)) return null;
    this.nextAt = at + HAPTIC_SPACING_MS;
    return wait;
  }
}
