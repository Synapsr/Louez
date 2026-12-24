// The browser comes first: dnd-kit reads it when its modules load.
import "./install-dom";

import assert from "node:assert/strict";
import { act } from "react";

/**
 * A mouse drag of a dnd-kit list's line, played on the real library with
 * pointer events. happy-dom lays nothing out and lacks a few browser parts
 * dnd-kit reads: they are given here, for the tests that drag only.
 */

const LINE_HEIGHT = 32;
const LINE_WIDTH = 300;
/** Far above what a drag takes, for a machine under load. */
const TIMEOUT_MS = 10_000;

const DRAGGED = "data-dnd-dragging";
const PLACEHOLDER = "data-dnd-placeholder";

Object.assign(globalThis, {
  Document: window.Document,
  ShadowRoot: window.ShadowRoot,
  PointerEvent: window.PointerEvent,
  CSSStyleSheet: window.CSSStyleSheet,
  KeyframeEffect: window.KeyframeEffect,
});
document.getAnimations = () => [];

const middleOf = (index: number) => (index + 0.5) * LINE_HEIGHT;

/** The list's lines in order; the dragged one floats, its placeholder holds its place. */
const placesOf = (list: Element) =>
  [...list.children].filter((line) => !line.hasAttribute(DRAGGED));

/**
 * Lines of one height, one under the other, the dragged one under the pointer.
 * The rest takes the whole page: dnd-kit leaves out a line its ancestors clip.
 */
const layOut = (list: Element, pointerY: () => number) => {
  const rectOf = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.parentElement !== list) {
      return new window.DOMRect(0, 0, window.innerWidth, window.innerHeight);
    }
    const middle = this.hasAttribute(DRAGGED) ? pointerY() : middleOf(placesOf(list).indexOf(this));
    return new window.DOMRect(0, middle - LINE_HEIGHT / 2, LINE_WIDTH, LINE_HEIGHT);
  };
  return () => {
    window.HTMLElement.prototype.getBoundingClientRect = rectOf;
  };
};

/** Repeats `step` until `done`: dnd-kit works over several frames and drops moves meanwhile. */
const until = async (done: () => boolean, label: string, step: () => void = () => {}) => {
  const deadline = performance.now() + TIMEOUT_MS;
  while (!done()) {
    assert.ok(performance.now() < deadline, `${label}, within ${TIMEOUT_MS} ms`);
    await act(async () => {
      step();
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
};

/** Drags the line `grip` belongs to over place `over`, then drops it or cancels the drag. */
export const dragLine = async (
  grip: HTMLElement,
  { over, end }: { over: number; end: "drop" | "cancel" },
) => {
  const line = grip.closest("li");
  const list = line?.parentElement;
  assert.ok(line && list, "a grip in a list's line");

  let pointerY = middleOf(placesOf(list).indexOf(line));
  const point = (target: EventTarget, type: string) =>
    target.dispatchEvent(
      new window.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        clientX: LINE_WIDTH / 2,
        clientY: pointerY,
      }),
    );

  const restoreLayout = layOut(list, () => pointerY);
  try {
    await act(async () => {
      point(grip, "pointerdown");
    });
    await until(() => list.querySelector(`[${PLACEHOLDER}]`) !== null, "the line is lifted");

    pointerY = middleOf(over);
    await until(
      () => placesOf(list)[over]?.hasAttribute(PLACEHOLDER) === true,
      `the line is over place ${over}`,
      () => point(document, "pointermove"),
    );

    await act(async () => {
      point(document, end === "drop" ? "pointerup" : "pointercancel");
    });
    await until(
      () => list.querySelector(`[${DRAGGED}], [${PLACEHOLDER}]`) === null,
      "the line is put down",
    );
  } finally {
    restoreLayout();
  }
};
