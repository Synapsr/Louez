"use client";

import { type ComponentProps, type MouseEvent, useRef } from "react";

import { nearestElement } from "@louez/ui/lib/nearest-element";

/** The cell under the pointer, or the closest one when it is between two. */
const cellAt = ({ currentTarget, clientX, clientY }: MouseEvent<HTMLElement>) =>
  nearestElement(currentTarget.querySelectorAll("td, th"), clientX, clientY);

/**
 * The weeks of a month, without a dead zone: a tap that reaches no day's
 * button goes to the day of the closest cell. A cell whose day cannot be
 * picked (disabled, hidden, a week number) keeps the tap for itself, so it
 * never lands on a neighbour.
 */
export const CalendarWeeks = (props: ComponentProps<"tbody">) => {
  const lastPress = useRef<{ cell: Element | null; isTouch: boolean } | null>(null);

  return (
    <tbody
      {...props}
      onPointerDown={(event) => {
        lastPress.current = { cell: cellAt(event), isTouch: event.pointerType === "touch" };
      }}
      onClickCapture={(event) => {
        const press = lastPress.current;
        lastPress.current = null;
        const clicked = event.target instanceof Element ? event.target.closest("button") : null;
        // A mouse, the keyboard or `click()` on a day: its button answers.
        if (clicked && !press?.isTouch) return;

        // A touch browser may move the click to an active neighbour: the
        // finger's own place counts.
        const cell = press?.isTouch ? press.cell : cellAt(event);
        // Pressed on one day and released on another: the press was given up.
        if (press && press.cell !== cell) return;

        const button = cell?.querySelector("button");
        if (clicked && clicked === button) return;
        event.stopPropagation();
        // Does nothing on a disabled button.
        button?.click();
      }}
      // iOS Safari sends no click for a tap on something that is not clickable,
      // and a capturing listener on the page's root does not make it so.
      onClick={() => {}}
    />
  );
};
