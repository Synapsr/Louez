import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";

import { Calendar } from "@louez/ui";
import { CalendarWeeks } from "@louez/ui/components/calendar-weeks";
import { nearestElement } from "@louez/ui/lib/nearest-element";

import {
  COLUMN_WIDTH,
  layOutCalendar,
  pointFrom,
  ROW_HEIGHT,
  scrollFrom,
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
  | "components"
  | "density"
  | "disabled"
  | "fill"
  | "onDisabledDayClick"
  | "showOutsideDays"
  | "showWeekNumber"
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

/** The calendar's weeks as a caller wraps them, with handlers of its own. */
const listeningWeeks = (heard: string[]) => (props: ComponentProps<"tbody">) => (
  <CalendarWeeks
    {...props}
    onPointerDown={() => heard.push("pointerdown")}
    onPointerCancel={() => heard.push("pointercancel")}
    onClickCapture={() => heard.push("click capture")}
    onClick={() => heard.push("click")}
  />
);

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

/** Enter on a day, as the browser reports it: a click that counts no press. */
const pressEnter = (button: HTMLElement) =>
  act(() => {
    button.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }),
    );
  });

for (const [name, disabled] of [
  ["an open day", undefined],
  ["a disabled day", new Date(2030, 5, 11)],
] as const) {
  test(`after a scroll begun on ${name}, the keyboard and click() pick their own day`, () => {
    const picked = renderJune({ disabled });
    scrollFrom(cellOf(11), pointFrom(cellOf(11), CENTRE));
    pressEnter(buttonOf(13));
    assert.deepEqual(picked, [13]);
    scrollFrom(cellOf(11), pointFrom(cellOf(11), CENTRE));
    act(() => buttonOf(14).click());
    assert.deepEqual(picked, [13, 14]);
  });

  test(`after a press on ${name} that made no click, the keyboard and click() pick their own day`, () => {
    const picked = renderJune({ disabled });
    const press = () =>
      act(() => {
        const { x, y } = pointFrom(cellOf(11), CENTRE);
        cellOf(11).dispatchEvent(
          new window.PointerEvent("pointerdown", {
            bubbles: true,
            pointerType: "touch",
            clientX: x,
            clientY: y,
          }),
        );
      });
    press();
    pressEnter(buttonOf(13));
    press();
    act(() => buttonOf(14).click());
    assert.deepEqual(picked, [13, 14]);
  });
}

test("a scroll begun on a day is forgotten by the next click of the grid", () => {
  const picked = renderJune();
  scrollFrom(cellOf(11), pointFrom(cellOf(11), CENTRE));
  const { x, y } = pointFrom(cellOf(18), ABOVE);
  act(() => {
    weekOf(18).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, detail: 1, clientX: x, clientY: y }),
    );
  });
  assert.deepEqual(picked, [18]);
});

test("on the very line between two days, touch and mouse pick the day the browser found", () => {
  const picked = renderJune();
  const line = pointFrom(cellOf(12), { x: COLUMN_WIDTH / 2, y: 0 });
  const middle = pointFrom(cellOf(12), { x: 0, y: (ROW_HEIGHT + WEEK_GAP) / 2 });
  for (const pointerType of ["touch", "mouse"] as const) {
    tapAt(buttonOf(12), line, { pointerType });
    tapAt(buttonOf(13), line, { pointerType });
    tapAt(cellOf(13), line, { pointerType });
    tapAt(buttonOf(19), middle, { pointerType });
  }
  assert.deepEqual(picked, [12, 13, 13, 19, 12, 13, 13, 19]);
});

test("a cell that takes no place is never the closest, an invisible one keeps its own", () => {
  const cell = (box: DOMRect) => {
    const element = document.createElement("td");
    element.getBoundingClientRect = () => box;
    return element;
  };
  const gone = cell(new window.DOMRect());
  const invisible = cell(new window.DOMRect(10, 10, 50, 44));
  invisible.className = "invisible";
  const shown = cell(new window.DOMRect(60, 10, 50, 44));
  const cells = [gone, invisible, shown];
  assert.equal(nearestElement(cells, { x: 0, y: 0 }), invisible);
  assert.equal(nearestElement(cells, { x: 0, y: 0, preferred: gone }), invisible);
  assert.equal(nearestElement(cells, { x: 80, y: 20 }), shown);
  assert.equal(nearestElement([gone], { x: 0, y: 0 }), null);
});

