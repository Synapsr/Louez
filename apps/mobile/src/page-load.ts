/**
 * When a WebView's page counts as loaded or failed. Pure (no React Native
 * import) so it runs under `node --test`.
 *
 * - Android reports a failed load as an end of load first, then the error
 *   (react-native-webview emits the end itself before the error): an end of
 *   load counts there only once no error followed within `settleMs`. iOS
 *   sends the error first, so its end of load counts at once.
 * - A main document answered with a server error (5xx) failed too: the
 *   server's error page is no dashboard page, and the other tabs would fail
 *   the same way.
 * - Once failed, nothing counts until `reset()` (a fresh WebView).
 */
import { isPageFailure } from "./load-error";
import type { Timers } from "./warmup";

const systemTimers = {
  set: (callback: () => void, ms: number) => setTimeout(callback, ms),
  clear: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
};

/** What react-native-webview hands `onLoadEnd`: an error event carries a `code`. */
export interface LoadEndEvent {
  url: string;
  code?: number;
}

export interface LoadErrorEvent {
  code: number;
  description?: string;
  domain?: string;
}

export interface PageLoadOptions {
  platform: "ios" | "android";
  /** How long an Android end of load waits for an error that would follow it. */
  settleMs?: number;
  timers?: Timers;
}

/** A main document's HTTP status that means the server failed, not the page. */
export const isServerError = (statusCode: number): boolean =>
  statusCode >= 500 && statusCode <= 599;

export class PageLoad {
  private readonly platform: "ios" | "android";
  private readonly settleMs: number;
  private readonly timers: Timers;
  private failed = false;
  private timer: unknown = null;

  constructor(options: PageLoadOptions) {
    this.platform = options.platform;
    this.settleMs = options.settleMs ?? 300;
    this.timers = options.timers ?? systemTimers;
  }

  get hasFailed(): boolean {
    return this.failed;
  }

  /**
   * `onLoadEnd`. True when a page ended without an error so far (the
   * caller may show it); `onLoaded` runs once that is confirmed.
   */
  loadEnd(event: LoadEndEvent, onLoaded: (url: string) => void): boolean {
    if (this.failed || typeof event.code === "number") return false;
    this.cancel();
    if (this.platform === "ios") {
      onLoaded(event.url);
      return true;
    }
    this.timer = this.timers.set(() => {
      this.timer = null;
      if (!this.failed) onLoaded(event.url);
    }, this.settleMs);
    return true;
  }

  /**
   * `onError`. True when it fails the page (a page failure, not a
   * navigation the system cancelled): the caller shows the error view.
   */
  error(event: LoadErrorEvent): boolean {
    return isPageFailure(this.platform, event) && this.fail();
  }

  /** `onHttpError` (main document only). True when it fails the page: a server error. */
  httpError(event: { statusCode: number }): boolean {
    return isServerError(event.statusCode) && this.fail();
  }

  /** A fresh WebView: nothing failed, nothing waits. */
  reset(): void {
    this.cancel();
    this.failed = false;
  }

  /** True the first time. */
  private fail(): boolean {
    this.cancel();
    if (this.failed) return false;
    this.failed = true;
    return true;
  }

  private cancel(): void {
    if (this.timer === null) return;
    this.timers.clear(this.timer);
    this.timer = null;
  }
}
