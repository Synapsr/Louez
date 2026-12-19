/**
 * Warms the tabs nobody opened yet, one after another, once the first page is
 * on screen: switching tab then shows a page already loaded. Pure (no React
 * Native import) so it runs under `node --test`.
 *
 * - Never starts before `setEligible(true)` (signed in, first page shown,
 *   app in the foreground, online), and pauses as soon as that changes.
 * - Never starts before a tab's page really loaded: after a failed first
 *   page (offline, server down) the other tabs would fail too, or load
 *   behind the error view.
 * - One tab at a time, so WebViews never compete for the network, the CPU or
 *   memory with the page being used.
 * - `markLoaded(tab)` moves on once a warming tab finished loading; a tab that
 *   never finishes is given up after `maxWaitPerTabMs`.
 * - `markFailed(tab)` (offline, server down) pauses it until a page loads
 *   again: the next tabs would fail the same way.
 */
import { NATIVE_TAB_ORDER, type NativeTabId } from "./bridge/protocol";

/** Timer functions (fake ones in tests). Method syntax: a handle type of its own is accepted. */
export interface Timers {
  set(callback: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const systemTimers = {
  set: (callback: () => void, ms: number) => setTimeout(callback, ms),
  clear: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
};

export interface WarmupOptions {
  /** Delay after the first page shows, so it gets the whole network first. */
  initialDelayMs?: number;
  /** Pause between one tab's end of load and the next tab. */
  staggerDelayMs?: number;
  /** Longest wait for a warming tab's end of load. */
  maxWaitPerTabMs?: number;
  onWarmTab: (tab: NativeTabId) => void;
  timers?: Timers;
}

export class TabWarmup {
  private readonly initialDelayMs: number;
  private readonly staggerDelayMs: number;
  private readonly maxWaitPerTabMs: number;
  private readonly onWarmTab: (tab: NativeTabId) => void;
  private readonly timers: Timers;

  private eligible = false;
  private started = false;
  private warmed = new Set<NativeTabId>();
  private loaded = new Set<NativeTabId>();
  private inFlight: NativeTabId | null = null;
  private paused = false;
  private timer: unknown = null;

  constructor(options: WarmupOptions) {
    this.initialDelayMs = options.initialDelayMs ?? 650;
    this.staggerDelayMs = options.staggerDelayMs ?? 350;
    this.maxWaitPerTabMs = options.maxWaitPerTabMs ?? 4000;
    this.onWarmTab = options.onWarmTab;
    this.timers = options.timers ?? systemTimers;
  }

  setEligible(eligible: boolean): void {
    if (this.eligible === eligible) return;
    this.eligible = eligible;
    if (!eligible) {
      this.clearTimer();
      return;
    }
    if (this.inFlight !== null) {
      this.armTimeout(this.inFlight);
      return;
    }
    this.scheduleNext(this.started ? this.staggerDelayMs : this.initialDelayMs);
  }

  /** The tab was opened by the user: nothing to warm. */
  markWarmed(tab: NativeTabId): void {
    this.warmed.add(tab);
  }

  /** The tab's WebView finished loading. */
  markLoaded(tab: NativeTabId): void {
    this.loaded.add(tab);
    const resumed = this.paused;
    this.paused = false;
    if (this.inFlight === tab) {
      this.inFlight = null;
      this.clearTimer();
      if (this.eligible) this.scheduleNext(this.staggerDelayMs);
      return;
    }
    // The first page that loads starts the warmup; after a failure, the next one resumes it.
    if (this.eligible && (!this.started || resumed)) {
      this.scheduleNext(this.started ? this.staggerDelayMs : this.initialDelayMs);
    }
  }

  /** The tab's page failed: it no longer counts as loaded, and nothing warms until a page loads. */
  markFailed(tab: NativeTabId): void {
    this.loaded.delete(tab);
    this.paused = true;
    if (this.inFlight === tab) this.inFlight = null;
    // The next tab waits; a tab still warming keeps going and resumes it once loaded.
    if (this.inFlight === null) this.clearTimer();
  }

  /** Signed out, or the tabs were rebuilt: start over. */
  reset(): void {
    this.clearTimer();
    this.eligible = false;
    this.started = false;
    this.warmed = new Set();
    this.loaded = new Set();
    this.inFlight = null;
    this.paused = false;
  }

  private next(): NativeTabId | null {
    return NATIVE_TAB_ORDER.find((tab) => !this.warmed.has(tab)) ?? null;
  }

  private scheduleNext(delayMs: number): void {
    if (!this.eligible || this.paused || this.loaded.size === 0) return;
    if (this.inFlight !== null || this.timer !== null || !this.next()) return;
    this.timer = this.timers.set(() => {
      this.timer = null;
      const target = this.eligible ? this.next() : null;
      if (!target) return;
      this.started = true;
      this.warmed.add(target);
      this.onWarmTab(target);
      if (this.loaded.has(target)) {
        this.scheduleNext(this.staggerDelayMs);
        return;
      }
      this.inFlight = target;
      this.armTimeout(target);
    }, delayMs);
  }

  private armTimeout(target: NativeTabId): void {
    this.clearTimer();
    this.timer = this.timers.set(() => {
      this.timer = null;
      if (this.inFlight !== target) return;
      this.inFlight = null;
      if (this.eligible) this.scheduleNext(this.staggerDelayMs);
    }, this.maxWaitPerTabMs);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    this.timers.clear(this.timer);
    this.timer = null;
  }
}
