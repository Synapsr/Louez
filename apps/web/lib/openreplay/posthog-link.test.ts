import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { notifyPostHogIdentityChange, onPostHogIdentityChange } from "@/lib/posthog-client";

import {
  buildOpenReplaySessionProperties,
  createOpenReplayPostHogLinker,
  openReplayPostHogDistinctIdKey,
  resolveOpenReplaySessionUrl,
  resolveOpenReplayUiUrl,
} from "./posthog-link";

// A replay and its PostHog visitor point at each other, sent once per surface,
// person and session, never past PostHog's opt-out, with the replay's address
// in the OpenReplay UI, never the app's proxy. Before sign-in, no person profile.

const uiUrl = "https://replay.example.com";
const sessionUrl = "https://replay.example.com/3/session/7311";

type FakeOptions = {
  loaded?: boolean;
  optedOut?: boolean;
  distinctId?: string;
  /** `null`: OpenReplay has no session yet. */
  session?: { projectID?: string | number; sessionID?: string } | null;
};

type FakeCalls = {
  register: unknown[];
  setPersonProperties: unknown[][];
  setMetadata: unknown[][];
};

const noCalls: FakeCalls = { register: [], setPersonProperties: [], setMetadata: [] };

const createFakes = ({
  loaded = true,
  optedOut = false,
  distinctId = "user_1",
  session = { projectID: "3", sessionID: "7311" },
}: FakeOptions = {}) => {
  const calls: FakeCalls = { register: [], setPersonProperties: [], setMetadata: [] };
  const state = { loaded, distinctId, session };

  const posthog = {
    get __loaded() {
      return state.loaded;
    },
    has_opted_out_capturing: () => optedOut,
    get_distinct_id: () => state.distinctId,
    register: (properties: Record<string, unknown>) => {
      calls.register.push(properties);
    },
    setPersonProperties: (set?: Record<string, unknown>, setOnce?: Record<string, unknown>) => {
      calls.setPersonProperties.push([set, setOnce]);
    },
  };
  const tracker = {
    getSessionInfo: () => state.session,
    // What the tracker answers behind the app's proxy: its ingest point, without the ids.
    getSessionURL: () => "https://app.example.com/api/openreplay",
    setMetadata: (key: string, value: string) => {
      calls.setMetadata.push([key, value]);
    },
  };

  return { posthog, tracker, calls, state };
};

describe("the OpenReplay UI's address", () => {
  test("a self-hosted instance replays where it ingests, without /ingest", () => {
    for (const ingestPoint of [
      "https://replay.example.com/ingest",
      "https://replay.example.com/ingest/",
    ]) {
      assert.equal(resolveOpenReplayUiUrl({ uiUrl: undefined, ingestPoint }), uiUrl);
    }
    assert.equal(
      resolveOpenReplayUiUrl({
        uiUrl: undefined,
        ingestPoint: "https://tools.example.org/openreplay/ingest",
      }),
      "https://tools.example.org/openreplay",
    );
  });

  test("OpenReplay Cloud replays on its app", () => {
    for (const ingestPoint of ["https://api.openreplay.com/ingest", "https://api.openreplay.com"]) {
      assert.equal(
        resolveOpenReplayUiUrl({ uiUrl: undefined, ingestPoint }),
        "https://app.openreplay.com",
      );
    }
  });

  test("NEXT_PUBLIC_OPENREPLAY_UI_URL wins over the ingest point", () => {
    assert.equal(
      resolveOpenReplayUiUrl({
        uiUrl: "https://replays.example.org/",
        ingestPoint: "https://ingest.example.org/ingest",
      }),
      "https://replays.example.org",
    );
  });

  test("an ingest point that already is the public UI's address is kept", () => {
    assert.equal(resolveOpenReplayUiUrl({ uiUrl: undefined, ingestPoint: uiUrl }), uiUrl);
  });

  test("none while OpenReplay is not configured", () => {
    for (const ingestPoint of [undefined, "", "ftp://replay.example.com/ingest"]) {
      assert.equal(resolveOpenReplayUiUrl({ uiUrl: undefined, ingestPoint }), undefined);
    }
  });
});