test("the caller's own handlers of the weeks are kept, and the days still answer", () => {
  const heard: string[] = [];
  const picked = renderJune({ components: { Weeks: listeningWeeks(heard) } });
  tapAt(weekOf(11), pointFrom(cellOf(11), BELOW));
  assert.deepEqual(picked, [11]);
  // The tap, then the click it gives the day, whose button keeps it to itself.
  assert.deepEqual(heard, ["pointerdown", "click capture", "click capture", "click"]);

  heard.length = 0;
  scrollFrom(cellOf(12), pointFrom(cellOf(12), CENTRE));
  assert.deepEqual(heard, ["pointerdown", "pointercancel"]);
  assert.equal(typeof find("tbody").onclick, "function", "iOS Safari sends the grid its taps");
});

// A calendar that explains its disabled days hears every press of one, and
// still never picks it nor hands it to a neighbour.

/** June 2030 with the 12th disabled: the days picked, and the disabled days explained. */
const renderExplaining = (options: CalendarOptions = {}) => {
  const explained: number[] = [];
  const picked = renderJune({
    disabled: new Date(2030, 5, 12),
    onDisabledDayClick: (day) => explained.push(day.getDate()),
    ...options,
  });
  return { picked, explained };
};

test("without a caller to explain it, a disabled day keeps its native disabled button", () => {
  renderJune({ disabled: new Date(2030, 5, 12) });
  assert.equal(buttonOf(12).disabled, true);
  assert.equal(buttonOf(12).hasAttribute("aria-disabled"), false);
});

test("a disabled day that explains itself is marked for assistive technologies, and reachable", () => {
  renderExplaining();
  const button = buttonOf(12);
  assert.equal(button.disabled, false, "the keyboard and screen readers can still press it");
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(cellOf(12).hasAttribute("data-disabled"), true);
  assert.match(cellOf(12).className, /rdp-disabled/);
  // It keeps its own pointer, and looks no more bookable for it.
  assert.equal(button.classList.contains("pointer-events-none"), false);
  for (const looksBookable of ["cursor-pointer", "hover:bg-muted", "hover:text-foreground"]) {
    assert.equal(button.classList.contains(looksBookable), false, looksBookable);
    assert.equal(buttonOf(11).classList.contains(looksBookable), true, looksBookable);
  }
  assert.ok(button.classList.contains("cursor-default"));
  assert.equal(buttonOf(11).hasAttribute("aria-disabled"), false);
});

test("a mouse anywhere on a disabled day that explains itself, edges included, explains it", () => {
  const { picked, explained } = renderExplaining();
  const edge = { x: COLUMN_WIDTH / 2 - 1, y: ROW_HEIGHT / 2 - 1 };
  const places = [
    CENTRE,
    { x: edge.x, y: 0 },
    { x: -edge.x, y: 0 },
    { x: 0, y: edge.y },
    { x: 0, y: -edge.y },
    edge,
    { x: -edge.x, y: -edge.y },
  ];
  for (const place of places) {
    tapAt(buttonOf(12), pointFrom(cellOf(12), place), { pointerType: "mouse" });
  }
  assert.deepEqual(picked, [], "no neighbour is picked");
  assert.deepEqual(
    explained,
    places.map(() => 12),
  );
});

for (const [name, options] of LAYOUTS) {
  test(`${name}: a press on, beside or around a disabled day explains it, and picks no neighbour`, () => {
    const { picked, explained } = renderExplaining(options);
    const disabled = cellOf(12);
    let presses = 0;
    for (const pointerType of ["touch", "mouse"] as const) {
      for (const place of [CENTRE, BESIDE, { x: -BESIDE.x, y: 0 }, BELOW, ABOVE]) {
        tapAt(disabled, pointFrom(disabled, place), { pointerType });
        tapAt(weekOf(12), pointFrom(disabled, place), { pointerType });
        presses += 2;
      }
    }
    assert.deepEqual(picked, []);
    assert.deepEqual(
      explained,
      Array.from({ length: presses }, () => 12),
    );
  });
}

