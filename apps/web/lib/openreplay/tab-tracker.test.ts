import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { createOpenReplayPostHogLinker } from "./posthog-link";
import {
  onOpenReplaySessionStart,
  releaseTabTracker,
  startTabTracker,
  TAB_TRACKER_STOP_DELAY_MS,
  type OpenReplayPrivacyProfile,
  type OpenReplayTab,
} from "./tab-tracker";

// One tracker per tab: a surface of its project and privacy profile carries on
// its recording, a surface of another project or profile, or without
// OpenReplay, stops it, and so does leaving the last surface for a page
// without one, once a grace window has passed. A surface gone before the
// tracker is built starts nothing, and each start of the tracker reaches the
// start listeners, attached once.

/** Lets the promises already settled run their callbacks. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

type FakeTracker = ReturnType<typeof createFakeTracker>;

const createFakeTracker = () => {
  const startCallbacks: (() => void)[] = [];
  const tracker = {
    starts: 0,
    stops: 0,
    uses: 0,
    session: { projectID: "3", sessionID: "7311" },
    stop: () => {
      tracker.stops += 1;
    },
    use: <T>(
      fn: (app: { attachStartCallback(callback: () => void, useSafe?: boolean): void } | null) => T,
    ) => {
      tracker.uses += 1;
      return fn({ attachStartCallback: (callback) => startCallbacks.push(callback) });
    },
    getSessionInfo: () => tracker.session,
    setMetadata: () => undefined,
    /** What the tracker does on each start, its first one and those it makes by itself. */
    fireStart: () => {
      for (const callback of startCallbacks) {
        callback();
      }
    },
    startCallbacks,
  };
  return tracker;
};

const createTab = () => {
  const tab: OpenReplayTab<FakeTracker> = {};
  const tracker = createFakeTracker();
  const created: [string, OpenReplayPrivacyProfile][] = [];
  let resolveCreation: (() => void) | undefined;
  let creationHeld = false;

  /** Mounts a surface recording into `projectKey`, as the provider does. */
  const mount = (
    projectKey: string | undefined,
    {
      privacyProfile = "dashboard",
      start = () => Promise.resolve(),
    }: { privacyProfile?: OpenReplayPrivacyProfile; start?: () => Promise<unknown> } = {},
  ) => {
    const surface = { mounted: true };
    const result = startTabTracker({
      tab,
      projectKey,
      privacyProfile,
      createTracker: async (key, profile) => {
        created.push([key, profile]);
        if (creationHeld) {
          await new Promise<void>((resolve) => {
            resolveCreation = resolve;
          });
        }
        return tracker;
      },
      startTracker: async (started) => {
        started.starts += 1;
        started.fireStart();
        return start();
      },
      isMounted: () => surface.mounted,
    });
    return {
      result,
      unmount: () => {
        surface.mounted = false;
        releaseTabTracker(tab);
      },
    };
  };

  return {
    tab,
    tracker,
    created,
    mount,
    holdCreation: () => {
      creationHeld = true;
    },
    releaseCreation: () => resolveCreation?.(),
  };
};

