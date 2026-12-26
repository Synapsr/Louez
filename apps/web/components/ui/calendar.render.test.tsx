import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";

import { Calendar } from "@louez/ui";

import {
  COLUMN_WIDTH,
  layOutCalendar,
  pointFrom,
  ROW_HEIGHT,
  tapAt,
  WEEK_GAP,
} from "@/lib/testing/calendar-layout";
import { mount } from "@/lib/testing/dom";

// The whole grid of days answers a tap: between two weeks or beside a day's
// mark, the closest day is picked, once, and a day that cannot be picked never
// hands its tap to a neighbour.

let unmount = () => {};
beforeEach(layOutCalendar);
afterEach(() => {
  unmount();
  unmount = () => {};
  mock.restoreAll();
});

type CalendarOptions = Pick<
  ComponentProps<typeof Calendar>,
  "density" | "disabled" | "fill" | "showOutsideDays" | "showWeekNumber"
>;

/** June 2030, whose weeks start on Sundays 2, 9, 16… The days picked, in order. */
const renderJune = (options: CalendarOptions = {}) => {
  const picked: number[] = [];
  const view = mount(
    <Calendar
      mode="single"
      defaultMonth={new Date(2030, 5, 1)}
      onSelect={(_selected, day) => picked.push(day.getDate())}
      {...options}
    />,
  );
  unmount = view.unmount;
  return picked;
};

const find = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector);
  assert.ok(element, `the calendar shows ${selector}`);
  return element;
};
const cellOf = (day: number) => find(`td[data-day="2030-06-${String(day).padStart(2, "0")}"]`);
const buttonOf = (day: number) => {
  const button = cellOf(day).querySelector("button");
  assert.ok(button);
  return button;
};
const weekOf = (day: number) => {
  const week = cellOf(day).closest("tr");
  assert.ok(week);
  return week;
};

const CENTRE = { x: 0, y: 0 };
/** Just past a cell's bottom, on its side of the space between two weeks. */
const BELOW = { x: 0, y: ROW_HEIGHT / 2 + WEEK_GAP / 4 };
const ABOVE = { x: 0, y: -BELOW.y };
/** Inside a cell's column, beside its mark. */
const BESIDE = { x: COLUMN_WIDTH / 2 - 1, y: 0 };

const LAYOUTS: [string, CalendarOptions][] = [
  ["default", {}],
  ["comfortable", { density: "comfortable" }],
  ["compact", { density: "compact" }],
  ["stretched", { fill: true }],
];

for (const [name, options] of LAYOUTS) {
  test(`${name}: a tap between two weeks picks the closest day, above or below`, () => {
    const picked = renderJune(options);
    tapAt(weekOf(11), pointFrom(cellOf(11), BELOW));
    assert.deepEqual(picked, [11]);
    tapAt(weekOf(18), pointFrom(cellOf(18), ABOVE));
    assert.deepEqual(picked, [11, 18]);
    tapAt(find("tbody"), pointFrom(cellOf(20), ABOVE));
    assert.deepEqual(picked, [11, 18, 20]);
  });

  test(`${name}: a tap beside a day's mark, or between two columns, picks the day of the column`, () => {
    const picked = renderJune(options);
    tapAt(cellOf(12), pointFrom(cellOf(12), BESIDE));
    assert.deepEqual(picked, [12]);
    tapAt(weekOf(13), pointFrom(cellOf(13), { x: -BESIDE.x, y: 0 }));
    assert.deepEqual(picked, [12, 13]);
  });
}

test("a tap around a disabled day picks nothing, its neighbours included", () => {
  const picked = renderJune({ fill: true, disabled: new Date(2030, 5, 12) });
  const disabled = cellOf(12);
  for (const place of [CENTRE, BESIDE, { x: -BESIDE.x, y: 0 }, BELOW, ABOVE]) {
    tapAt(disabled, pointFrom(disabled, place));
    tapAt(weekOf(12), pointFrom(disabled, place));
  }
  assert.deepEqual(picked, []);
});

test("a tap on a disabled day that the touch browser moves to a neighbour picks nothing", () => {
  const picked = renderJune({ disabled: new Date(2030, 5, 12) });
  tapAt(buttonOf(19), pointFrom(cellOf(19), CENTRE), {
    pressedOn: cellOf(12),
    pressedAt: pointFrom(cellOf(12), BELOW),
  });
  assert.deepEqual(picked, []);
});

test("an empty cell and a week's number pick nothing", () => {
  const picked = renderJune({ showOutsideDays: false, showWeekNumber: true });
  const empty = find("td[data-hidden]");
  tapAt(empty, pointFrom(empty, CENTRE));
  const weekNumber = find('[role="rowheader"]');
  tapAt(weekNumber, pointFrom(weekNumber, CENTRE));
  assert.deepEqual(picked, []);
});

test("a day tapped on its button is picked once, by touch, mouse or keyboard", () => {
  const picked = renderJune();
  tapAt(buttonOf(11), pointFrom(cellOf(11), CENTRE));
  assert.deepEqual(picked, [11]);
  tapAt(buttonOf(12), pointFrom(cellOf(12), CENTRE), { pointerType: "mouse" });
  assert.deepEqual(picked, [11, 12]);
  // Enter and Space reach the button as a click of its own, with no press.
  act(() => buttonOf(13).click());
  assert.deepEqual(picked, [11, 12, 13]);
});

test("a mouse pressed on one day and released on another picks neither", () => {
  const picked = renderJune();
  tapAt(weekOf(14), pointFrom(cellOf(14), CENTRE), {
    pointerType: "mouse",
    pressedOn: buttonOf(11),
    pressedAt: pointFrom(cellOf(11), CENTRE),
  });
  assert.deepEqual(picked, []);
});
