import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  NativeBridgeError,
  isNativeUnavailable,
  nativeRequest,
  sendShellSignal,
  subscribeNativeEvents,
} from "./bridge";
import { LOUEZ_NATIVE_EVENT, type NativeToWebMessage } from "./protocol";

// A WebView's page: the window carries the events, the app's object takes the messages.
// The bridge reads `window` only when called, so it is set up before any call.
const sent: Array<Record<string, unknown>> = [];
const page = new EventTarget();
Object.assign(globalThis, { window: page });

const deliver = (message: NativeToWebMessage) =>
  page.dispatchEvent(new CustomEvent(LOUEZ_NATIVE_EVENT, { detail: message }));

const installApp = (protocolVersion = 1) => {
  Object.assign(page, {
    LouezNative: {
      platform: "android",
      appVersion: "1.0.0",
      protocolVersion,
      postMessage: (json: string) => sent.push(JSON.parse(json)),
      receive: deliver,
    },
  });
};

afterEach(() => {
  sent.length = 0;
  Reflect.deleteProperty(page, "LouezNative");
});

const lastRequestId = () => {
  const id = sent.at(-1)?.id;
  assert.equal(typeof id, "string");
  return String(id);
};

test("a request is posted with an id and resolves with the app's response", async () => {
  installApp();
  const answer = nativeRequest("share", { url: "https://louez.test" });
  const [message] = sent;
  assert.equal(message.channel, "louez");
  assert.equal(message.type, "share");
  assert.deepEqual(message.params, { url: "https://louez.test" });
  const id = lastRequestId();
  deliver({ type: "accepted", id });
  deliver({ type: "response", id, ok: true, result: { shared: true } });
  assert.deepEqual(await answer, { shared: true });
});

test("the app's error comes back with its code", async () => {
  installApp();
  const answer = nativeRequest("app.openSettings", {});
  const id = lastRequestId();
  deliver({ type: "response", id, ok: false, error: { code: "not_allowed", message: "No" } });
  await assert.rejects(answer, (error: unknown) => {
    assert.ok(error instanceof NativeBridgeError);
    assert.equal(error.code, "not_allowed");
    return true;
  });
});

test("no acknowledgement in time: not accepted, which the callers treat as no app", async () => {
  installApp();
  const answer = nativeRequest("haptics", { style: "light" }, { acceptTimeoutMs: 5 });
  await assert.rejects(answer, (error: unknown) => isNativeUnavailable(error));
});

test("accepted, then no answer: a timeout of its own", async () => {
  installApp();
  const answer = nativeRequest(
    "print",
    { html: "<p>x</p>" },
    { acceptTimeoutMs: 5, timeoutMs: 15 },
  );
  deliver({ type: "accepted", id: lastRequestId() });
  await assert.rejects(answer, (error: unknown) => {
    assert.ok(error instanceof NativeBridgeError);
    assert.equal(error.code, "timeout");
    return true;
  });
});

test("without the app, or with an app too old for the request, nothing is posted", async () => {
  await assert.rejects(nativeRequest("share", { text: "a" }), (error: unknown) =>
    isNativeUnavailable(error),
  );
  installApp(0);
  await assert.rejects(nativeRequest("share", { text: "a" }), (error: unknown) =>
    isNativeUnavailable(error),
  );
  assert.equal(sent.length, 0);
});

test("shell signals go on their own channel, and nowhere in a browser", () => {
  sendShellSignal("badge", { pendingReservations: 3 });
  assert.equal(sent.length, 0);
  installApp();
  sendShellSignal("badge", { pendingReservations: 3 });
  assert.deepEqual(sent, [
    { channel: "louez-shell", type: "badge", params: { pendingReservations: 3 } },
  ]);
});

test("the app's events reach every listener until it leaves", () => {
  const seen: string[] = [];
  const stop = subscribeNativeEvents((event) => seen.push(event.type));
  deliver({ type: "tab.reselected" });
  deliver({ type: "push.received", url: null });
  stop();
  deliver({ type: "app.foreground", awaySeconds: 90 });
  assert.deepEqual(seen, ["tab.reselected", "push.received"]);
});