describe("the tab's OpenReplay tracker", () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ["setTimeout"] });
  });
  afterEach(() => {
    mock.timers.reset();
  });

  test("carries one recording from the sign-in pages into the dashboard", async () => {
    const { tracker, created, mount } = createTab();

    const auth = mount("dashboard-project");
    assert.equal(await auth.result, tracker);
    auth.unmount();

    const dashboard = mount("dashboard-project");
    assert.equal(await dashboard.result, tracker);

    assert.deepEqual(created, [["dashboard-project", "dashboard"]]);
    assert.equal(tracker.starts, 1);
    assert.equal(tracker.stops, 0);
  });

  test("keeps one recording when the dashboard mounts within the grace window", async () => {
    const { tracker, mount } = createTab();

    // A route transition leaves the sign-in pages before the dashboard mounts.
    const auth = mount("dashboard-project");
    await auth.result;
    auth.unmount();
    mock.timers.tick(TAB_TRACKER_STOP_DELAY_MS - 1);
    const dashboard = mount("dashboard-project");
    assert.equal(await dashboard.result, tracker);

    // Or mounts the dashboard first.
    const onboarding = mount("dashboard-project");
    await onboarding.result;
    dashboard.unmount();

    mock.timers.tick(TAB_TRACKER_STOP_DELAY_MS * 2);
    await flush();
    assert.equal(tracker.starts, 1);
    assert.equal(tracker.stops, 0);
  });

  test("stops once the grace window passes on a page without OpenReplay", async () => {
    const { tracker, mount } = createTab();

    const dashboard = mount("dashboard-project");
    await dashboard.result;
    dashboard.unmount();

    mock.timers.tick(TAB_TRACKER_STOP_DELAY_MS - 1);
    await flush();
    assert.equal(tracker.stops, 0);

    mock.timers.tick(1);
    await flush();
    assert.equal(tracker.stops, 1);

    // Back on a surface of its project, the tracker starts again.
    assert.equal(await mount("dashboard-project").result, tracker);
    assert.equal(tracker.starts, 2);
  });

  test("stops a start still running when its surface leaves for a page without OpenReplay", async () => {
    const { tracker, mount } = createTab();
    let finishStart: (() => void) | undefined;

    const dashboard = mount("dashboard-project", {
      start: () =>
        new Promise<void>((resolve) => {
          finishStart = resolve;
        }),
    });
    await flush();
    dashboard.unmount();

    mock.timers.tick(TAB_TRACKER_STOP_DELAY_MS);
    await flush();
    assert.equal(tracker.starts, 1);
    assert.equal(tracker.stops, 0);

    finishStart?.();
    assert.equal(await dashboard.result, null);
    await flush();
    assert.equal(tracker.stops, 1);
  });

  test("never records a store under the dashboard's masking, even with the same project key", async () => {
    const { tracker, created, mount } = createTab();

    const dashboard = mount("shared-project");
    assert.equal(await dashboard.result, tracker);
    dashboard.unmount();

    const storefront = mount("shared-project", { privacyProfile: "storefront" });
    assert.equal(await storefront.result, null);
    assert.equal(tracker.stops, 1);
    assert.equal(tracker.starts, 1);
    assert.deepEqual(created, [["shared-project", "dashboard"]]);
  });

  test("starts nothing for a surface gone before its tracker is built", async () => {
    const { tab, tracker, mount, holdCreation, releaseCreation } = createTab();
    holdCreation();

    const auth = mount("dashboard-project");
    auth.unmount();
    releaseCreation();

    assert.equal(await auth.result, null);
    assert.equal(tracker.starts, 0);
    assert.equal(tab.__louezOpenReplayStartPromise, undefined);

    // The next surface of the project starts the tracker built meanwhile.
    assert.equal(await mount("dashboard-project").result, tracker);
    assert.equal(tracker.starts, 1);
  });

  test("stops on a surface of another project, and starts again back on its own", async () => {
    const { tracker, created, mount } = createTab();

    const dashboard = mount("dashboard-project");
    await dashboard.result;
    dashboard.unmount();

    const storefront = mount("storefront-project");
    assert.equal(await storefront.result, null);
    assert.equal(tracker.stops, 1);
    storefront.unmount();

    assert.equal(await mount("dashboard-project").result, tracker);
    assert.deepEqual(created, [["dashboard-project", "dashboard"]]);
    assert.equal(tracker.starts, 2);
    assert.equal(tracker.stops, 1);
  });

  test("stops on a surface without OpenReplay", async () => {
    const { tracker, mount } = createTab();

    await mount("dashboard-project").result;

    assert.equal(await mount(undefined).result, null);
    assert.equal(tracker.stops, 1);
  });

  test("records nothing, and builds nothing, while no surface has OpenReplay", async () => {
    const { tracker, created, mount } = createTab();

    assert.equal(await mount(undefined).result, null);
    assert.deepEqual(created, []);
    assert.equal(tracker.stops, 0);
  });

  test("starts nothing when another project's surface replaces one whose tracker is being built", async () => {
    const { tracker, mount, holdCreation, releaseCreation } = createTab();
    holdCreation();

    const dashboard = mount("dashboard-project");
    dashboard.unmount();
    const storefront = mount("storefront-project");
    releaseCreation();

    assert.equal(await dashboard.result, null);
    assert.equal(await storefront.result, null);
    assert.equal(tracker.starts, 0);
  });

  test("stops a tracker once its start, still running, completes", async () => {
    const { tracker, mount } = createTab();
    let finishStart: (() => void) | undefined;

    const dashboard = mount("dashboard-project", {
      start: () =>
        new Promise<void>((resolve) => {
          finishStart = resolve;
        }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    dashboard.unmount();

    const storefront = mount("storefront-project");
    assert.equal(tracker.stops, 0);
    finishStart?.();

    assert.equal(await storefront.result, null);
    assert.equal(await dashboard.result, null);
    assert.equal(tracker.stops, 1);
  });

  test("records nothing when the tracker cannot start (Do Not Track)", async () => {
    const { tracker, mount } = createTab();

    const result = mount("dashboard-project", {
      start: () => Promise.reject(new Error("tracker is not active")),
    }).result;

    assert.equal(await result, null);
    assert.equal(tracker.starts, 1);
  });

  test("reaches the start listeners on each start, attached once to the tracker", async () => {
    const { tracker, mount } = createTab();
    let starts = 0;
    const stopListening = onOpenReplaySessionStart(() => {
      starts += 1;
    });

    try {
      const auth = mount("dashboard-project");
      await auth.result;
      auth.unmount();
      await mount("dashboard-project").result;

      assert.equal(tracker.uses, 1);
      assert.equal(tracker.startCallbacks.length, 1);
      assert.equal(starts, 1);

      // The tracker starts a new session by itself (expired token, session too long).
      tracker.fireStart();
      assert.equal(starts, 2);
    } finally {
      stopListening();
    }

    tracker.fireStart();
    assert.equal(starts, 2);
  });

  test("a new session started by the tracker is linked to PostHog again", async () => {
    const { tracker, mount } = createTab();
    const registered: unknown[] = [];
    const posthog = {
      __loaded: true,
      has_opted_out_capturing: () => false,
      get_distinct_id: () => "user_1",
      register: (properties: Record<string, unknown>) => {
        registered.push(properties);
      },
      setPersonProperties: () => undefined,
    };
    const link = createOpenReplayPostHogLinker();
    const uiUrl = "https://replay.example.com";

    const started = await mount("dashboard-project").result;
    assert.ok(started);
    const linkSession = () => link({ posthog, tracker: started, surface: "dashboard", uiUrl });
    linkSession();
    const stopListening = onOpenReplaySessionStart(linkSession);

    try {
      tracker.session = { projectID: "3", sessionID: "7312" };
      tracker.fireStart();
    } finally {
      stopListening();
    }

    assert.deepEqual(registered, [
      { openreplay_session_url: "https://replay.example.com/3/session/7311" },
      { openreplay_session_url: "https://replay.example.com/3/session/7312" },
    ]);
  });
});
