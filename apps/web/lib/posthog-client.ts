import sdk, { type PostHog, type PostHogConfig } from "posthog-js";

import { readNativeAnalyticsProperties } from "@/lib/native/analytics";
import { analyticsUrlPrivacy } from "@/lib/posthog-privacy";
import type { PublicEnv } from "@/lib/validators/validator.public-env";

const POSTHOG_DISTINCT_ID_FRAGMENT = "ph_distinct_id";
const POSTHOG_SESSION_ID_FRAGMENT = "ph_session_id";
const MAX_POSTHOG_ID_LENGTH = 200;

type AcquisitionBootstrap = {
  distinctID: string;
  isIdentifiedID: false;
  sessionID?: string;
};

/** What the SDK answers with an error in the console as long as it has not started. */
const IGNORED_BEFORE_START: ReadonlySet<PropertyKey> = new Set([
  "capture",
  "identify",
  "reset",
] satisfies (keyof PostHog)[]);

/**
 * The browser's PostHog client, for all of the app's code: `usePostHog` returns it too
 * (components/shared/posthog-client-provider.tsx). The SDK never starts on an instance without a
 * project key, nor in a demo (docs/analytics/browser-trackers.md): there, what the code sends is
 * ignored without a word.
 */
export const posthog: PostHog = new Proxy(sdk, {
  get: (client, key) => {
    if (!client.__loaded && IGNORED_BEFORE_START.has(key)) return () => undefined;
    const value: unknown = Reflect.get(client, key);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export const isPostHogDevelopment = () => process.env.NODE_ENV === "development";

let initializedProjectKey: string | undefined;

const identityListeners = new Set<() => void>();

/**
 * Calls `listener` whenever PostHog's distinct id becomes usable or may have
 * changed: once the SDK has loaded, and after each identification of the
 * signed-in user. Returns the function that stops it.
 */
export const onPostHogIdentityChange = (listener: () => void): (() => void) => {
  identityListeners.add(listener);
  return () => {
    identityListeners.delete(listener);
  };
};

/** Tells the listeners of `onPostHogIdentityChange` that the distinct id may have changed. */
export const notifyPostHogIdentityChange = (): void => {
  identityListeners.forEach((listener) => listener());
};

const isValidPostHogId = (value: string | null): value is string =>
  Boolean(
    value &&
    value.length <= MAX_POSTHOG_ID_LENGTH &&
    !Array.from(value).some((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined && (codePoint <= 31 || codePoint === 127);
    }),
  );

const hasPersistedPostHogIdentity = (projectKey: string): boolean => {
  const persistenceName = `ph_${projectKey}_posthog`;

  try {
    if (window.localStorage.getItem(persistenceName)) {
      return true;
    }
  } catch {
    // localStorage can be unavailable in strict privacy modes.
  }

  try {
    return document.cookie.split("; ").some((cookie) => cookie.startsWith(`${persistenceName}=`));
  } catch {
    // When storage is inaccessible, do not overwrite a possible existing identity.
    return true;
  }
};

export const readAcquisitionBootstrap = ({
  isDashboard,
  projectKey,
}: {
  isDashboard: boolean;
  projectKey: string;
}): AcquisitionBootstrap | undefined => {
  if (!isDashboard || hasPersistedPostHogIdentity(projectKey)) {
    return undefined;
  }

  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const distinctID = fragment.get(POSTHOG_DISTINCT_ID_FRAGMENT);
  const sessionID = fragment.get(POSTHOG_SESSION_ID_FRAGMENT);

  if (!isValidPostHogId(distinctID)) {
    return undefined;
  }

  return {
    distinctID,
    isIdentifiedID: false,
    ...(isValidPostHogId(sessionID) ? { sessionID } : {}),
  };
};

export const removeAcquisitionFragment = () => {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));

  if (
    !fragment.has(POSTHOG_DISTINCT_ID_FRAGMENT) &&
    !fragment.has(POSTHOG_SESSION_ID_FRAGMENT) &&
    !fragment.has("demo_run_id")
  ) {
    return;
  }

  fragment.delete(POSTHOG_DISTINCT_ID_FRAGMENT);
  fragment.delete(POSTHOG_SESSION_ID_FRAGMENT);
  fragment.delete("demo_run_id");
  url.hash = fragment.toString();
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
};

const resolveSurface = (appDomain: string): { isDashboard: boolean; storeSlug: string | null } => {
  const hostname = window.location.hostname.toLowerCase();
  const baseDomain = appDomain.split(":")[0].toLowerCase();

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return { isDashboard: true, storeSlug: null };
  }

  if (hostname === `app.${baseDomain}`) {
    return { isDashboard: true, storeSlug: null };
  }

  if (hostname.endsWith(`.${baseDomain}`)) {
    const subdomain = hostname.slice(0, -(baseDomain.length + 1));
    if (subdomain && subdomain !== "www") {
      return { isDashboard: false, storeSlug: subdomain };
    }
  }

  return { isDashboard: false, storeSlug: null };
};

