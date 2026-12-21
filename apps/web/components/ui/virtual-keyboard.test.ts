import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  INITIAL_VIRTUAL_KEYBOARD,
  nextVirtualKeyboard,
  type VirtualKeyboardState,
} from "@louez/ui/lib/virtual-keyboard";

// A phone in the Louez app: the page is 915 px tall, 520 px with the keyboard up.
const WIDTH = 412;
const FULL = 915;
const WITH_KEYBOARD = 520;

const run = (steps: { textEntryFocused: boolean; height: number; width?: number }[]) =>
  steps.reduce<VirtualKeyboardState>(
    (state, step) => nextVirtualKeyboard(state, { width: WIDTH, ...step }),
    INITIAL_VIRTUAL_KEYBOARD,
  );

describe("the drawer's keyboard", () => {
  test("lays out for the keyboard as soon as a field is focused", () => {
    const opened = run([
      { textEntryFocused: false, height: FULL },
      { textEntryFocused: true, height: FULL },
    ]);
    assert.equal(opened.open, true);
    assert.equal(run([{ textEntryFocused: true, height: WITH_KEYBOARD }]).open, true);
  });

  test("goes back to its layout once the keyboard is hidden, the field still focused", () => {
    const hidden = run([
      { textEntryFocused: false, height: FULL },
      { textEntryFocused: true, height: FULL },
      { textEntryFocused: true, height: WITH_KEYBOARD },
      { textEntryFocused: true, height: FULL },
    ]);
    assert.equal(hidden.open, false);
    // The page scrolls or moves on: still no keyboard.
    assert.equal(
      nextVirtualKeyboard(hidden, { textEntryFocused: true, height: FULL, width: WIDTH }).open,
      false,
    );
    // A tap on a field brings it back.
    assert.equal(
      nextVirtualKeyboard(hidden, { textEntryFocused: true, height: WITH_KEYBOARD, width: WIDTH })
        .open,
      true,
    );
  });

  test("no field focused, no keyboard", () => {
    const blurred = run([
      { textEntryFocused: false, height: FULL },
      { textEntryFocused: true, height: WITH_KEYBOARD },
      { textEntryFocused: false, height: WITH_KEYBOARD },
    ]);
    assert.equal(blurred.open, false);
    assert.equal(
      nextVirtualKeyboard(blurred, { textEntryFocused: true, height: FULL, width: WIDTH }).open,
      true,
    );
  });

  test("a browser's toolbar that hides or shows is no keyboard", () => {
    const state = run([
      { textEntryFocused: false, height: FULL - 56 },
      { textEntryFocused: true, height: FULL - 56 },
      { textEntryFocused: true, height: FULL },
    ]);
    assert.equal(state.open, true);
  });

  test("a rotation starts over", () => {
    const rotated = run([
      { textEntryFocused: false, height: FULL },
      { textEntryFocused: true, height: WITH_KEYBOARD },
      { textEntryFocused: true, height: 300, width: FULL },
    ]);
    assert.equal(rotated.open, true);
    assert.equal(rotated.tallest, 300);
  });
});
