/**
 * The app's own checks before a request that acts for the person runs,
 * whatever the page says about itself. Pure (no React Native import) for
 * `node --test`.
 *
 * The injected script refuses those requests without a recent tap in the
 * page, but a script of the page could fool it. Here the proof is a real
 * touch on the WebView, seen by the app itself: a page can neither make one
 * nor hide one.
 * - share, browsers, printing, showing a file, asking for notifications and
 *   opening the settings need a touch on that WebView in the last seconds;
 *   a file the page fetched and handed over first may take longer, when its
 *   transfer started right after a touch;
 * - one sheet, dialog or browser at a time, across the app;
 * - haptics at a human pace: one every 80 ms over all, as always, with a
 *   little room at once so a tap's tick and the outcome it leads to
 *   (success, warning, error) both play;
 * - a request belongs to the document that sent it: once the WebView starts
 *   another one (or a new WebView mounts), its delayed steps and its answer
 *   are dropped, and the touches seen before count no more.
 */
import { type HapticStyle, NATIVE_USER_GESTURE_REQUESTS, type NativeRequestType } from "./protocol";

/** Requests that need a real touch on the calling WebView. */
const TOUCH_REQUIRED: ReadonlySet<NativeRequestType> = new Set(NATIVE_USER_GESTURE_REQUESTS);

/** Requests that show something over the app: one at a time. */
export const MODAL_REQUESTS: ReadonlySet<NativeRequestType> = new Set<NativeRequestType>([
  "share",
  "browser.open",
  "browser.authSession",
  "push.requestPermission",
  "file.open",
  "print",
]);

/** How recent the touch must be. */
export const TOUCH_WINDOW_MS = 10_000;
/** How long a file transfer started right after a touch may take before it is shown. */
export const FILE_FLOW_WINDOW_MS = 120_000;
/** Haptics: one more allowed every this long, over all kinds and for each kind… */
export const HAPTICS_INTERVAL_MS = 80;
/** …and this many of one kind at once at most, so two quick taps on two controls both tick… */
export const HAPTICS_BURST = 2;
/** …and this many of all kinds at once: two taps' ticks and the outcome that follows them. */
export const HAPTICS_TOTAL_BURST = 3;

/** The haptics that tell how something ended, after the tap that started it. */
const OUTCOME_HAPTICS: ReadonlySet<HapticStyle> = new Set<HapticStyle>([
  "success",
  "warning",
  "error",
]);

/**
 * A pace for haptics: up to `burst` at once, then one every
 * HAPTICS_INTERVAL_MS (a token bucket).
 */
class HapticPace {
  private tokens: number;
  private updatedAt: number | null = null;

  constructor(private readonly burst: number) {
    this.tokens = burst;
  }

  /** True when one more may play at `now`; it is not counted yet (`take`). */
  allows(now: number): boolean {
    this.refill(now);
    return this.tokens >= 1;
  }

  take(): void {
    this.tokens -= 1;
  }

  private refill(now: number): void {
    if (this.updatedAt !== null) {
      const earned = (now - this.updatedAt) / HAPTICS_INTERVAL_MS;
      this.tokens = Math.min(this.burst, this.tokens + Math.max(0, earned));
    }
    this.updatedAt = now;
  }
}

/** The real touches on one WebView. */
export class TouchClock {
  private lastTouchAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly now: () => number = Date.now) {}

  touched(): void {
    this.lastTouchAt = this.now();
  }

  /** Forgets the touches seen so far. */
  reset(): void {
    this.lastTouchAt = Number.NEGATIVE_INFINITY;
  }

  /** A touch in the last TOUCH_WINDOW_MS. */
  recent(): boolean {
    return this.now() - this.lastTouchAt <= TOUCH_WINDOW_MS;
  }
}

/** The document one WebView shows, and the real touches on it. */
export class DocumentScope {
  private generation = 0;
  /** Touches on the document shown: what its requests need. */
  readonly touches: TouchClock;
  /**
   * Touches on the WebView, whatever document they landed on: a tapped link
   * whose server sends on to another site (a sign-in with a provider) still
   * follows from that tap.
   */
  readonly viewTouches: TouchClock;

  constructor(now: () => number = Date.now) {
    this.touches = new TouchClock(now);
    this.viewTouches = new TouchClock(now);
  }

  touched(): void {
    this.touches.touched();
    this.viewTouches.touched();
  }

  /** Another document started, or a new WebView mounted. */
  next(): void {
    this.generation++;
    this.touches.reset();
  }

  /** A check that stays true while the document of this moment is still the one shown. */
  current(): () => boolean {
    const generation = this.generation;
    return () => generation === this.generation;
  }
}

/** A transfer the request shows: when it started, and whether a touch came just before. */
export interface FileFlow {
  startedAt: number;
  afterTouch: boolean;
}

/**
 * Whether `type` may run for the WebView of `touches`. `assisted`: a screen
 * reader activates the page without touch events (the page's own check
 * stays).
 */
export function touchAllows(
  type: NativeRequestType,
  touches: TouchClock,
  options: { now: number; assisted: boolean; file?: FileFlow | null },
): boolean {
  if (!TOUCH_REQUIRED.has(type) || options.assisted || touches.recent()) return true;
  const { file } = options;
  if (!file || (type !== "file.open" && type !== "print")) return false;
  return file.afterTouch && options.now - file.startedAt <= FILE_FLOW_WINDOW_MS;
}

/** What is open over the app, and the pace of haptics: shared by every WebView. */
export class RequestLimits {
  private modalOpen = false;
  private readonly taps = new HapticPace(HAPTICS_BURST);
  private readonly outcomes = new HapticPace(HAPTICS_BURST);
  /**
   * All kinds together: one every HAPTICS_INTERVAL_MS, the pace of earlier
   * builds, so a page that plays ticks and outcomes in turn without end
   * gets about twelve a second, never more.
   */
  private readonly total = new HapticPace(HAPTICS_TOTAL_BURST);

  constructor(private readonly now: () => number = Date.now) {}

  /** True when a haptic of `style` may play now. */
  haptic(style: HapticStyle): boolean {
    const now = this.now();
    const kind = OUTCOME_HAPTICS.has(style) ? this.outcomes : this.taps;
    // Counted only once both allow it: a haptic one refuses uses no room of the other.
    if (!kind.allows(now) || !this.total.allows(now)) return false;
    kind.take();
    this.total.take();
    return true;
  }

  /**
   * Takes the one place for something shown over the app. Returns its
   * release (call it once the request ended), or null while another shows.
   */
  openModal(): (() => void) | null {
    if (this.modalOpen) return null;
    this.modalOpen = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.modalOpen = false;
    };
  }
}
