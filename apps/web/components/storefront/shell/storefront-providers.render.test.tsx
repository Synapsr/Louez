import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { isValidElement, type ReactNode } from "react";

import type { StorefrontStore } from "@/lib/storefront/get-store-by-slug";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

// The storefront's providers: inside the widget's iframe (`bare`), no session
// recording, no page views and no store statistics; a store's page has all three.

/** Every element of a tree, without rendering them. */
const elementsIn = (node: ReactNode): Array<{ type: unknown; props: Record<string, unknown> }> => {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [node, ...elementsIn(node.props.children)];
};

/** Every component of a tree, without rendering them. */
const componentsIn = (node: ReactNode): unknown[] => elementsIn(node).map((node) => node.type);

const STORE = {
  id: "store_1",
  slug: "velo-brest",
  name: "Vélo Brest",
  settings: {},
  theme: null,
  aiAdvisorSettings: null,
  demoVertical: null,
} as unknown as StorefrontStore;

describe("storefront providers", async () => {
  const { StorefrontProviders } = await import("./storefront-providers");
  const { OpenReplayProvider } = await import("@/components/openreplay-provider");
  const { PostHogProvider } = await import("@/components/posthog-provider");
  const { AnalyticsProvider } = await import("@/contexts/analytics-context");

  const { StoreProvider } = await import("@/contexts/store-context");

  const treeOf = (variant: "store" | "bare" | "marketplace", store = STORE) =>
    StorefrontProviders({
      store,
      variant,
      basePath: "",
      messages: {},
      advisorEnabled: false,
      children: null,
    });
  const providersOf = (variant: "store" | "bare") => componentsIn(treeOf(variant));

  test("a store's page records sessions, page views and store statistics", () => {
    const providers = providersOf("store");
    for (const provider of [OpenReplayProvider, PostHogProvider, AnalyticsProvider]) {
      assert.ok(providers.includes(provider));
    }
  });

  test("the widget's iframe has none of them", () => {
    const providers = providersOf("bare");
    for (const provider of [OpenReplayProvider, PostHogProvider, AnalyticsProvider]) {
      assert.equal(providers.includes(provider), false);
    }
  });

  test("the store's unbilled evening pickup prices its own visitors, never the marketplace's", () => {
    const rule = { enabled: true, cutoffTime: "16:00" };
    const store = { ...STORE, settings: { pickupDayUnbilled: rule } } as unknown as StorefrontStore;
    const ruleOf = (variant: "store" | "marketplace") =>
      elementsIn(treeOf(variant, store)).find((element) => element.type === StoreProvider)?.props
        .pickupDayUnbilled;
    assert.deepEqual(ruleOf("store"), rule);
    assert.equal(ruleOf("marketplace"), null);
  });
});
