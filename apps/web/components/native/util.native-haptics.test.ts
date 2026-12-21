import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  continuesTap,
  hapticControlOf,
  hapticForControl,
  hapticForToast,
} from "./util.native-haptics";

afterEach(() => {
  document.body.innerHTML = "";
});

/** The haptic a tap on the element `#id` plays. */
function tap(id: string) {
  const control = hapticControlOf(document.getElementById(id));
  return control ? hapticForControl(control) : null;
}

test("a value that flips ticks at each tap", () => {
  document.body.innerHTML = `
    <button role="switch" aria-checked="true"><span id="switch-thumb"></span></button>
    <button role="checkbox" id="checkbox" aria-checked="false"></button>
    <button data-slot="toggle" id="toggle" data-pressed></button>`;
  assert.equal(tap("switch-thumb"), "selection");
  assert.equal(tap("checkbox"), "selection");
  assert.equal(tap("toggle"), "selection");
});

test("a choice ticks when it moves, never on what is already chosen", () => {
  document.body.innerHTML = `
    <div role="tablist">
      <button data-slot="tabs-tab" role="tab" id="tab-on" aria-selected="true" data-active></button>
      <button data-slot="tabs-tab" role="tab" id="tab-off" aria-selected="false"></button>
    </div>
    <div data-slot="segmented-control">
      <label data-slot="segmented-control-item"><span role="radio" aria-checked="true"></span><span id="segment-on">Day</span></label>
      <label data-slot="segmented-control-item"><span role="radio" aria-checked="false"></span><span id="segment-off">Week</span></label>
    </div>
    <div data-slot="select-item" id="option-on" data-selected></div>
    <div data-slot="select-item" id="option-off"></div>`;
  assert.equal(tap("tab-on"), null);
  assert.equal(tap("tab-off"), "selection");
  assert.equal(tap("segment-on"), null);
  assert.equal(tap("segment-off"), "selection");
  assert.equal(tap("option-on"), null);
  assert.equal(tap("option-off"), "selection");
});

test("the primary button taps lightly, a destructive confirmation warns", () => {
  document.body.innerHTML = `
    <button data-slot="button" data-variant="default"><span id="save">Save</span></button>
    <button data-slot="button" data-variant="outline" id="cancel">Cancel</button>
    <a data-slot="button" data-variant="default" id="link" href="/dashboard/products">Products</a>
    <div role="alertdialog">
      <button data-slot="button" data-variant="destructive" id="delete">Delete</button>
    </div>`;
  assert.equal(tap("save"), "light");
  assert.equal(tap("cancel"), null);
  assert.equal(tap("link"), null);
  assert.equal(tap("delete"), "warning");
});

test("a disabled control plays nothing", () => {
  document.body.innerHTML = `
    <button data-slot="button" data-variant="default" id="pending" disabled>Save</button>
    <button role="switch" id="locked" aria-disabled="true"></button>`;
  assert.equal(hapticControlOf(document.getElementById("pending")), null);
  assert.equal(hapticControlOf(document.getElementById("locked")), null);
});

test("a toast plays its outcome; information and loading stay quiet", () => {
  assert.equal(hapticForToast("success"), "success");
  assert.equal(hapticForToast("warning"), "warning");
  assert.equal(hapticForToast("error"), "error");
  assert.equal(hapticForToast("info"), null);
  assert.equal(hapticForToast("loading"), null);
  assert.equal(hapticForToast(null), null);
});

test("a label's forwarded click is the same tap, another control a new one", () => {
  document.body.innerHTML = `
    <label id="label" for="notify">Notify</label>
    <button role="switch" id="notify" aria-checked="false"></button>
    <button role="checkbox" id="other" aria-checked="false"></button>
    <label data-slot="segmented-control-item" id="segment"><span role="radio" aria-checked="false"></span><input type="radio" id="segment-input" /></label>`;
  const at = (id: string): HTMLElement => {
    const element = document.getElementById(id);
    assert.ok(element, `#${id}`);
    return element;
  };
  const notify = { control: at("notify"), target: at("label") };
  assert.equal(continuesTap(notify, at("notify")), true);
  assert.equal(continuesTap(notify, at("other")), false);
  const segment = { control: at("segment"), target: at("segment") };
  const forwarded = hapticControlOf(at("segment-input"));
  assert.ok(forwarded);
  assert.equal(continuesTap(segment, forwarded), true);
  assert.equal(continuesTap(segment, at("other")), false);
  // A second tap on the same switch is the same control: the hook times it.
  assert.equal(continuesTap({ control: at("other"), target: at("other") }, at("other")), true);
});
