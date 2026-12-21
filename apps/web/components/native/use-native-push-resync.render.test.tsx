import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { NativePushStatus } from "@/lib/native/protocol";

// The phone's permission, read on every start and return to the app, decides
// whether its registration stays on the server.

let status: NativePushStatus | null = null;
const pushStatus = mock.fn(async () => status);
const register = mock.fn(async (_input: unknown) => ({ success: true }));
const unregister = mock.fn(async (_input: { installationId: string }) => ({ success: true }));

mock.module("@/lib/native/capabilities", { namedExports: { pushStatus } });
mock.module("@/lib/native/bridge", {
  namedExports: { subscribeNativeEvents: () => () => {} },
});
mock.module("@/hooks/use-native-app", {
  namedExports: { useNativeApp: () => ({ platform: "ios", appVersion: "1.0.0" }) },
});
mock.module("next-intl", { namedExports: { useLocale: () => "fr" } });
mock.module("@/lib/orpc/react", {
  namedExports: {
    orpc: {
      dashboard: {
        notifications: {
          registerNativePush: { mutationOptions: () => ({ mutationFn: register }) },
          unregisterNativePush: { mutationOptions: () => ({ mutationFn: unregister }) },
        },
      },
    },
  },
});

let useNativePushResync: typeof import("./use-native-push-resync").useNativePushResync;
let registration: typeof import("@/lib/native/push-registration");

before(async () => {
  ({ useNativePushResync } = await import("./use-native-push-resync"));
  registration = await import("@/lib/native/push-registration");
});

const alice = { userId: "alice", sessionKey: "session-1" };
const phone = { installationId: "install-1", token: "ExponentPushToken[abc]" };

const Probe = () => {
  useNativePushResync(alice);
  return null;
};

let root: Root | null = null;
// No mutation is kept once settled: no timer holds the test process open.
const client = () => new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });

const sync = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => {
    root = createRoot(container);
    root.render(
      <QueryClientProvider client={client()}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  // The status, then the server's answer.
  for (let i = 0; i < 5; i++) await act(async () => {});
};

beforeEach(() => {
  window.localStorage.clear();
  registration.markNativePushRegistered(window.localStorage, { ...alice, ...phone }, Date.now());
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  pushStatus.mock.resetCalls();
  register.mock.resetCalls();
  unregister.mock.resetCalls();
});

test("denied in the phone's settings, the registration is removed", async () => {
  status = {
    status: "denied",
    token: null,
    installationId: phone.installationId,
    deviceName: null,
  };
  await sync();
  assert.deepEqual(
    unregister.mock.calls.map((call) => call.arguments[0]),
    [{ installationId: phone.installationId }],
  );
  assert.equal(register.mock.callCount(), 0);
  assert.equal(registration.registeredInstallationId(window.localStorage), null);
  assert.equal(registration.pendingNativePushRevocation(window.localStorage), null);
  // Not turned off: allowed again, the phone registers by itself.
  assert.equal(registration.isNativePushTurnedOff(window.localStorage), false);
});

test("a phone that only failed to read its token, or to answer, keeps its registration", async () => {
  status = {
    status: "granted",
    token: null,
    installationId: phone.installationId,
    deviceName: null,
  };
  await sync();
  act(() => root?.unmount());
  status = null;
  await sync();
  assert.equal(pushStatus.mock.callCount(), 2);
  assert.equal(unregister.mock.callCount(), 0);
  assert.equal(register.mock.callCount(), 0);
  assert.equal(registration.registeredInstallationId(window.localStorage), phone.installationId);
});
