import assert from "node:assert/strict";
import { test } from "node:test";

import { restrictGleapInNativeApp } from "./gleap-privacy";

const fakeGleap = () => {
  const calls: Record<string, unknown[]> = {};
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      calls[name] = args;
    };
  return {
    calls,
    gleap: {
      setReplayOptions: note("setReplayOptions"),
      setNetworkLogsBlacklist: note("setNetworkLogsBlacklist"),
      setMaxNetworkRequests: note("setMaxNetworkRequests"),
      disableConsoleLogOverwrite: note("disableConsoleLogOverwrite"),
      setDisablePageTracking: note("setDisablePageTracking"),
    },
  };
};

test("inside the app a replay keeps no recorded event and the page is blocked and masked", () => {
  const { calls, gleap } = fakeGleap();
  restrictGleapInNativeApp(gleap);
  const [options] = calls.setReplayOptions ?? [];
  assert.ok(options && typeof options === "object");
  const packFn: unknown = Reflect.get(options, "packFn");
  assert.ok(typeof packFn === "function");
  const meta = { type: 4, data: { href: "https://app.louez.io/dashboard/customers?search=Jean" } };
  assert.deepEqual(Reflect.apply(packFn, undefined, [meta]), {});
  assert.equal(Reflect.get(options, "blockSelector"), "body");
  assert.equal(Reflect.get(options, "maskAllInputs"), true);
  assert.equal(Reflect.get(options, "maskTextSelector"), "*");
});

test("inside the app no request, console line or visited page is logged", () => {
  const { calls, gleap } = fakeGleap();
  restrictGleapInNativeApp(gleap);
  const [blacklist] = calls.setNetworkLogsBlacklist ?? [];
  assert.ok(Array.isArray(blacklist));
  // Gleap drops a request whose URL includes a blacklisted entry.
  for (const url of ["https://app.louez.io/api/chat", "/api/rpc/dashboard.customers.list"]) {
    assert.ok(
      blacklist.some((entry) => typeof entry === "string" && url.includes(entry)),
      url,
    );
  }
  assert.deepEqual(calls.setMaxNetworkRequests, [0]);
  assert.deepEqual(calls.disableConsoleLogOverwrite, []);
  assert.deepEqual(calls.setDisablePageTracking, [true]);
});
