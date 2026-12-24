import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";
import React, { isValidElement, type ReactNode } from "react";

import { EMBED_MODE_HEADER } from "@/lib/embed/util.embed-request";
import { DEMO_ROUTE_HEADER } from "@/lib/landing-demos/policy";
import { HANDOFF_ROUTE_HEADER } from "@/lib/handoffs/handoff-privacy";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

// The root layout of a request, as the proxy marks it: the storefront widget
// (`/[slug]/embed`, framed by the store's own website) loads no marketing
// tracker, a storefront page keeps them, and both keep PostHog.

// The public configuration the layout hands to the browser requires these.
process.env.NEXT_PUBLIC_APP_URL = "https://app.louez.test";
process.env.NEXT_PUBLIC_APP_DOMAIN = "louez.test";
process.env.NEXT_PUBLIC_FROMHELLO_KEY = "fh_test";
process.env.NEXT_PUBLIC_FROMHELLO_API_URL = "https://engagement.louez.test/";
process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL = "https://stats.example.com/umami/script.js";
process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID = "website_test";

let requestHeaders = new Headers();
let inDemoStore = false;

mock.module("next/headers", {
  namedExports: {
    headers: async () => requestHeaders,
    cookies: async () => ({ has: () => false, get: () => undefined }),
  },
});
mock.module("next/server", { namedExports: { connection: async () => {} } });
mock.module("next-intl/server", {
  namedExports: { getLocale: async () => "fr", getTranslations: async () => (key: string) => key },
});
mock.module("@/lib/native/session-summary.server", {
  namedExports: {
    getNativeSessionSummary: async () => ({
      signedIn: false,
      userId: null,
      sessionKey: null,
      storeId: null,
      storeUrl: null,
    }),
  },
});
mock.module("@/lib/demo/demo-request", {
  namedExports: { isDemoRequest: async () => inDemoStore },
});
mock.module("./globals.css", { defaultExport: {} });

afterEach(() => {
  requestHeaders = new Headers();
  inDemoStore = false;
});

type Props = { children?: ReactNode } & Record<string, unknown>;

/** Every element of a tree, without rendering its components. */
const elementsIn = (node: ReactNode): React.ReactElement<Props>[] => {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement<Props>(node)) return [];
  return [node, ...elementsIn(node.props.children)];
};

const componentsIn = (node: ReactNode): unknown[] => elementsIn(node).map(({ type }) => type);

const layoutFor = async (headers: Record<string, string>) => {
  requestHeaders = new Headers(headers);
  const { default: RootLayout } = await import("./layout");
  return componentsIn(await RootLayout({ children: null }));
};

// What the proxy sets on a store's page (createStorefrontRewrite).
const STOREFRONT = { "x-store-slug": "velo-brest", "x-storefront-path": "/catalog" };
const EMBED = { ...STOREFRONT, "x-storefront-path": "/embed", [EMBED_MODE_HEADER]: "1" };

