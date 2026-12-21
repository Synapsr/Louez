import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { Checkbox, Label, Switch } from "@louez/ui";

// One tap plays one haptic, and two quick taps on two controls play two.

const haptic = mock.fn((_style: string) => {});
const cancelPendingHaptics = mock.fn(() => {});
mock.module("@/lib/native/capabilities", { namedExports: { haptic, cancelPendingHaptics } });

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
  cancelPendingHaptics.mock.resetCalls();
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

const styles = () => haptic.mock.calls.map((call) => call.arguments[0]);

/** The settings' switches and checkboxes as the dashboard renders them (packages/ui). */
const renderLabelledControls = () => {
  const container = document.createElement("div");
  document.body.append(container);
  const controls = createRoot(container);
  act(() =>
    controls.render(
      <div>
        {/* As settings/export/customer-export-options.tsx: a label beside its switch. */}
        <Label id="period-label" htmlFor="period">
          Period only
        </Label>
        <Switch id="period" />
        {/* As settings/export/contract-statuses-field.tsx: a label around its checkbox. */}
        <Label id="confirmed-label">
          <Checkbox defaultChecked />
          <span id="confirmed-text">Confirmed</span>
        </Label>
        <Label id="locked-label" htmlFor="locked">
          Locked
        </Label>
        <Checkbox id="locked" disabled />
      </div>,
    ),
  );
  return { unmount: () => act(() => controls.unmount()) };
};

/** A real click, as a finger's: a label forwards it to its field. */
const tapOn = (element: Element | null) => {
  assert.ok(element instanceof HTMLElement);
  act(() => element.click());
};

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

test("a tap on a switch's label flips it and plays one tick", () => {
  const { unmount } = renderLabelledControls();
  tapOn(document.getElementById("period-label"));
  assert.equal(document.querySelector('[role="switch"]')?.getAttribute("aria-checked"), "true");
  assert.deepEqual(styles(), ["selection"]);
  unmount();
});

test("a tap on the switch itself plays one tick", () => {
  const { unmount } = renderLabelledControls();
  tapOn(document.querySelector('[role="switch"]'));
  assert.equal(document.querySelector('[role="switch"]')?.getAttribute("aria-checked"), "true");
  assert.deepEqual(styles(), ["selection"]);
  unmount();
});

test("a tap on the label around a checkbox plays one tick", () => {
  const { unmount } = renderLabelledControls();
  tapOn(document.getElementById("confirmed-text"));
  const checkbox = document.getElementById("confirmed-label")?.querySelector('[role="checkbox"]');
  assert.equal(checkbox?.getAttribute("aria-checked"), "false");
  assert.deepEqual(styles(), ["selection"]);
  unmount();
});

test("a tap on a disabled checkbox's label plays nothing", () => {
  const { unmount } = renderLabelledControls();
  tapOn(document.getElementById("locked-label"));
  assert.deepEqual(styles(), []);
  unmount();
});

test("the primary button's tick and the success toast it ends with both play", async () => {
  document.body.innerHTML = `
    <button data-slot="button" data-variant="default" id="save">Save</button>
    <ol data-slot="toast-viewport"></ol>`;
  click("save");
  const toast = document.createElement("li");
  toast.setAttribute("data-type", "success");
  document.querySelector('[data-slot="toast-viewport"]')?.append(toast);
  // The observer reads the toast in a microtask.
  await new Promise((resolve) => setTimeout(resolve, 0));
  // haptic() paces them apart, so the app plays both (lib/native/haptic-pace.ts).
  assert.deepEqual(styles(), ["light", "success"]);
});

test("the haptics still waiting their turn go with the bridge", () => {
  assert.equal(cancelPendingHaptics.mock.callCount(), 0);
  act(() => root?.unmount());
  root = null;
  assert.equal(cancelPendingHaptics.mock.callCount(), 1);
});