/**
 * What PostHog records on its own inside the Louez app: nothing but the
 * events the code sends. No session replay, autocapture, rage or dead
 * clicks, heatmaps, surveys, tours, conversations, experiments or network
 * timings, whatever the project's remote settings say, and addresses without
 * their query string or fragment. The app's store privacy labels rely on it.
 */
export const NATIVE_APP_POSTHOG_CONFIG = {
  autocapture: false,
  rageclick: false,
  disable_session_recording: true,
  capture_heatmaps: false,
  capture_dead_clicks: false,
  capture_performance: false,
  disable_surveys: true,
  disable_product_tours: true,
  disable_conversations: true,
  disable_web_experiments: true,
  before_send: analyticsUrlPrivacy("strip"),
} satisfies Partial<PostHogConfig>;

/** The surface-specific part of PostHog's configuration. */
export const surfacePostHogConfig = ({
  isDashboard,
  isNativeApp,
}: {
  isDashboard: boolean;
  isNativeApp: boolean;
}): Partial<PostHogConfig> => {
  const surface: Partial<PostHogConfig> = isDashboard
    ? {
        cross_subdomain_cookie: false,
      }
    : {
        persistence: "memory",
        person_profiles: "identified_only",
        autocapture: false,
        disable_session_recording: true,
        capture_heatmaps: false,
        capture_dead_clicks: false,
        disable_surveys: true,
      };
  return isNativeApp
    ? { ...surface, ...NATIVE_APP_POSTHOG_CONFIG }
    : // A search for a renter puts their name or e-mail in the dashboard's address.
      { ...surface, before_send: analyticsUrlPrivacy("mask-dashboard-search") };
};

export const initializePostHog = (config: PublicEnv): void => {
  const projectKey = config.NEXT_PUBLIC_POSTHOG_KEY;

  if (!projectKey || initializedProjectKey === projectKey) {
    return;
  }

  const { isDashboard, storeSlug } = resolveSurface(config.NEXT_PUBLIC_APP_DOMAIN);
  const acquisitionBootstrap = readAcquisitionBootstrap({
    isDashboard,
    projectKey,
  });
  // `web`, or `ios`/`android` with `native_app_version` inside the Louez app.
  const nativeProperties = readNativeAnalyticsProperties();

  posthog.init(projectKey, {
    api_host: "/ingest",
    ui_host: "https://eu.posthog.com",
    defaults: "2025-11-30",
    loaded: (posthogClient) => {
      if (isPostHogDevelopment()) {
        posthogClient.opt_out_capturing();
      }
      notifyPostHogIdentityChange();
    },
    respect_dnt: true,
    capture_pageview: false,
    capture_pageleave: true,
    ...(acquisitionBootstrap ? { bootstrap: acquisitionBootstrap } : {}),
    ...surfacePostHogConfig({ isDashboard, isNativeApp: nativeProperties.platform !== "web" }),
  });

  posthog.register({
    surface: isDashboard ? "dashboard" : storeSlug ? "storefront" : "marketing",
    ...(storeSlug ? { store_slug: storeSlug } : {}),
    ...(config.NEXT_PUBLIC_APP_VERSION ? { $app_version: config.NEXT_PUBLIC_APP_VERSION } : {}),
    ...nativeProperties,
  });

  initializedProjectKey = projectKey;
  removeAcquisitionFragment();
};