describe("root layout trackers", async () => {
  const { MarketingTrackers } = await import("@/components/marketing-trackers");
  const { PostHogBootstrap } = await import("@/components/shared/posthog-bootstrap");
  const { PostHogClientProvider } = await import("@/components/shared/posthog-client-provider");
  const { EvlogProvider } = await import("@/components/evlog-provider");
  const { UmamiAnalytics } = await import("@/components/umami-analytics");
  const { default: Script } = await import("next/script");

  test("the marketing trackers are Umami and fromHello's script, fetched with CORS", () => {
    const elements = elementsIn(MarketingTrackers());
    assert.ok(elements.some(({ type }) => type === UmamiAnalytics));
    const fromHello = elements.find(({ type }) => type === Script);
    assert.equal(fromHello?.props.src, "https://engagement.louez.test/api/t.js");
    assert.equal(fromHello?.props.crossOrigin, "anonymous");
  });

  test("the configured Umami script uses CORS in production", () => {
    const previousNodeEnv = process.env.NODE_ENV;
    Object.assign(process.env, { NODE_ENV: "production" });
    try {
      const umami = UmamiAnalytics();
      assert.equal(umami?.type, Script);
      assert.equal(umami?.props.src, "https://stats.example.com/umami/script.js");
      assert.equal(umami?.props.crossOrigin, "anonymous");
      assert.equal(umami?.props["data-website-id"], "website_test");
    } finally {
      if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
      else Object.assign(process.env, { NODE_ENV: previousNodeEnv });
    }
  });

  test("a storefront page loads the marketing trackers and PostHog", async () => {
    const tree = await layoutFor(STOREFRONT);
    assert.ok(tree.includes(MarketingTrackers));
    assert.ok(tree.includes(PostHogBootstrap));
    assert.ok(tree.includes(EvlogProvider));
  });

  test("the storefront widget loads PostHog and no marketing tracker", async () => {
    const tree = await layoutFor(EMBED);
    assert.equal(tree.includes(MarketingTrackers), false);
    assert.ok(tree.includes(PostHogBootstrap));
    assert.ok(tree.includes(EvlogProvider));
  });

  test("public demos, demo stores and handoffs load no normal SDK, marketing tracker or client log", async () => {
    const handoff = await layoutFor({ [HANDOFF_ROUTE_HEADER]: "1" });
    const browser = await layoutFor({ [DEMO_ROUTE_HEADER]: "browser" });
    const landing = await layoutFor({ [DEMO_ROUTE_HEADER]: "1" });
    inDemoStore = true;
    const demoStore = await layoutFor(STOREFRONT);
    for (const tree of [handoff, demoStore, browser, landing]) {
      assert.equal(tree.includes(EvlogProvider), false);
      assert.equal(tree.includes(MarketingTrackers), false);
      assert.equal(tree.includes(PostHogBootstrap), false);
    }
    // The demos share the dashboard's components, which still call PostHog: it stays silent.
    for (const tree of [demoStore, browser, landing]) {
      assert.ok(tree.includes(PostHogClientProvider));
    }
    // On a handoff's page the SDK does not even run: its URL holds a secret.
    assert.equal(handoff.includes(PostHogClientProvider), false);
  });
});

describe("root layout in the Louez app", async () => {
  const { NativeShellBridge } = await import("@/components/native/native-shell-bridge");
  const APP = {
    "user-agent": "Mozilla/5.0 (Linux; Android 16) LouezApp/1.0.0 (android; protocol 1)",
  };

  const htmlFor = async (headers: Record<string, string>) => {
    requestHeaders = new Headers(headers);
    const { default: RootLayout } = await import("./layout");
    const elements = elementsIn(await RootLayout({ children: null }));
    return { elements, html: elements.find(({ type }) => type === "html") };
  };

  test("the app's page is marked with its platform and carries the shell bridge", async () => {
    const { elements, html } = await htmlFor(APP);
    assert.equal(html?.props["data-native-app"], "android");
    assert.ok(elements.some(({ type }) => type === NativeShellBridge));
  });

  test("the app's page loads PostHog and no marketing tracker", async () => {
    const { MarketingTrackers } = await import("@/components/marketing-trackers");
    const { PostHogBootstrap } = await import("@/components/shared/posthog-bootstrap");
    const { elements } = await htmlFor(APP);
    const tree = elements.map(({ type }) => type);
    assert.equal(tree.includes(MarketingTrackers), false);
    assert.ok(tree.includes(PostHogBootstrap));
  });

  test("a store's own host gets no shell bridge, even in the app", async () => {
    const { elements, html } = await htmlFor({ ...APP, ...STOREFRONT });
    assert.equal(html?.props["data-native-app"], "android");
    assert.equal(
      elements.some(({ type }) => type === NativeShellBridge),
      false,
    );
  });

  test("a browser's page has neither", async () => {
    const { elements, html } = await htmlFor({});
    assert.equal(html?.props["data-native-app"], undefined);
    assert.equal(
      elements.some(({ type }) => type === NativeShellBridge),
      false,
    );
  });
});
