import { mock } from "node:test";
import { act } from "react";

// The test's browser lays nothing out: these place a calendar's cells as a
// real one does, columns side by side and a space between two weeks, and tap
// at a point of that layout.

export const COLUMN_WIDTH = 50;
export const ROW_HEIGHT = 44;
export const WEEK_GAP = 8;

/** Gives every calendar cell of the page its place, until the mocks are reset. */
export const layOutCalendar = () => {
  mock.method(window.HTMLElement.prototype, "getBoundingClientRect", function (this: HTMLElement) {
    const row = this.closest("tr");
    if (!row?.parentElement) return new window.DOMRect();
    const column = [...row.children].indexOf(this);
    const week = [...row.parentElement.children].indexOf(row);
    return new window.DOMRect(
      column * COLUMN_WIDTH,
      WEEK_GAP + week * (ROW_HEIGHT + WEEK_GAP),
      COLUMN_WIDTH,
      ROW_HEIGHT,
    );
  });
};

interface Point {
  x: number;
  y: number;
}

/** A point of a cell, from its centre. */
export const pointFrom = (cell: Element, { x, y }: Point): Point => {
  const { left, top, width, height } = cell.getBoundingClientRect();
  return { x: left + width / 2 + x, y: top + height / 2 + y };
};

/** A finger put down on a cell, which then scrolls the page: no click follows. */
export const scrollFrom = (on: Element, { x, y }: Point) => {
  act(() => {
    for (const type of ["pointerdown", "pointercancel"]) {
      on.dispatchEvent(
        new window.PointerEvent(type, {
          bubbles: true,
          pointerType: "touch",
          clientX: x,
          clientY: y,
        }),
      );
    }
  });
};

/** A press and the click it makes: `on` is what the browser finds at each point. */
export const tapAt = (
  on: Element,
  point: Point,
  {
    pointerType = "touch",
    pressedOn = on,
    pressedAt = point,
  }: { pointerType?: "touch" | "mouse"; pressedOn?: Element; pressedAt?: Point } = {},
) => {
  act(() => {
    pressedOn.dispatchEvent(
      new window.PointerEvent("pointerdown", {
        bubbles: true,
        pointerType,
        clientX: pressedAt.x,
        clientY: pressedAt.y,
      }),
    );
    on.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        // One press: a click from the keyboard or `click()` counts none.
        detail: 1,
        clientX: point.x,
        clientY: point.y,
      }),
    );
  });
};
