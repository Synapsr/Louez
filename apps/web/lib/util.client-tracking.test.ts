import assert from "node:assert/strict";
import { test } from "node:test";

import { EMBED_MODE_HEADER } from "@/lib/embed/util.embed-request";
import { HANDOFF_ROUTE_HEADER } from "@/lib/handoffs/handoff-privacy";

import { clientTrackingFor } from "./util.client-tracking";

const tracking = (headers: Record<string, string>, isNativeApp: boolean) =>
  clientTrackingFor({
    headers: new Headers(headers),
    isPublicDemo: false,
    inDemoStore: false,
    isNativeApp,
  });

test("a browser's page loads PostHog and the marketing trackers", () => {
  assert.deepEqual(tracking({}, false), { productAnalytics: true, marketingTrackers: true });
});

test("the Louez app keeps PostHog and loads no marketing tracker", () => {
  assert.deepEqual(tracking({}, true), { productAnalytics: true, marketingTrackers: false });
  assert.deepEqual(tracking({ [EMBED_MODE_HEADER]: "1" }, true), {
    productAnalytics: true,
    marketingTrackers: false,
  });
  assert.deepEqual(tracking({ [HANDOFF_ROUTE_HEADER]: "1" }, true), {
    productAnalytics: false,
    marketingTrackers: false,
  });
});
