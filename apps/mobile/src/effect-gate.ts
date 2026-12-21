/**
 * Runs each navigation's side effect (switch tab, open a browser, the
 * purchase alert) once. The same navigation can reach JavaScript twice: iOS
 * asks again for a redirect it already saw, and Android hands the decision
 * to JavaScript and may ask again after its wait timed out. A navigation is
 * known by its native lock id when Android gives one, else by its URL
 * within a short window.
 */
export class EffectGate {
  private readonly locks = new Set<number>();
  private readonly urls = new Map<string, number>();
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(windowMs = 1500, now: () => number = Date.now) {
    this.windowMs = windowMs;
    this.now = now;
  }

  /** True the first time a navigation is seen, false for its repeats. */
  claim(url: string, lockIdentifier?: number | null): boolean {
    if (typeof lockIdentifier === "number" && lockIdentifier > 0) {
      if (this.locks.has(lockIdentifier)) return false;
      if (this.locks.size >= 200) this.locks.clear();
      this.locks.add(lockIdentifier);
      return true;
    }
    const at = this.now();
    for (const [key, seen] of this.urls) {
      if (at - seen > this.windowMs) this.urls.delete(key);
    }
    if (this.urls.has(url)) return false;
    this.urls.set(url, at);
    return true;
  }
}
