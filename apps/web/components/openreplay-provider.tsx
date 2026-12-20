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

declare global {
  interface Window {
    __louezOpenReplayTracker?: OpenReplayTracker;
    __louezOpenReplayTrackerPromise?: Promise<OpenReplayTracker>;
    __louezOpenReplayProjectKey?: string;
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
 * The tab's tracker is built once and keeps its options from the auth pages
 * into the dashboard, so both share them: what is typed is recorded, except in
 * a password field. The credential fields (`FormPassword`, `FormOtp`) are
 * marked `data-openreplay-obscured`, which keeps a revealed password and a
 * code's digits out of the recording too.
 */
function getSurfaceTrackerOptions(surface: OpenReplaySurface) {
  if (surface !== "storefront") {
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

async function getOpenReplayTracker(surface: OpenReplaySurface, config: OpenReplayConfig) {
  const projectKey = getSurfaceProjectKey(surface, config);

  if (!projectKey || !parseOpenReplayIngestPoint(config.NEXT_PUBLIC_OPENREPLAY_INGEST_POINT)) {
    return null;
  }

  window.__louezOpenReplayTrackerPromise ??= (async () => {
    const { default: Tracker } = await import("@openreplay/tracker");

    window.__louezOpenReplayTracker = new Tracker({
      projectKey,
      // The app forwards to the configured ingest point (app/api/openreplay).
      ingestPoint: `${window.location.origin}${openReplayProxyPath}`,
      respectDoNotTrack: true,
      ...getSurfaceTrackerOptions(surface),
      network: {
        sessionTokenHeader: false,
        failuresOnly: false,
        capturePayload: false,
        captureInIframes: false,
        ignoreHeaders: true,
      },
    });
    window.__louezOpenReplayProjectKey = projectKey;

    return window.__louezOpenReplayTracker;
  })();

  const tracker = await window.__louezOpenReplayTrackerPromise;

  // One tracker per tab. Where the storefront and the sign-in or dashboard
  // share an origin (a standalone instance), a page of the other project records
  // nothing rather than into the tab's project, with that project's masking.
  return window.__louezOpenReplayProjectKey === projectKey ? tracker : null;
}

export const OpenReplayProvider = ({ children, surface, user, store }: OpenReplayProviderProps) => {
  const publicEnv = usePublicEnv();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    let mounted = true;
    let stopLinking: (() => void) | undefined;

    void getOpenReplayTracker(surface, publicEnv).then((tracker) => {
      if (!tracker) {
        return;
      }

      window.__louezOpenReplayStartPromise ??= tracker.start({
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
      });

      void window.__louezOpenReplayStartPromise.then(() => {
        markOpenReplayReady(({ name, payload }) => {
          tracker.event(name, payload);
        });

        if (!mounted || surface === "storefront") {
          return;
        }

        const uiUrl = resolveOpenReplayUiUrl({
          uiUrl: publicEnv.NEXT_PUBLIC_OPENREPLAY_UI_URL,
          ingestPoint: publicEnv.NEXT_PUBLIC_OPENREPLAY_INGEST_POINT,
        });
        if (!uiUrl) {
          return;
        }

        // PostHog may load, or identify the user, after the session started: link again then.
        const link = () => linkOpenReplaySessionToPostHog({ posthog, tracker, surface, uiUrl });
        link();
        stopLinking = onPostHogIdentityChange(link);
      });
    });

    return () => {
      mounted = false;
      stopLinking?.();
    };
  }, [publicEnv, store, surface, user]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    void getOpenReplayTracker(surface, publicEnv).then((tracker) => {
      if (!tracker) {
        return;
      }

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
    });
  }, [publicEnv, store, surface, user]);

  return <>{children}</>;
};
