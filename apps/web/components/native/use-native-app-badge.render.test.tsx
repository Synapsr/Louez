import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

// The app icon counts every store of the account, as a push does: the store
// shown alone when it is the only one, the account's count otherwise.

const sendShellSignal = mock.fn((_type: string, _params: unknown) => {});
mock.module("@/lib/native/bridge", { namedExports: { sendShellSignal } });

let accountCount = 9;
const fetchMock = mock.fn(
  async (_url: string) => new Response(JSON.stringify({ pendingReservations: accountCount })),
);

let useNativeAppBadge: typeof import("./use-native-app-badge").useNativeAppBadge;

before(async () => {
  ({ useNativeAppBadge } = await import("./use-native-app-badge"));
});

interface ProbeProps {
  multiStore: boolean;
  pendingCount: number;
  lastUpdated: Date | null;
}

const Probe = (props: ProbeProps) => {
  useNativeAppBadge(props);
  return null;
};

let root: Root | null = null;
let queryClient: QueryClient;

const render = async (props: ProbeProps) => {
  await act(async () => {
    if (!root) {
      const container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
    }
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe {...props} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 5; i++) await act(async () => {});
};

const sent = () =>
  sendShellSignal.mock.calls.map(({ arguments: [type, params] }) => ({ type, params }));

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  sendShellSignal.mock.resetCalls();
  fetchMock.mock.resetCalls();
  accountCount = 9;
  mock.method(globalThis, "fetch", fetchMock);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  mock.restoreAll();
});

test("nothing is sent before the dashboard's first count", async () => {
  await render({ multiStore: true, pendingCount: 2, lastUpdated: null });
  assert.deepEqual(sent(), []);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("one store: the icon is the store's count, with no request", async () => {
  await render({ multiStore: false, pendingCount: 2, lastUpdated: new Date(1) });
  assert.deepEqual(sent(), [{ type: "appBadge", params: { pendingReservations: 2 } }]);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("several stores: the icon is the account's count, read again at each poll", async () => {
  await render({ multiStore: true, pendingCount: 0, lastUpdated: new Date(1) });
  assert.deepEqual(sent(), [{ type: "appBadge", params: { pendingReservations: 9 } }]);
  assert.equal(fetchMock.mock.calls[0]?.arguments[0], "/api/native/app-badge");

  accountCount = 4;
  await render({ multiStore: true, pendingCount: 0, lastUpdated: new Date(2) });
  assert.deepEqual(sent().at(-1), { type: "appBadge", params: { pendingReservations: 4 } });
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("several stores: an unreadable count leaves the icon as it is", async () => {
  fetchMock.mock.mockImplementation(async () => new Response("{}", { status: 500 }));
  await render({ multiStore: true, pendingCount: 3, lastUpdated: new Date(1) });
  assert.deepEqual(sent(), []);
});
