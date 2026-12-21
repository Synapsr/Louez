import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * The version this tab loaded. Inlined at build (docker/Dockerfile.web always
 * sets it: the commit, or the build's time), so it stays the old one once the
 * server has moved on. Unset outside an image (`next dev`): nothing to compare.
 */
export const LOADED_APP_VERSION: string | undefined =
  process.env.NEXT_PUBLIC_APP_VERSION || undefined;

const CHUNK_LOAD_FAILURE =
  /Loading chunk [\w-]+ failed|Failed to load chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

/**
 * How sure a failure is to come from a tab older than the server:
 * - `refused`: the server no longer knows the server action (a redeploy gives
 *   each one a new id). Nothing ran, so a reload then a retry is safe.
 * - `unverified`: a chunk did not load, the old build's after a redeploy, or
 *   the network's. The notice compares the versions before saying anything.
 */
export type StaleBuildSignal = "refused" | "unverified";

export function staleBuildSignal(error: unknown): StaleBuildSignal | null {
  if (unstable_isUnrecognizedActionError(error)) return "refused";
  if (error instanceof Error) {
    if (error.name === "UnrecognizedActionError") return "refused";
    if (error.name === "ChunkLoadError" || CHUNK_LOAD_FAILURE.test(error.message)) {
      return "unverified";
    }
    return null;
  }
  return typeof error === "string" && CHUNK_LOAD_FAILURE.test(error) ? "unverified" : null;
}

export function isStaleBuildError(error: unknown): boolean {
  return staleBuildSignal(error) !== null;
}

type Listener = (signal: StaleBuildSignal) => void;

const listeners = new Set<Listener>();
let lastSignal: StaleBuildSignal | null = null;

/** Tells the new-version notice (components/shared/new-version-notice.tsx) a call failed. */
export function reportStaleBuild(signal: StaleBuildSignal): void {
  if (lastSignal !== "refused") lastSignal = signal;
  for (const listener of listeners) listener(signal);
}

/** Reports the failure when it may come from an older build; says whether it did. */
export function reportIfStaleBuild(error: unknown): boolean {
  const signal = staleBuildSignal(error);
  if (signal) reportStaleBuild(signal);
  return signal !== null;
}

/** Subscribes to failures, the strongest one already reported included. */
export function onStaleBuild(listener: Listener): () => void {
  listeners.add(listener);
  if (lastSignal) listener(lastSignal);
  return () => {
    listeners.delete(listener);
  };
}
