"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { isPostHogDevelopment } from "@/lib/posthog-client";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { startBrowserAnalytics, type DemoAction } from "@/lib/demo/browser-analytics";
import type { DemoVerticalKey } from "@/lib/demo/verticals/types";

let capture: ReturnType<typeof startBrowserAnalytics>;

export const useBrowserDemoAnalytics = (vertical?: DemoVerticalKey) => {
  const { NEXT_PUBLIC_POSTHOG_KEY: key } = usePublicEnv();
  const locale = useLocale();
  const viewed = useRef(false);

  const track = (action: DemoAction) => {
    try {
      capture?.(locale, vertical, action);
    } catch {
      // A blocked SDK must never interrupt a checkout or signup.
    }
  };

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    try {
      capture ??= startBrowserAnalytics(isPostHogDevelopment() ? undefined : key);
      capture?.(locale, vertical, { event: vertical ? "demo_started" : "demo_picker_viewed" });
    } catch {
      // The demo also works without storage or analytics.
    }
  }, [key, locale, vertical]);

  return track;
};
