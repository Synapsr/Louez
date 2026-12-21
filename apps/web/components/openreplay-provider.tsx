"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

import { usePublicEnv } from "@/components/shared/public-env-provider";
import { markOpenReplayReady } from "@/lib/openreplay/client";
import { openReplayProxyPath, parseOpenReplayIngestPoint } from "@/lib/openreplay/ingest-point";
import {
  linkOpenReplaySessionToPostHog,
  resolveOpenReplayUiUrl,
} from "@/lib/openreplay/posthog-link";
import {
  onOpenReplaySessionStart,
  releaseTabTracker,
  startTabTracker,
  type OpenReplayPrivacyProfile,
} from "@/lib/openreplay/tab-tracker";
import { onPostHogIdentityChange } from "@/lib/posthog-client";
import type { PublicEnv } from "@/lib/validators/validator.public-env";

type OpenReplayTracker = InstanceType<Awaited<typeof import("@openreplay/tracker")>["default"]>;

/** `auth`: the sign-in, sign-up and password pages, before the dashboard. */
type OpenReplaySurface = "auth" | "dashboard" | "storefront";
type OpenReplayConfig = Pick<
  PublicEnv,
  | "NEXT_PUBLIC_OPENREPLAY_INGEST_POINT"
  | "NEXT_PUBLIC_OPENREPLAY_PROJECT_KEY"
  | "NEXT_PUBLIC_OPENREPLAY_STOREFRONT_PROJECT_KEY"
  | "NEXT_PUBLIC_OPENREPLAY_UI_URL"
>;

/** The tab's tracker (`startTabTracker`). */
declare global {
  interface Window {
    __louezOpenReplayTracker?: OpenReplayTracker;
    __louezOpenReplayTrackerPromise?: Promise<OpenReplayTracker>;
    __louezOpenReplayProjectKey?: string;
    __louezOpenReplayPrivacyProfile?: OpenReplayPrivacyProfile;
    __louezOpenReplayStartPromise?: Promise<unknown>;
  }
}

interface OpenReplayProviderProps {
  children?: React.ReactNode;
  surface: OpenReplaySurface;
  user?: {
    id: string;
    email: string;
    name?: string | null;
  };
  store?: {
    id: string;
    name: string;
    slug?: string;
  };
}

/**
 * The auth pages record in the dashboard's project: a sign-up stays one
 * recording through onboarding and into the dashboard.
 */
function getSurfaceProjectKey(surface: OpenReplaySurface, config: OpenReplayConfig) {
  return surface === "storefront"
    ? config.NEXT_PUBLIC_OPENREPLAY_STOREFRONT_PROJECT_KEY
    : config.NEXT_PUBLIC_OPENREPLAY_PROJECT_KEY;
}

/**
 * The auth pages share the dashboard's masking, so its tracker carries on from
 * one to the other, even when the storefront has the same project key.
 */
function getSurfacePrivacyProfile(surface: OpenReplaySurface): OpenReplayPrivacyProfile {
  return surface === "storefront" ? "storefront" : "dashboard";
}

/**
 * `dashboard`: what is typed is recorded, except in a password field. The
 * credential fields (`FormPassword`, `FormOtp`) are marked
 * `data-openreplay-obscured`, which keeps a revealed password and a code's
 * digits out of the recording too.
 */
function getPrivacyProfileTrackerOptions(privacyProfile: OpenReplayPrivacyProfile) {
  if (privacyProfile === "dashboard") {
    return {
      defaultInputMode: 0,
      obscureTextEmails: false,
      obscureTextNumbers: false,
      obscureInputEmails: false,
      obscureInputNumbers: false,
      obscureInputDates: false,
    } as const;
  }

  return {
    privateMode: true,
    obscureTextEmails: true,
    obscureTextNumbers: true,
    obscureInputEmails: true,
    obscureInputNumbers: true,
    obscureInputDates: true,
  } as const;
}

/** The surface's project, or none when it records nothing: no project key, or no usable ingest point. */
function getSurfaceRecordingProjectKey(surface: OpenReplaySurface, config: OpenReplayConfig) {
  const projectKey = getSurfaceProjectKey(surface, config);

  return projectKey && parseOpenReplayIngestPoint(config.NEXT_PUBLIC_OPENREPLAY_INGEST_POINT)
    ? projectKey
    : undefined;
}

/** Built by the tab's first recorded surface, whose masking it keeps (`startTabTracker`). */
async function createOpenReplayTracker(
  projectKey: string,
  privacyProfile: OpenReplayPrivacyProfile,
) {
  const { default: Tracker } = await import("@openreplay/tracker");

  return new Tracker({
    projectKey,
    // The app forwards to the configured ingest point (app/api/openreplay).
    ingestPoint: `${window.location.origin}${openReplayProxyPath}`,
    respectDoNotTrack: true,
    ...getPrivacyProfileTrackerOptions(privacyProfile),
    network: {
      sessionTokenHeader: false,
      failuresOnly: false,
      capturePayload: false,
      captureInIframes: false,
      ignoreHeaders: true,
    },
  });
}

export const OpenReplayProvider = ({ children, surface, user, store }: OpenReplayProviderProps) => {
  const publicEnv = usePublicEnv();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    let mounted = true;
    const stopLinking: (() => void)[] = [];

    void startTabTracker({
      tab: window,
      projectKey: getSurfaceRecordingProjectKey(surface, publicEnv),
      privacyProfile: getSurfacePrivacyProfile(surface),
      createTracker: createOpenReplayTracker,
      startTracker: (tracker) =>
        tracker.start({
          userID: user?.email,
          metadata: {
            surface,
            ...(user?.id && { userId: user.id }),
            ...(user?.email && { email: user.email }),
            ...(user?.name && { name: user.name }),
            ...(store && {
              storeId: store.id,
              storeName: store.name,
              ...(store.slug && { storeSlug: store.slug }),
            }),
          },
        }),
      isMounted: () => mounted,
    }).then((tracker) => {
      if (!tracker || !mounted) {
        return;
      }

      markOpenReplayReady(({ name, payload }) => {
        tracker.event(name, payload);
      });

      // The tracker may have started on a previous surface of the tab, with its metadata.
      tracker.setMetadata("surface", surface);
      if (user) {
        tracker.setUserID(user.email);
        tracker.setMetadata("userId", user.id);
        tracker.setMetadata("email", user.email);
        if (user.name) {
          tracker.setMetadata("name", user.name);
        }
      }
      if (store) {
        tracker.setMetadata("storeId", store.id);
        tracker.setMetadata("storeName", store.name);
        if (store.slug) {
          tracker.setMetadata("storeSlug", store.slug);
        }
      }

      if (surface === "storefront") {
        return;
      }

      const uiUrl = resolveOpenReplayUiUrl({
        uiUrl: publicEnv.NEXT_PUBLIC_OPENREPLAY_UI_URL,
        ingestPoint: publicEnv.NEXT_PUBLIC_OPENREPLAY_INGEST_POINT,
      });
      if (!uiUrl) {
        return;
      }

      // PostHog may load, or identify the user, after the session started, and
      // OpenReplay may start a new session: link again then.
      const link = () => linkOpenReplaySessionToPostHog({ posthog, tracker, surface, uiUrl });
      link();
      stopLinking.push(onPostHogIdentityChange(link), onOpenReplaySessionStart(link));
    });

    return () => {
      // The tracker stops unless the next surface, mounted within a grace window, carries it on.
      mounted = false;
      releaseTabTracker(window);
      for (const stop of stopLinking) {
        stop();
      }
    };
  }, [publicEnv, store, surface, user]);

  return <>{children}</>;
};
