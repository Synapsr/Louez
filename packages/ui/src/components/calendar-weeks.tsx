"use client";

import { type ComponentProps, type MouseEvent, useRef } from "react";

import { nearestElement } from "@louez/ui/lib/nearest-element";

const CELLS = "td, th";

/** The cell under the pointer, or the closest one when it is between two. */
const cellAt = ({ currentTarget, target, clientX, clientY }: MouseEvent<HTMLElement>) =>
  nearestElement(currentTarget.querySelectorAll(CELLS), {
    x: clientX,
    y: clientY,
    // On the very line between two cells, the one the browser found.
    preferred: target instanceof Element ? target.closest(CELLS) : null,
  });

/**
 * The weeks of a month, without a dead zone: a tap that reaches no day's
 * button goes to the day of the closest cell. A cell whose day cannot be
 * picked (disabled, hidden, a week number) keeps the tap for itself, so it
 * never lands on a neighbour.
 */
export const CalendarWeeks = ({
  onPointerDown,
  onPointerCancel,
  onClickCapture,
  onClick,
  ...props
}: ComponentProps<"tbody">) => {
  const lastPress = useRef<{ cell: Element; isTouch: boolean } | null>(null);

  return (
    <tbody
      {...props}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        const cell = cellAt(event);
        lastPress.current = cell && { cell, isTouch: event.pointerType === "touch" };
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event);
        // The press became a scroll: no click will follow.
        lastPress.current = null;
      }}
      onClickCapture={(event) => {
        onClickCapture?.(event);
        // The keyboard and `click()` count no press (`detail` is 0): whatever
        // was pressed before is not theirs.
        const press = event.detail === 0 ? null : lastPress.current;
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
        if (clicked) {
          if (clicked === button) return;
          event.stopPropagation();
        }
        // Does nothing on a disabled button, unless its calendar explains its
        // disabled days (`onDisabledDayClick`): the day says why, picks nothing.
        button?.click();
      }}
      // Always a function: iOS Safari sends no click for a tap on something
      // that is not clickable, and a capturing listener on the page's root
      // does not make it so.
      onClick={(event) => onClick?.(event)}
    />
  );
};
