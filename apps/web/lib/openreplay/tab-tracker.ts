/**
 * The tab's one OpenReplay tracker, across the surfaces of a visit. The tracker
 * refuses a second instance in a window, so the tab keeps the first one built,
 * with the project it records into and its privacy profile. A surface of both
 * (the sign-in pages, then the dashboard) carries on the same recording. A
 * surface of another project or profile, or one without OpenReplay, stops it:
 * its pages are never recorded into the tab's project, or under another
 * surface's masking. So does leaving the last surface for a page without one,
 * after a grace window. Coming back starts the tracker again.
 */

/**
 * A tracker's masking, fixed when it is built: `dashboard` for the sign-in
 * pages and the dashboard, `storefront` (private mode) for a store.
 */
export type OpenReplayPrivacyProfile = "dashboard" | "storefront";

/**
 * How long the tracker outlives the tab's last surface. A route transition
 * (the sign-in pages to the dashboard) mounts the next surface within it,
 * which keeps the recording whole: `stop()` keeps OpenReplay's session token,
 * but drops what the tracker has not sent yet, and the next start records a
 * new page.
 */
export const TAB_TRACKER_STOP_DELAY_MS = 2000;

/** What this lifecycle needs of the tracker (`@openreplay/tracker`). */
export interface TabTracker {
  stop(): unknown;
  use<T>(
    fn: (app: { attachStartCallback(callback: () => void, useSafe?: boolean): void } | null) => T,
  ): T;
}

/** Where the tab keeps its tracker: `window` in the browser. */
export interface OpenReplayTab<Tracker extends TabTracker> {
  __louezOpenReplayTracker?: Tracker;
  __louezOpenReplayTrackerPromise?: Promise<Tracker>;
  __louezOpenReplayProjectKey?: string;
  __louezOpenReplayPrivacyProfile?: OpenReplayPrivacyProfile;
  __louezOpenReplayStartPromise?: Promise<unknown>;
}

/** The tab's mounted surfaces, and the stop due once none is left. */
const tabSurfaces = new WeakMap<
  object,
  { mounted: number; pendingStop?: ReturnType<typeof setTimeout> }
>();

const surfacesOf = (tab: object) => {
  let surfaces = tabSurfaces.get(tab);
  if (!surfaces) {
    surfaces = { mounted: 0 };
    tabSurfaces.set(tab, surfaces);
  }
  return surfaces;
};

const sessionStartListeners = new Set<() => void>();

const notifyOpenReplaySessionStart = () => {
  for (const listener of sessionStartListeners) {
    listener();
  }
};

/**
 * Calls `listener` each time the tab's tracker starts, a new session included:
 * the tracker starts one by itself when the ingest point refuses its token, or
 * past a session's longest duration. Returns the unsubscribe function.
 */
export const onOpenReplaySessionStart = (listener: () => void) => {
  sessionStartListeners.add(listener);

  return () => {
    sessionStartListeners.delete(listener);
  };
};

const stopTabTracker = async <Tracker extends TabTracker>(tab: OpenReplayTab<Tracker>) => {
  const starting = tab.__louezOpenReplayStartPromise;
  if (!starting) {
    return;
  }

  tab.__louezOpenReplayStartPromise = undefined;
  const tracker = await tab.__louezOpenReplayTrackerPromise;
  await starting.catch(() => undefined);

  // A surface of the tab's project may have started it again meanwhile.
  if (tab.__louezOpenReplayStartPromise === undefined) {
    tracker?.stop();
  }
};

/**
 * Called as a surface mounts: the tab's tracker for a surface recording into
 * `projectKey` with `privacyProfile`, built on the tab's first call and started
 * unless it already is. A stop due since the tab's last surface left is
 * called off. Null, with nothing started, when the surface records nothing (no
 * `projectKey`), when it records into another project or with another profile
 * than the tab's tracker (which is then stopped), when it unmounted meanwhile,
 * or when the tracker does not start (Do Not Track).
 */
export const startTabTracker = async <Tracker extends TabTracker>({
  tab,
  projectKey,
  privacyProfile,
  createTracker,
  startTracker,
  isMounted,
}: {
  tab: OpenReplayTab<Tracker>;
  projectKey: string | undefined;
  privacyProfile: OpenReplayPrivacyProfile;
  createTracker: (projectKey: string, privacyProfile: OpenReplayPrivacyProfile) => Promise<Tracker>;
  startTracker: (tracker: Tracker) => Promise<unknown>;
  isMounted: () => boolean;
}): Promise<Tracker | null> => {
  const surfaces = surfacesOf(tab);
  surfaces.mounted += 1;
  clearTimeout(surfaces.pendingStop);
  surfaces.pendingStop = undefined;

  if (
    tab.__louezOpenReplayProjectKey !== undefined &&
    (tab.__louezOpenReplayProjectKey !== projectKey ||
      tab.__louezOpenReplayPrivacyProfile !== privacyProfile)
  ) {
    await stopTabTracker(tab);
    return null;
  }
  if (!projectKey) {
    return null;
  }

  if (!tab.__louezOpenReplayTrackerPromise) {
    tab.__louezOpenReplayProjectKey = projectKey;
    tab.__louezOpenReplayPrivacyProfile = privacyProfile;
    tab.__louezOpenReplayTrackerPromise = createTracker(projectKey, privacyProfile).then(
      (tracker) => {
        tracker.use((app) => app?.attachStartCallback(notifyOpenReplaySessionStart, true));
        tab.__louezOpenReplayTracker = tracker;
        return tracker;
      },
    );
  }

  const tracker = await tab.__louezOpenReplayTrackerPromise;
  if (!isMounted()) {
    return null;
  }

  tab.__louezOpenReplayStartPromise ??= startTracker(tracker);
  try {
    await tab.__louezOpenReplayStartPromise;
  } catch {
    // With Do Not Track on, the tracker has no app to start.
    return null;
  }

  return isMounted() ? tracker : null;
};

/**
 * Called as a surface unmounts. Once the tab has no surface left, its tracker
 * stops after `TAB_TRACKER_STOP_DELAY_MS`, a start still running included,
 * unless a surface mounts meanwhile.
 */
export const releaseTabTracker = <Tracker extends TabTracker>(tab: OpenReplayTab<Tracker>) => {
  const surfaces = surfacesOf(tab);
  surfaces.mounted = Math.max(0, surfaces.mounted - 1);
  if (surfaces.mounted > 0) {
    return;
  }

  clearTimeout(surfaces.pendingStop);
  surfaces.pendingStop = setTimeout(() => {
    surfaces.pendingStop = undefined;
    void stopTabTracker(tab);
  }, TAB_TRACKER_STOP_DELAY_MS);
};
