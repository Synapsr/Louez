import { nativeSessionFingerprint, type NativeSessionSummary } from "@/lib/native/session-summary";

/**
 * What the page knows of the session right now, for the app (`page` signal)
 * and the push registration. Two parts of the page say it: the document, as
 * the root layout read it when the page loaded or refreshed, and the
 * dashboard, as its layout renders the current store (a client navigation to
 * the dashboard after creating a store or accepting an invitation changes the
 * store without a new document). The newest word wins; saying the same thing
 * again changes nothing.
 */

export type NativeSessionSource = "document" | "dashboard";

let current: NativeSessionSummary | null = null;
const said = new Map<NativeSessionSource, string>();
const listeners = new Set<() => void>();

export function publishNativeSession(
  source: NativeSessionSource,
  session: NativeSessionSummary,
): void {
  const fingerprint = nativeSessionFingerprint(session);
  if (said.get(source) === fingerprint) return;
  said.set(source, fingerprint);
  if (current && nativeSessionFingerprint(current) === fingerprint) return;
  current = session;
  for (const listener of listeners) listener();
}

/** The newest session the page said, or null before any. */
export function getNativeSession(): NativeSessionSummary | null {
  return current;
}

export function subscribeNativeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Forgets everything said, for tests. */
export function resetNativeSession(): void {
  current = null;
  said.clear();
}
