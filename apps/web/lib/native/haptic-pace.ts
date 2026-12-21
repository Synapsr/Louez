import type { HapticStyle } from "@/lib/native/protocol";

/**
 * How far apart the page sends two haptics. The app plays at most one
 * haptic per 80 ms: the builds already installed drop any second one inside
 * that window, whatever its kind (apps/mobile/src/bridge/request-gate.ts;
 * newer builds keep that pace over all kinds, with a little room at once).
 * A haptic right after another waits its turn here instead, too short a
 * wait to feel.
 */
export const HAPTIC_SPACING_MS = 100;
/** A tap's tick that waited longer than this is no longer that tap's: it is dropped. */
export const HAPTIC_MAX_WAIT_MS = 120;
/** An outcome (success, warning, error) waits up to this long; later, it tells nothing more. */
export const OUTCOME_MAX_WAIT_MS = 300;
/** How many haptics may wait at once: a burst stays a burst. */
export const HAPTIC_QUEUE_SIZE = 3;

const OUTCOME_HAPTICS: ReadonlySet<HapticStyle> = new Set<HapticStyle>([
  "success",
  "warning",
  "error",
]);

const maxWait = (style: HapticStyle) =>
  OUTCOME_HAPTICS.has(style) ? OUTCOME_MAX_WAIT_MS : HAPTIC_MAX_WAIT_MS;

interface Waiting {
  style: HapticStyle;
  askedAt: number;
}

/** What the queue needs of the page: its clock, a timer and the bridge. Given, so it is tested without one. */
export interface HapticQueueDeps<Timer> {
  now: () => number;
  setTimer: (run: () => void, ms: number) => Timer;
  clearTimer: (timer: Timer) => void;
  send: (style: HapticStyle) => void;
}

/**
 * The haptics on their way to the app, in the order they were asked for:
 * one is sent at once when the last was sent long enough ago, else it waits
 * in a short queue that one timer drains, each send HAPTIC_SPACING_MS after
 * the one before really went (a page that froze a moment sends what waited
 * one by one, never bunched). A haptic that waited too long is dropped: once
 * its moment has passed, it would only buzz.
 */
export class HapticQueue<Timer> {
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private waiting: Waiting[] = [];
  private timer: Timer | null = null;

  constructor(private readonly deps: HapticQueueDeps<Timer>) {}

  push(style: HapticStyle): void {
    const now = this.deps.now();
    this.dropStale(now);
    if (this.waiting.length === 0 && now - this.lastSentAt >= HAPTIC_SPACING_MS) {
      this.sendNow(style, now);
      return;
    }
    if (this.waiting.length >= HAPTIC_QUEUE_SIZE) {
      // Full: a tick makes room for an outcome (what ended is told), never the reverse.
      if (!OUTCOME_HAPTICS.has(style)) return;
      const tick = this.waiting.findIndex((item) => !OUTCOME_HAPTICS.has(item.style));
      this.waiting.splice(tick === -1 ? 0 : tick, 1);
    }
    this.waiting.push({ style, askedAt: now });
    this.schedule(now);
  }

  /** Drops what waits, and its timer (the page's bridge unmounts). */
  clear(): void {
    this.waiting = [];
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }

  private sendNow(style: HapticStyle, now: number): void {
    this.lastSentAt = now;
    this.deps.send(style);
  }

  private dropStale(now: number): void {
    this.waiting = this.waiting.filter((item) => now - item.askedAt <= maxWait(item.style));
  }

  private schedule(now: number): void {
    if (this.timer !== null || this.waiting.length === 0) return;
    const wait = Math.max(0, this.lastSentAt + HAPTIC_SPACING_MS - now);
    this.timer = this.deps.setTimer(() => this.drain(), wait);
  }

  private drain(): void {
    this.timer = null;
    const now = this.deps.now();
    this.dropStale(now);
    const next = this.waiting[0];
    if (!next) return;
    // A timer may fire early: then it waits the rest.
    if (now - this.lastSentAt >= HAPTIC_SPACING_MS) {
      this.waiting.shift();
      this.sendNow(next.style, now);
    }
    this.schedule(now);
  }
}
