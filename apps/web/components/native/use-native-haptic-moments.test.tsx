import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

// One tap plays one haptic, and two quick taps on two controls play two.

const haptic = mock.fn((_style: string) => {});
mock.module("@/lib/native/capabilities", { namedExports: { haptic } });

let useNativeHapticMoments: typeof import("./use-native-haptic-moments").useNativeHapticMoments;

before(async () => {
  ({ useNativeHapticMoments } = await import("./use-native-haptic-moments"));
});

const Probe = () => {
  useNativeHapticMoments();
  return null;
};

let root: Root | null = null;

beforeEach(() => {
  haptic.mock.resetCalls();
  root = createRoot(document.createElement("div"));
  act(() => root?.render(<Probe />));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const click = (id: string) =>
  document
    .getElementById(id)
    ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event);

test("two quick taps on two controls play two haptics", () => {
  document.body.innerHTML = `
    <button role="switch" id="first" aria-checked="false"></button>
    <button role="switch" id="second" aria-checked="false"></button>`;
  click("first");
  click("second");
  assert.equal(haptic.mock.callCount(), 2);
});

test("a label forwarding its click to its field plays once", () => {
  document.body.innerHTML = `
    <label data-slot="segmented-control-item"><span role="radio" aria-checked="false"></span><span id="text">Week</span><input type="radio" id="input" /></label>`;
  click("text");
  // The click the label forwards to its radio, in the same tap.
  click("input");
  assert.deepEqual(
    haptic.mock.calls.map((call) => call.arguments[0]),
    ["selection"],
  );
});