describe("a session's replay address", () => {
  test("follows the tracker's format, under the UI's address", () => {
    assert.equal(
      resolveOpenReplaySessionUrl(uiUrl, { projectID: "3", sessionID: "7311" }),
      sessionUrl,
    );
    assert.equal(
      resolveOpenReplaySessionUrl("https://app.openreplay.com", {
        projectID: "12",
        sessionID: "9001",
      }),
      "https://app.openreplay.com/12/session/9001",
    );
  });

  test("takes a project id sent as a number", () => {
    assert.equal(
      resolveOpenReplaySessionUrl(uiUrl, { projectID: 3, sessionID: "7311" }),
      sessionUrl,
    );
    assert.equal(
      resolveOpenReplaySessionUrl(uiUrl, { projectID: 0, sessionID: "7311" }),
      "https://replay.example.com/0/session/7311",
    );
  });

  test("none before OpenReplay has a session, or with no usable project id", () => {
    for (const session of [
      null,
      {},
      { projectID: "3" },
      { sessionID: "7311" },
      { projectID: "", sessionID: "7311" },
      { projectID: -1, sessionID: "7311" },
      { projectID: 1.5, sessionID: "7311" },
      { projectID: Number.NaN, sessionID: "7311" },
      { projectID: 2 ** 53, sessionID: "7311" },
    ]) {
      assert.equal(resolveOpenReplaySessionUrl(uiUrl, session), undefined, JSON.stringify(session));
    }
  });
});

describe("OpenReplay session properties", () => {
  test("the last session is overwritten, the first one is kept", () => {
    assert.deepEqual(buildOpenReplaySessionProperties(sessionUrl), {
      superProperties: { openreplay_session_url: sessionUrl },
      set: { openreplay_last_session_url: sessionUrl },
      setOnce: { openreplay_first_session_url: sessionUrl },
    });
  });
});

