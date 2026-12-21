import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { continuesTap, hapticControlOf, hapticForControl } from "./util.native-haptics";

// The segmented control as the dashboard renders it: each segment is a label
// around a visually hidden radio (packages/ui), which holds its state.

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const renderPricingChoice = () => {
  const container = document.createElement("div");
  document.body.append(container);
  act(() => {
    root = createRoot(container);
    root.render(
      <SegmentedControl value="day">
        <SegmentedControlItem value="day">Day</SegmentedControlItem>
        {/* Locked by the store's reservations, as the pricing mode can be. */}
        <SegmentedControlItem value="hour" disabled>
          Hour
        </SegmentedControlItem>
        <SegmentedControlItem value="week">Week</SegmentedControlItem>
      </SegmentedControl>,
    );
  });
  const segment = (name: string) => {
    const label = [...container.querySelectorAll("label")].find((item) =>
      item.textContent?.includes(name),
    );
    assert.ok(label, `the ${name} segment`);
    const text = label.querySelector(".truncate");
    assert.ok(text, `the ${name} segment's text`);
    return text;
  };
  return { segment };
};

/** The haptic a tap on `target` plays. */
const tap = (target: Element) => {
  const control = hapticControlOf(target);
  return control ? hapticForControl(control) : null;
};

test("a segment ticks when the choice moves to it", () => {
  const { segment } = renderPricingChoice();
  assert.equal(tap(segment("Week")), "selection");
});

test("the chosen segment plays nothing", () => {
  const { segment } = renderPricingChoice();
  assert.equal(tap(segment("Day")), null);
});

test("a disabled segment plays nothing, though it is not chosen", () => {
  const { segment } = renderPricingChoice();
  assert.equal(hapticControlOf(segment("Hour")), null);
});

test("the click a segment forwards to its radio is the same tap", () => {
  const { segment } = renderPricingChoice();
  const target = segment("Week");
  const control = hapticControlOf(target);
  assert.ok(control);
  const forwardedTo = target.closest("label")?.control;
  assert.ok(forwardedTo, "the segment's radio input");
  const forwarded = hapticControlOf(forwardedTo);
  assert.ok(forwarded);
  assert.equal(continuesTap({ control, target }, forwarded), true);
  // The next segment is another tap.
  const other = hapticControlOf(segment("Day"));
  assert.ok(other);
  assert.equal(continuesTap({ control, target }, other), false);
});
