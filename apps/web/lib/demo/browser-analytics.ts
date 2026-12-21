import posthog from "posthog-js";
import { z } from "zod";
import { readAcquisitionBootstrap, removeAcquisitionFragment } from "@/lib/posthog-client";
import {
  DEMO_SIGNUP_COOKIE,
  DEMO_SIGNUP_TTL,
  demoRunId,
  type DemoSignupPlacement,
} from "./browser-attribution";
import type { DemoVerticalKey } from "./verticals/types";

type Step =
  | "product_viewed"
  | "cart_item_added"
  | "cart_opened"
  | "checkout_started"
  | "checkout_confirm"
  | "booking_created"
  | "dashboard_opened"
  | "storefront_opened"
  | "reservation_opened"
  | "owner_view_changed"
  | "pickup"
  | "return"
  | "signup_prompt_shown"
  | "signup_prompt_dismissed"
  | "change_trade";

export type DemoAction =
  | { event: "demo_picker_viewed" }
  | { event: "demo_trade_selected"; vertical: DemoVerticalKey; selection: "manual" | "random" }
  | { event: "demo_started" }
  | {
      event: "demo_step";
      step: Step;
      view?: string;
      quantity?: number;
      prompt?: "create" | "contract" | "page";
      from?: string;
    }
  | {
      event: "demo_signup_clicked";
      placement: DemoSignupPlacement;
      from: "dashboard" | "storefront";
      screen: string;
    }
  | { event: "demo_exited"; screen: string };

const refPage = z
  .string()
  .max(160)
  .regex(/^\/[a-zA-Z0-9/_-]*$/);
const refCta = z.enum(["home_hero_demo", "sector_hero_demo"]);

function optedOut() {
  return (
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true)
  );
}

// One per document: the picker, a change of trade and the two sides of the
// reservation share it. A new tab or reload is a new run, even for the same person.
export function startBrowserAnalytics(projectKey?: string) {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const enabled = projectKey && !optedOut();
  const bootstrap = enabled
    ? readAcquisitionBootstrap({ isDashboard: true, projectKey })
    : undefined;
  removeAcquisitionFragment();
  if (!enabled) return;
  const run = demoRunId.safeParse(fragment.get("demo_run_id")).data ?? crypto.randomUUID();
  const page = refPage.safeParse(url.searchParams.get("ref_page")).data;
  const cta = refCta.safeParse(url.searchParams.get("ref_cta")).data;

  // Share the app's first-party PostHog identity without enabling the default
  // client used by the real reservation, payment and dashboard components.
  const client = posthog.init(
    projectKey,
    {
      api_host: "/ingest",
      ui_host: "https://eu.posthog.com",
      defaults: "2025-11-30",
      cross_subdomain_cookie: false,
      respect_dnt: true,
      ...(bootstrap ? { bootstrap } : {}),
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      before_send: (event) => (event?.event.startsWith("demo_") ? event : null),
    },
    "browserDemo",
  );

  const started = performance.now();
  let choice: Extract<DemoAction, { event: "demo_trade_selected" }> | undefined;
  return (locale: string, vertical: DemoVerticalKey | undefined, action: DemoAction) => {
    if (optedOut() || client.has_opted_out_capturing()) return;
    if (action.event === "demo_picker_viewed") choice = undefined;
    if (action.event === "demo_trade_selected") choice = action;
    const { event, ...details } = action;
    const leaving = event === "demo_signup_clicked" || event === "demo_exited";
    if (action.event === "demo_signup_clicked" && vertical) {
      try {
        const value = encodeURIComponent(
          JSON.stringify({
            demo_run_id: run,
            demo_vertical: vertical,
            demo_signup_placement: action.placement,
            clicked_at: Date.now(),
          }),
        );
        document.cookie = `${DEMO_SIGNUP_COOKIE}=${value}; Path=/; Max-Age=${DEMO_SIGNUP_TTL}; SameSite=Lax; Secure`;
      } catch {
        // Cookie restrictions never block the click event or navigation.
      }
    }
    client.capture(
      event,
      {
        analytics_area: "acquisition",
        demo_elapsed_seconds: Math.floor((performance.now() - started) / 1000),
        surface: "demo",
        demo_version: "browser",
        demo_run_id: run,
        locale,
        ...(page && { ref_page: page }),
        ...(cta && { ref_cta: cta }),
        ...(vertical && {
          vertical,
          selection: choice?.vertical === vertical ? choice.selection : "direct",
        }),
        ...details,
      },
      leaving ? { send_instantly: true, transport: "sendBeacon" } : undefined,
    );
  };
}