describe("linking OpenReplay and PostHog", () => {
  test("on the dashboard, sends the replay to PostHog's person and the distinct id to OpenReplay", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls } = createFakes();

    assert.equal(link({ posthog, tracker, surface: "dashboard", uiUrl }), true);
    assert.deepEqual(calls.register, [{ openreplay_session_url: sessionUrl }]);
    assert.deepEqual(calls.setPersonProperties, [
      [{ openreplay_last_session_url: sessionUrl }, { openreplay_first_session_url: sessionUrl }],
    ]);
    assert.deepEqual(calls.setMetadata, [[openReplayPostHogDistinctIdKey, "user_1"]]);
  });

  test("before sign-in, puts the replay on events only, without a person property", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls } = createFakes({ distinctId: "anonymous_1" });

    assert.equal(link({ posthog, tracker, surface: "auth", uiUrl }), true);
    assert.deepEqual(calls.register, [{ openreplay_session_url: sessionUrl }]);
    assert.deepEqual(calls.setPersonProperties, []);
    assert.deepEqual(calls.setMetadata, [[openReplayPostHogDistinctIdKey, "anonymous_1"]]);
  });

  test("sends the replay's address in the OpenReplay UI, never the app's proxy", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls } = createFakes();

    link({ posthog, tracker, surface: "dashboard", uiUrl: "https://app.openreplay.com" });

    const sent = JSON.stringify(calls);
    assert.match(sent, /https:\/\/app\.openreplay\.com\/3\/session\/7311/);
    assert.doesNotMatch(sent, /api\/openreplay/);
  });

  test("sends a pair once, and again when the session or the person changes", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls, state } = createFakes();
    const options = { posthog, tracker, surface: "dashboard", uiUrl } as const;

    link(options);
    assert.equal(link(options), false);
    assert.equal(calls.setPersonProperties.length, 1);

    state.session = { projectID: "3", sessionID: "7312" };
    assert.equal(link(options), true);

    state.distinctId = "user_2";
    assert.equal(link(options), true);

    assert.equal(calls.setPersonProperties.length, 3);
    assert.deepEqual(calls.setMetadata.at(-1), [openReplayPostHogDistinctIdKey, "user_2"]);
  });

  test("a sign-up links again once identified: the person gets the replay begun before", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls, state } = createFakes({ distinctId: "anonymous_1" });

    assert.equal(link({ posthog, tracker, surface: "auth", uiUrl }), true);

    // Onboarding mounts before PostHog identifies the new user.
    assert.equal(link({ posthog, tracker, surface: "dashboard", uiUrl }), true);
    state.distinctId = "user_1";
    assert.equal(link({ posthog, tracker, surface: "dashboard", uiUrl }), true);

    assert.deepEqual(calls.setPersonProperties.at(-1), [
      { openreplay_last_session_url: sessionUrl },
      { openreplay_first_session_url: sessionUrl },
    ]);
    assert.deepEqual(calls.setMetadata.at(-1), [openReplayPostHogDistinctIdKey, "user_1"]);
    assert.deepEqual(calls.register.at(-1), { openreplay_session_url: sessionUrl });
  });

  test("a returning user signing in gets the person properties the sign-in page left out", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls } = createFakes({ distinctId: "user_1" });

    link({ posthog, tracker, surface: "auth", uiUrl });
    assert.equal(link({ posthog, tracker, surface: "dashboard", uiUrl }), true);
    assert.equal(calls.setPersonProperties.length, 1);
  });

  test("sends nothing while PostHog is not loaded or the visitor opted out", () => {
    for (const fakes of [createFakes({ loaded: false }), createFakes({ optedOut: true })]) {
      const link = createOpenReplayPostHogLinker();

      assert.equal(link({ ...fakes, surface: "dashboard", uiUrl }), false);
      assert.deepEqual(fakes.calls, noCalls);
    }
  });

  test("links a session whose project id the ingest point sent as a number", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls } = createFakes({
      session: { projectID: 3, sessionID: "7311" },
    });

    assert.equal(link({ posthog, tracker, surface: "dashboard", uiUrl }), true);
    assert.deepEqual(calls.register, [{ openreplay_session_url: sessionUrl }]);
  });

  test("sends nothing before OpenReplay has a session", () => {
    const link = createOpenReplayPostHogLinker();
    const fakes = createFakes({ session: null });

    assert.equal(link({ ...fakes, surface: "dashboard", uiUrl }), false);
    assert.deepEqual(fakes.calls, noCalls);
  });
});

describe("linking again when PostHog's identity changes", () => {
  test("a session that started before PostHog loaded is linked once it has loaded", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls, state } = createFakes({ loaded: false });
    const stop = onPostHogIdentityChange(() => link({ posthog, tracker, surface: "auth", uiUrl }));

    try {
      assert.equal(link({ posthog, tracker, surface: "auth", uiUrl }), false);

      state.loaded = true;
      notifyPostHogIdentityChange();

      assert.deepEqual(calls.register, [{ openreplay_session_url: sessionUrl }]);
    } finally {
      stop();
    }
  });

  test("identification links the replay to the person, and stops once unsubscribed", () => {
    const link = createOpenReplayPostHogLinker();
    const { posthog, tracker, calls, state } = createFakes({ distinctId: "anonymous_1" });
    const stop = onPostHogIdentityChange(() =>
      link({ posthog, tracker, surface: "dashboard", uiUrl }),
    );

    link({ posthog, tracker, surface: "dashboard", uiUrl });
    state.distinctId = "user_1";
    notifyPostHogIdentityChange();
    assert.deepEqual(calls.setMetadata.at(-1), [openReplayPostHogDistinctIdKey, "user_1"]);

    stop();
    state.distinctId = "user_2";
    notifyPostHogIdentityChange();
    assert.equal(calls.setMetadata.length, 2);
  });
});
