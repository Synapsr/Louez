import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import React, { isValidElement, type ReactNode } from "react";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

process.env.NEXT_PUBLIC_APP_URL = "https://app.louez.test";
process.env.NEXT_PUBLIC_APP_DOMAIN = "louez.test";

// The dashboard's own trackers: a browser records sessions (OpenReplay) and feeds
// the CRM (fromHello); the Louez app keeps only PostHog and the support widget.

let inNativeApp = false;

mock.module("next/headers", { namedExports: { headers: async () => new Headers() } });
mock.module("next-intl/server", {
  namedExports: {
    getMessages: async () => ({}),
    getTranslations: async () => (key: string) => key,
  },
});
mock.module("@/lib/auth", {
  namedExports: { auth: async () => ({ user: { id: "u1", email: "a@louez.test", name: "A" } }) },
});
mock.module("@/lib/password-change", {
  namedExports: { redirectIfPasswordChangeRequired: async () => {} },
});
mock.module("@/lib/store-context", {
  namedExports: {
    getCurrentStore: async () => ({
      id: "s1",
      name: "Vélo Brest",
      slug: "velo-brest",
      phone: null,
      email: null,
    }),
  },
});
mock.module("@/lib/stripe/subscriptions", {
  namedExports: { getCurrentPlanSlug: async () => null },
});
mock.module("@/lib/native/app-context.server", {
  namedExports: { isNativeAppRequest: async () => inNativeApp },
});

type Props = { children?: ReactNode } & Record<string, unknown>;

/** Every element of a tree, without rendering its components. */
const elementsIn = (node: ReactNode): React.ReactElement<Props>[] => {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!isValidElement<Props>(node)) return [];
  return [node, ...elementsIn(node.props.children)];
};

let DashboardLayoutContent: typeof import("./dashboard-layout-content").DashboardLayoutContent;
let components: Record<string, unknown>;

before(async () => {
  ({ DashboardLayoutContent } = await import("./dashboard-layout-content"));
  components = {
    OpenReplayProvider: (await import("@/components/openreplay-provider")).OpenReplayProvider,
    FromHelloProvider: (await import("@/components/fromhello-provider")).FromHelloProvider,
    GleapProvider: (await import("@/components/dashboard/gleap-provider")).GleapProvider,
    PostHogProvider: (await import("@/components/posthog-provider")).PostHogProvider,
  };
});

const dashboardFor = async (nativeApp: boolean) => {
  inNativeApp = nativeApp;
  const types: unknown[] = elementsIn(await DashboardLayoutContent({ children: null })).map(
    ({ type }) => type,
  );
  return (name: string) => types.includes(components[name]);
};

test("a browser's dashboard records sessions and feeds the CRM", async () => {
  const has = await dashboardFor(false);
  for (const name of [
    "OpenReplayProvider",
    "FromHelloProvider",
    "GleapProvider",
    "PostHogProvider",
  ]) {
    assert.ok(has(name), name);
  }
});

test("the app's dashboard keeps PostHog and support, nothing else", async () => {
  const has = await dashboardFor(true);
  assert.equal(has("OpenReplayProvider"), false);
  assert.equal(has("FromHelloProvider"), false);
  assert.ok(has("GleapProvider"));
  assert.ok(has("PostHogProvider"));
});
