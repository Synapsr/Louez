import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import React, { isValidElement, type ReactNode } from "react";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

process.env.NEXT_PUBLIC_APP_URL = "https://app.louez.test";
process.env.NEXT_PUBLIC_APP_DOMAIN = "louez.test";

// The sign-in pages record sessions (OpenReplay) in a browser, never in the Louez app.

let inNativeApp = false;

mock.module("next-intl/server", { namedExports: { getMessages: async () => ({}) } });
mock.module("@/lib/auth", { namedExports: { auth: async () => null } });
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

let AuthLayoutContent: typeof import("./auth-layout-content").AuthLayoutContent;
let OpenReplayProvider: unknown;
let PostHogProvider: unknown;

before(async () => {
  ({ AuthLayoutContent } = await import("./auth-layout-content"));
  ({ OpenReplayProvider } = await import("@/components/openreplay-provider"));
  ({ PostHogProvider } = await import("@/components/posthog-provider"));
});

const typesFor = async (nativeApp: boolean) => {
  inNativeApp = nativeApp;
  const types: unknown[] = elementsIn(await AuthLayoutContent({ children: null })).map(
    ({ type }) => type,
  );
  return types;
};

test("a browser's sign-in records the session", async () => {
  const types = await typesFor(false);
  assert.ok(types.includes(OpenReplayProvider));
  assert.ok(types.includes(PostHogProvider));
});

test("the app's sign-in records no session", async () => {
  const types = await typesFor(true);
  assert.equal(types.includes(OpenReplayProvider), false);
  assert.ok(types.includes(PostHogProvider));
});
