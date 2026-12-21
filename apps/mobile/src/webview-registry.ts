/**
 * The WebViews on screen, by screen, so the shell can reach the right one:
 * Android back, a tab tapped again, the app coming back to the foreground,
 * a notification, a closed full-screen page.
 */
import type { NativeToWebMessage } from "./bridge/protocol";
import type { ScreenKey } from "./shell-state";

export interface WebViewHandle {
  deliver(message: NativeToWebMessage): void;
  /** Loads a page of the dashboard (`/dashboard…`). */
  open(path: string): void;
  reload(): void;
  canGoBack(): boolean;
  goBack(): void;
  /** The dashboard page shown (`/dashboard/x?y`), or null before the first one. */
  currentPath(): string | null;
  /** A page of this WebView loaded (no error followed). */
  hasLoaded(): boolean;
  /** Empties the web engine's caches and, with `storage` on iOS, the pages' storage (every WebView's). */
  clearData(storage: boolean): void;
}

const handles = new Map<ScreenKey, WebViewHandle>();

export const webViews = {
  register(key: ScreenKey, handle: WebViewHandle): () => void {
    handles.set(key, handle);
    return () => {
      if (handles.get(key) === handle) handles.delete(key);
    };
  },
  get: (key: ScreenKey): WebViewHandle | undefined => handles.get(key),
  broadcast(message: NativeToWebMessage): void {
    for (const handle of handles.values()) handle.deliver(message);
  },
  clearData(storage: boolean): void {
    for (const handle of handles.values()) handle.clearData(storage);
  },
};
