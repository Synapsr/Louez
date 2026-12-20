import type { PostHog } from "posthog-js";

import { parseOpenReplayIngestPoint } from "./ingest-point";

/**
 * Links an OpenReplay session and PostHog both ways: PostHog keeps the replay's
 * URL (a super property on every event and, for a signed-in user, the first
 * and last replays on the person), and OpenReplay keeps the PostHog distinct
 * id as session metadata.
 */

/** The OpenReplay metadata key; it must be declared in the project's Metadata settings. */
export const openReplayPostHogDistinctIdKey = "posthogDistinctId";

export const openReplaySessionUrlProperties = {
  event: "openreplay_session_url",
  lastSession: "openreplay_last_session_url",
  firstSession: "openreplay_first_session_url",
} as const;

/** OpenReplay Cloud ingests on this host and replays on its app, as the tracker itself assumes. */
const OPENREPLAY_CLOUD_INGEST_HOST = "api.openreplay.com";
const OPENREPLAY_CLOUD_UI_URL = "https://app.openreplay.com";

/**
 * Where this deployment's sessions are replayed: `NEXT_PUBLIC_OPENREPLAY_UI_URL`
 * when set. Otherwise, OpenReplay Cloud's app for its ingest point, and for a
 * self-hosted instance its own address, the ingest point without `/ingest`.
 * Undefined while OpenReplay is not configured.
 */
export const resolveOpenReplayUiUrl = ({
  uiUrl,
  ingestPoint,
}: {
  uiUrl: string | undefined;
  ingestPoint: string | undefined;
}): string | undefined => {
  if (uiUrl) {
    return uiUrl.replace(/\/+$/, "");
  }

  const ingest = parseOpenReplayIngestPoint(ingestPoint);
  if (!ingest) {
    return undefined;
  }

  return ingest.hostname === OPENREPLAY_CLOUD_INGEST_HOST
    ? OPENREPLAY_CLOUD_UI_URL
    : `${ingest.origin}${ingest.basePath.replace(/\/ingest$/, "")}`;
};

type OpenReplaySessionInfo = {
  /** Typed a string by the tracker, but kept as the ingest point sends it: a number too. */
  projectID?: string | number;
  sessionID?: string;
};

const projectIdOf = (projectID: string | number | undefined): string | undefined =>
  typeof projectID === "number"
    ? Number.isSafeInteger(projectID) && projectID >= 0
      ? String(projectID)
      : undefined
    : projectID || undefined;

/**
 * A session's replay page in the OpenReplay UI, in the tracker's own format:
 * `<UI>/<project id>/session/<session id>`. It is built from the session's ids
 * rather than read from `tracker.getSessionURL()`: the tracker only replaces a
 * trailing `ingest` in its ingest point, so behind the app's proxy it returns
 * `<page origin>/api/openreplay` unchanged, with neither id.
 */
export const resolveOpenReplaySessionUrl = (
  uiUrl: string,
  session: OpenReplaySessionInfo | null,
): string | undefined => {
  const projectId = projectIdOf(session?.projectID);

  return projectId && session?.sessionID
    ? `${uiUrl}/${encodeURIComponent(projectId)}/session/${encodeURIComponent(session.sessionID)}`
    : undefined;
};

/**
 * `auth`: a visitor not signed in yet (sign-in, sign-up). The replay goes on
 * their events only: no person property, so no person profile before sign-up.
 * `dashboard`: a signed-in user, whose person also keeps the first and last replay.
 */
export type OpenReplayLinkSurface = "auth" | "dashboard";

type PostHogLinkClient = Pick<
  PostHog,
  "__loaded" | "has_opted_out_capturing" | "get_distinct_id" | "register" | "setPersonProperties"
>;

type OpenReplayLinkTracker = {
  getSessionInfo: () => OpenReplaySessionInfo | null;
  setMetadata: (key: string, value: string) => void;
};

/** What PostHog keeps for a session: the super property and the person properties. */
export const buildOpenReplaySessionProperties = (sessionUrl: string) => ({
  superProperties: { [openReplaySessionUrlProperties.event]: sessionUrl },
  set: { [openReplaySessionUrlProperties.lastSession]: sessionUrl },
  setOnce: { [openReplaySessionUrlProperties.firstSession]: sessionUrl },
});

/**
 * Returns a linker that sends each (surface, person, session) once: called
 * again when PostHog finishes loading or identifies the user, or when
 * OpenReplay starts a new session, it links what changed. It sends nothing while PostHog is not loaded or the visitor opted
 * out of capturing, and nothing before OpenReplay has a session.
 */
export const createOpenReplayPostHogLinker = () => {
  let linkedKey: string | undefined;

  return ({
    posthog,
    tracker,
    surface,
    uiUrl,
  }: {
    posthog: PostHogLinkClient;
    tracker: OpenReplayLinkTracker;
    surface: OpenReplayLinkSurface;
    uiUrl: string;
  }) => {
    if (!posthog.__loaded || posthog.has_opted_out_capturing()) {
      return false;
    }

    const sessionUrl = resolveOpenReplaySessionUrl(uiUrl, tracker.getSessionInfo());
    const distinctId = posthog.get_distinct_id();

    if (!sessionUrl || !distinctId) {
      return false;
    }

    const key = [surface, distinctId, sessionUrl].join("\n");
    if (key === linkedKey) {
      return false;
    }

    const { superProperties, set, setOnce } = buildOpenReplaySessionProperties(sessionUrl);
    posthog.register(superProperties);
    if (surface === "dashboard") {
      posthog.setPersonProperties(set, setOnce);
    }
    tracker.setMetadata(openReplayPostHogDistinctIdKey, distinctId);
    linkedKey = key;

    return true;
  };
};

export const linkOpenReplaySessionToPostHog = createOpenReplayPostHogLinker();
