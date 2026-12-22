/**
 * Why Google gave no details for a place.
 * - `gone`: Google no longer knows this id (the listing was removed, merged or
 *   replaced). It never comes back: the store must link its listing again.
 * - `temporary`: a quota, a refusal or a network error.
 */
export type PlaceFailure = "gone" | "temporary";

/** How long a place that failed is left alone before Google is asked again. */
const RETRY_AFTER_MS: Record<PlaceFailure, number> = {
  gone: 24 * 60 * 60 * 1000,
  temporary: 5 * 60 * 1000,
};

const GONE_STATUSES = new Set(["NOT_FOUND", "INVALID_REQUEST", "ZERO_RESULTS"]);

export const toPlaceFailure = (status: string | undefined): PlaceFailure =>
  status !== undefined && GONE_STATUSES.has(status) ? "gone" : "temporary";

interface RememberedFailure {
  failure: PlaceFailure;
  retryAt: number;
}

// Kept by this process, one entry per place that fails: a storefront visit must
// not ask Google again for an answer it already gave. On globalThis, so the
// storefront, the settings and the nightly job read the same one. A restart
// forgets it, at the cost of one call per place.
const REGISTRY = Symbol.for("louez.google-places.failures");
const getRegistry = (): Map<string, RememberedFailure> => {
  const existing: unknown = Reflect.get(globalThis, REGISTRY);
  if (existing instanceof Map) return existing;
  const created = new Map<string, RememberedFailure>();
  Reflect.set(globalThis, REGISTRY, created);
  return created;
};
const failures = getRegistry();

export const rememberPlaceFailure = (
  placeId: string,
  failure: PlaceFailure,
  now = Date.now(),
): void => {
  failures.set(placeId, { failure, retryAt: now + RETRY_AFTER_MS[failure] });
};

export const forgetPlaceFailure = (placeId: string): void => {
  failures.delete(placeId);
};

/** The failure still remembered for a place, or null once Google may be asked again. */
export const getPlaceFailure = (placeId: string, now = Date.now()): PlaceFailure | null => {
  const remembered = failures.get(placeId);
  if (!remembered) return null;
  if (remembered.retryAt > now) return remembered.failure;
  failures.delete(placeId);
  return null;
};

/** Whether Google is known to have dropped the listing a store links to. Asks nothing. */
export const isPlaceGone = (placeId: string | null | undefined): boolean =>
  placeId ? getPlaceFailure(placeId) === "gone" : false;