test("a disabled day the touch browser moves to a neighbour is explained, the neighbour not picked", () => {
  const { picked, explained } = renderExplaining();
  tapAt(buttonOf(19), pointFrom(cellOf(19), CENTRE), {
    pressedOn: cellOf(12),
    pressedAt: pointFrom(cellOf(12), BELOW),
  });
  assert.deepEqual(picked, []);
  assert.deepEqual(explained, [12]);
});

test("Enter or Space on a disabled day explains it; the days around it are picked as before", () => {
  const { picked, explained } = renderExplaining();
  act(() => buttonOf(12).focus());
  assert.ok(document.activeElement === buttonOf(12), "the day has the focus");
  pressEnter(buttonOf(12));
  assert.deepEqual(explained, [12]);
  assert.deepEqual(picked, []);

  tapAt(buttonOf(11), pointFrom(cellOf(11), CENTRE));
  tapAt(weekOf(13), pointFrom(cellOf(13), BELOW));
  pressEnter(buttonOf(14));
  assert.deepEqual(picked, [11, 13, 14]);
  assert.deepEqual(explained, [12], "an open day is never explained");
});

/** A key pressed on the focused day. */
const pressKey = (key: string) =>
  act(() => {
    const focused = document.activeElement;
    assert.ok(focused instanceof window.HTMLElement, "a day has the focus");
    focused.dispatchEvent(
      new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
const focusedDay = () => document.activeElement?.closest("td")?.getAttribute("data-day") ?? null;

test("without a caller to explain them, the arrow keys skip the disabled days", () => {
  renderJune({ disabled: new Date(2030, 5, 12) });
  act(() => buttonOf(11).focus());
  pressKey("ArrowRight");
  assert.equal(focusedDay(), "2030-06-13");
});

test("the arrow keys, Home and End land on the disabled days that explain themselves", () => {
  // Wednesday 12 and Sunday 9, which starts its week.
  const { picked, explained } = renderExplaining({
    disabled: [new Date(2030, 5, 9), new Date(2030, 5, 12)],
  });
  act(() => buttonOf(11).focus());
  pressKey("ArrowRight");
  assert.equal(focusedDay(), "2030-06-12");
  pressEnter(buttonOf(12));
  assert.deepEqual(explained, [12]);
  assert.equal(focusedDay(), "2030-06-12", "the day keeps the focus");

  pressKey("ArrowRight");
  assert.equal(focusedDay(), "2030-06-13", "and the arrows go on from it");
  pressKey("ArrowLeft");
  pressKey("ArrowUp");
  assert.equal(focusedDay(), "2030-06-05");
  pressKey("ArrowDown");
  assert.equal(focusedDay(), "2030-06-12");
  pressKey("Home");
  assert.equal(focusedDay(), "2030-06-09");
  pressEnter(buttonOf(9));
  assert.deepEqual(explained, [12, 9]);
  pressKey("End");
  assert.equal(focusedDay(), "2030-06-15");
  assert.deepEqual(picked, [], "moving and explaining pick nothing");
});

test("Tab never stops on a disabled day that explains itself, even while it has the focus", () => {
  renderExplaining();
  act(() => buttonOf(11).focus());
  pressKey("ArrowRight");
  assert.equal(focusedDay(), "2030-06-12");
  const stops = [...document.querySelectorAll<HTMLButtonElement>("td button")].filter(
    (button) => button.tabIndex === 0,
  );
  assert.equal(stops.length, 1, "one Tab stop in the grid");
  assert.equal(stops[0]?.getAttribute("aria-disabled"), null, "an open day");
  assert.equal(buttonOf(12).tabIndex, -1);
});
