/**
 * When a file the app handed to a viewer, a share target or the print
 * service is deleted. Pure (no React Native import) for `node --test`.
 *
 * - `now`: nothing reads it any more (iOS: the share sheet or the print
 *   dialog closed).
 * - `later`: something may still read it. Android viewers read the file
 *   through a content URI after the call returned, and iOS Quick Look reads
 *   it while it shows. It goes at the first of: `flush` (Android: the app is
 *   back in front; both: the person opened another file, so the viewer was
 *   closed, or signed out), or a time limit, reached with the app in front.
 */
export interface FileCleanupOptions<T> {
  remove(item: T): void;
  /** Whether the app is in front now. */
  isAppActive(): boolean;
  setTimer(run: () => void, ms: number): unknown;
  /** Longest a file waits, checked again while the app is in the background. */
  delayMs?: number;
}

export class FileCleanup<T> {
  private readonly pending = new Set<T>();
  private readonly delayMs: number;

  constructor(private readonly options: FileCleanupOptions<T>) {
    this.delayMs = options.delayMs ?? 10 * 60_000;
  }

  now(item: T): void {
    this.pending.delete(item);
    this.remove(item);
  }

  later(item: T): void {
    this.pending.add(item);
    const check = () => {
      if (!this.pending.has(item)) return;
      if (this.options.isAppActive()) this.now(item);
      else this.options.setTimer(check, this.delayMs);
    };
    this.options.setTimer(check, this.delayMs);
  }

  /** Every file waiting goes now. */
  flush(): void {
    // Deleting the entry being visited is safe in a Set.
    for (const item of this.pending) this.now(item);
  }

  get size(): number {
    return this.pending.size;
  }

  private remove(item: T): void {
    try {
      this.options.remove(item);
    } catch {
      // Already gone: the cache is the system's to clear anyway.
    }
  }
}
