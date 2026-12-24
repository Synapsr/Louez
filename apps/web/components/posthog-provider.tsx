"use client";

import { usePostHog } from "posthog-js/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import { DEMO_SIGNUP_COOKIE, demoSignupProperties } from "@/lib/demo/browser-attribution";
import { readCookie } from "@/lib/acquisition/attribution-values";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { notifyPostHogIdentityChange, posthog } from "@/lib/posthog-client";

type SalesChannel = "marketplace";

/**
 * Tracks page views on route changes in Next.js App Router.
 * Must be used inside PostHogProvider and Suspense boundary.
 */
function PostHogPageView({ channel }: { channel?: SalesChannel }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const posthogClient = usePostHog();

  useEffect(() => {
    if (pathname && posthogClient) {
      let url = window.origin + pathname;
      const search = searchParams?.toString();
      if (search) {
        url = url + "?" + search;
      }
      let demo = {};
      if (pathname === "/signup") {
        try {
          demo = demoSignupProperties(readCookie(document.cookie, DEMO_SIGNUP_COOKIE));
        } catch {
          // A browser can block all cookie access.
        }
      }
      posthogClient.capture("$pageview", {
        ...demo,
        $current_url: url,
        ...(channel && { channel }),
      });
    }
  }, [channel, pathname, searchParams, posthogClient]);

  return null;
}

/**
 * Identifies user in PostHog for session replay attribution.
 * Must be used inside PostHogProvider.
 */
function PostHogIdentify({ user }: { user: PostHogProviderProps["user"] }) {
  const posthogClient = usePostHog();

  useEffect(() => {
    if (posthogClient && user) {
      try {
        if (readCookie(document.cookie, DEMO_SIGNUP_COOKIE)) {
          document.cookie = `${DEMO_SIGNUP_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
        }
      } catch {
        // The attribution also expires on its own.
      }
      posthogClient.identify(user.id, {
        email: user.email,
        name: user.name || undefined,
      });
      notifyPostHogIdentityChange();
    }
  }, [posthogClient, user]);

  return null;
}

interface PostHogProviderProps {
  children: React.ReactNode;
  channel?: SalesChannel;
  user?: {
    id: string;
    email: string;
    name?: string | null;
  };
}

/**
 * PostHog analytics provider for client-side tracking.
 *
 * Counts the page views on route changes and identifies the signed-in user.
 *
 * The root layout initializes the SDK from validated runtime configuration
 * (PostHogBootstrap) before route-level analytics effects run, and gives
 * `usePostHog` its client (PostHogClientProvider). This provider adds the
 * user-aware tracking for configured deployments.
 */
export function PostHogProvider({ children, channel, user }: PostHogProviderProps) {
  const { NEXT_PUBLIC_POSTHOG_KEY: posthogKey } = usePublicEnv();

  useEffect(() => {
    if (!posthogKey) {
      return;
    }

    if (channel) {
      posthog.register_for_session({ channel });
    } else {
      posthog.unregister_for_session("channel");
    }
  }, [channel, posthogKey]);

  // Skip rendering if PostHog is not configured
  if (!posthogKey) {
    return <>{children}</>;
  }

  return (
    <>
      <Suspense fallback={null}>
        <PostHogPageView channel={channel} />
      </Suspense>
      {user && <PostHogIdentify user={user} />}
      {children}
    </>
  );
}
