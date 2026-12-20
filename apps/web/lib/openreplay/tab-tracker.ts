/**
 * The tab's one OpenReplay tracker, across the surfaces of a visit. The tracker
 * refuses a second instance in a window, so the tab keeps the first one built
 * and the project it records into. A surface of that project (the sign-in
 * pages, then the dashboard) carries on the same recording. A surface of
 * another project, or one without OpenReplay, stops it: its pages are never
 * recorded into the tab's project, under that project's masking. Coming back
 * to the tab's project starts the tracker again.
 */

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
  __louezOpenReplayStartPromise?: Promise<unknown>;
}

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
 * The tab's tracker for a surface recording into `projectKey`, built on the
 * tab's first call and started unless it already is. Null, with nothing
 * started, when the surface records nothing (no `projectKey`), when it records
 * into another project than the tab's tracker (which is then stopped), when
 * it unmounted meanwhile, or when the tracker does not start (Do Not Track).
 */
export const startTabTracker = async <Tracker extends TabTracker>({
  tab,
  projectKey,
  createTracker,
  startTracker,
  isMounted,
}: {
  tab: OpenReplayTab<Tracker>;
  projectKey: string | undefined;
  createTracker: (projectKey: string) => Promise<Tracker>;
  startTracker: (tracker: Tracker) => Promise<unknown>;
  isMounted: () => boolean;
}): Promise<Tracker | null> => {
  if (
    tab.__louezOpenReplayProjectKey !== undefined &&
    tab.__louezOpenReplayProjectKey !== projectKey
  ) {
    await stopTabTracker(tab);
    return null;
  }
  if (!projectKey) {
    return null;
  }

  if (!tab.__louezOpenReplayTrackerPromise) {
    tab.__louezOpenReplayProjectKey = projectKey;
    tab.__louezOpenReplayTrackerPromise = createTracker(projectKey).then((tracker) => {
      tracker.use((app) => app?.attachStartCallback(notifyOpenReplaySessionStart, true));
      tab.__louezOpenReplayTracker = tracker;
      return tracker;
    });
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
