"use client";

import { PostHogProvider } from "posthog-js/react";

import { posthog } from "@/lib/posthog-client";

/** Makes `usePostHog` return the app's client, which is silent where PostHog has not started. */
export const PostHogClientProvider = ({ children }: { children: React.ReactNode }) => (
  <PostHogProvider client={posthog}>{children}</PostHogProvider>
);
