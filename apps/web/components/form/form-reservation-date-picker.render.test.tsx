import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";
import { NextIntlClientProvider } from "next-intl";

import { blur, focus, mount, pressKey, typeInto } from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";

import { ReservationDatePickerControl } from "./form-reservation-date-picker";

// A reservation's period field reads its date with the day of the week while
// it is not edited: in full where the field is wide enough, abbreviated where
// not, always in the store's zone, and in full on hover. Focus brings back
// the text it always edited and parsed, and leaving it untouched changes
// nothing.

// A canvas that measures every character 7px wide, and a field whose width the test sets.
const CHAR_WIDTH = 7;
let fieldWidth = 400;
const observers = new Set<{ callback: ResizeObserverCallback }>();

class TestResizeObserver {
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
  observe() {
    observers.add(this);
  }
  unobserve() {}
  disconnect() {
    observers.delete(this);
  }
}

Object.assign(globalThis, { ResizeObserver: TestResizeObserver });
Object.defineProperty(window.HTMLElement.prototype, "clientWidth", {
  configurable: true,
  get: () => fieldWidth,
});
Object.defineProperty(window.HTMLCanvasElement.prototype, "getContext", {
  configurable: true,
  value: () => ({ font: "", measureText: (text: string) => ({ width: text.length * CHAR_WIDTH }) }),
});

const resize = (width: number) => {
  fieldWidth = width;
  act(() => {
    for (const observer of observers) observer.callback([], {} as ResizeObserver);
  });
};

// Thursday 27 August 2026, 09:00 in Paris (07:00 UTC), seconds included as a stored date may have.
const PICKUP = new Date("2026-08-27T07:00:42.000Z");
const FULL = "Thursday, August 27, 2026 at 9:00 AM";
const SHORT = "Thu, Aug 27, 2026 at 9:00 AM";

const messagesByLocale = { en: enMessages, fr: frMessages };

const renderPicker = ({
  showWeekday,
  locale = "en",
  showTime,
  initial = PICKUP,
  range = false,
  timezone = "Europe/Paris",
}: {
  showWeekday?: boolean;
  locale?: "en" | "fr";
  showTime?: boolean;
  /** The value the field starts with; null for an empty field. */
  initial?: Date | null;
  /** The field as a period's start, its end beside it. */
  range?: boolean;
  /** The store's. */
  timezone?: string;
}) => {
  const onChange = mock.fn<(date: Date | undefined) => void>();
  const onOtherChange = mock.fn<(date: Date | undefined) => void>();
  // The value from outside, as the calendar or a quick length sets it while the field is focused.
  let setFromOutside: (date: Date | undefined) => void = () => {};
  const Picker = () => {
    const [value, setValue] = useState<Date | undefined>(initial ?? undefined);
    const [end, setEnd] = useState<Date | undefined>(undefined);
    setFromOutside = setValue;
    return (
      <ReservationDatePickerControl
        id="start"
        label="Start"
        value={value}
        onChange={(date) => {
          onChange(date);
          setValue(date);
        }}
        timezone={timezone}
        showWeekday={showWeekday}
        showTime={showTime}
        range={
          range
            ? {
                role: "start",
                otherValue: end,
                onOtherChange: (date) => {
                  onOtherChange(date);
                  setEnd(date);
                },
              }
            : undefined
        }
      />
    );
  };
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider
        locale={locale}
        timeZone={timezone}
        messages={messagesByLocale[locale]}
      >
        <Picker />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  const input = view.container.querySelector<HTMLInputElement>("input#start");
  assert.ok(input, "the date field");
  return {
    ...view,
    input,
    onChange,
    onOtherChange,
    setValue: (date: Date | undefined) => act(() => setFromOutside(date)),
  };
};

/** Opens the calendar and picks a day of September 2026. */
const pickDay = (day: number) => {
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-label="Select"]');
  assert.ok(trigger, "the calendar trigger");
  act(() => trigger.click());
  const key = new Date(2026, 8, day).toLocaleDateString();
  const button = document.querySelector<HTMLButtonElement>(`button[data-day="${key}"]`);
  assert.ok(button, `the day ${key}`);
  act(() => button.click());
};

let unmount: (() => void) | undefined;
beforeEach(() => {
  fieldWidth = 400;
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

test("without showWeekday the field reads as it always did, with no title", () => {
  const view = renderPicker({});
  unmount = view.unmount;
  assert.equal(view.input.value, "August 27th, 2026 at 9:00 AM");
  assert.equal(view.input.getAttribute("title"), null);
  resize(120);
  assert.equal(view.input.value, "August 27th, 2026 at 9:00 AM");
});

test("with showWeekday a wide field reads the full day, a narrow one the short day, and back", () => {
  const view = renderPicker({ showWeekday: true });
  unmount = view.unmount;
  assert.equal(view.input.value, FULL);
  assert.equal(view.input.getAttribute("title"), FULL);

  // The full reading needs 36 × 7 = 252px; the short one 196px.
  resize(240);
  assert.equal(view.input.value, SHORT);
  assert.equal(view.input.getAttribute("title"), FULL, "the full date stays on hover");

  // Narrower than either: the short one, never an empty field.
  resize(120);
  assert.equal(view.input.value, SHORT);

  resize(400);
  assert.equal(view.input.value, FULL);
});

test("a date-only field reads its day without a time", () => {
  const view = renderPicker({ showWeekday: true, showTime: false });
  unmount = view.unmount;
  assert.equal(view.input.value, "Thursday, August 27, 2026");
  resize(140);
  assert.equal(view.input.value, "Thu, Aug 27, 2026");
});

test("focus brings back the editable text; leaving it untouched changes nothing", () => {
  const view = renderPicker({ showWeekday: true });
  unmount = view.unmount;
  resize(240);
  assert.equal(view.input.value, SHORT);

  focus(view.input);
  assert.equal(view.input.value, "August 27th, 2026 at 9:00 AM", "the text it always edited");
  blur(view.input);

  assert.equal(view.onChange.mock.callCount(), 0, "no change, so no dirty form");
  assert.equal(view.input.value, SHORT);

  // Enter on the untouched text is no edit either.
  focus(view.input);
  pressKey(view.input, "Enter");
  blur(view.input);
  assert.equal(view.onChange.mock.callCount(), 0);
});

test("an untouched field without showWeekday is no edit either", () => {
  const view = renderPicker({});
  unmount = view.unmount;
  focus(view.input);
  blur(view.input);
  assert.equal(view.onChange.mock.callCount(), 0);
});

test("what is typed is still parsed, explicit or natural, in the store's zone", () => {
  const view = renderPicker({ showWeekday: true, locale: "fr" });
  unmount = view.unmount;
  assert.equal(view.input.value, "jeudi 27 août 2026 à 09:00");

  focus(view.input);
  assert.equal(view.input.value, "27 août 2026 à 09:00");
  // An explicit day keeps the field's time: 09:00 in Paris, summer time.
  typeInto(view.input, "03/09/2026");
  blur(view.input);

  assert.equal(view.onChange.mock.callCount(), 1);
  assert.equal(
    view.onChange.mock.calls[0]?.arguments[0]?.toISOString(),
    "2026-09-03T07:00:00.000Z",
  );
  assert.equal(view.input.value, "jeudi 3 septembre 2026 à 09:00");
  assert.equal(view.input.getAttribute("title"), "jeudi 3 septembre 2026 à 09:00");

  // Natural language goes through chrono as before.
  focus(view.input);
  typeInto(view.input, "5 septembre 2026");
  blur(view.input);
  assert.equal(view.onChange.mock.callCount(), 2);
  assert.match(view.input.value, /^samedi 5 septembre 2026 à /);
});

test("what is typed is on the store's clock, whatever the browser's", () => {
  // 14 August 2026 at 22:00 in Los Angeles: the 15th in UTC and in Paris.
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-08-15T05:00:00.000Z") });
  try {
    const view = renderPicker({ timezone: "America/Los_Angeles", initial: null });
    unmount = view.unmount;
    const typed = (text: string) => {
      focus(view.input);
      typeInto(view.input, text);
      blur(view.input);
      return view.onChange.mock.calls.at(-1)?.arguments[0]?.toISOString();
    };
    assert.equal(typed("tomorrow at 2pm"), "2026-08-15T21:00:00.000Z");
    assert.equal(typed("today at 11pm"), "2026-08-15T06:00:00.000Z");
    assert.equal(typed("August 20, 2026 at 9:00 AM"), "2026-08-20T16:00:00.000Z");
  } finally {
    mock.timers.reset();
  }
});

test("a value set while the field is focused, nothing typed, survives the blur", () => {
  const view = renderPicker({ showWeekday: true });
  unmount = view.unmount;
  focus(view.input);
  // The calendar, a quick length or the other end moves the date meanwhile.
  const next = new Date("2026-09-03T07:00:00.000Z");
  view.setValue(next);
  assert.equal(view.input.value, "September 3rd, 2026 at 9:00 AM", "the field follows it");
  blur(view.input);

  assert.equal(view.onChange.mock.callCount(), 0, "the old text is not parsed back over it");
  assert.equal(view.input.value, "Thursday, September 3, 2026 at 9:00 AM");
});

test("an empty field given a date while focused keeps it on blur", () => {
  const view = renderPicker({ showWeekday: true, initial: null });
  unmount = view.unmount;
  assert.equal(view.input.value, "");
  focus(view.input);
  view.setValue(new Date("2026-09-03T07:00:00.000Z"));
  blur(view.input);

  assert.equal(view.onChange.mock.callCount(), 0, "the empty text does not clear it");
  assert.equal(view.input.value, "Thursday, September 3, 2026 at 9:00 AM");
});

test("Enter commits and keeps the editable text while the field keeps the focus", () => {
  const view = renderPicker({ showWeekday: true, locale: "fr" });
  unmount = view.unmount;
  focus(view.input);
  typeInto(view.input, "03/09/2026");
  pressKey(view.input, "Enter");

  assert.equal(view.onChange.mock.callCount(), 1);
  assert.equal(view.input.value, "3 septembre 2026 à 09:00", "the editable text, not the weekday");

  // Still focused: what is typed next shows, and the blur commits it.
  typeInto(view.input, "04/09/2026");
  assert.equal(view.input.value, "04/09/2026");
  blur(view.input);
  assert.equal(view.onChange.mock.callCount(), 2);
  assert.equal(
    view.onChange.mock.calls[1]?.arguments[0]?.toISOString(),
    "2026-09-04T07:00:00.000Z",
  );
  assert.equal(view.input.value, "vendredi 4 septembre 2026 à 09:00");
});

test("in English a day picked in the calendar keeps the field's time", () => {
  const view = renderPicker({ showWeekday: true });
  unmount = view.unmount;
  pickDay(3);

  const picked = view.onChange.mock.calls[0]?.arguments[0];
  assert.ok(picked && !Number.isNaN(picked.getTime()), "a valid date, not an Invalid Date");
  assert.equal(picked.toISOString(), "2026-09-03T07:00:00.000Z", "9:00 AM in Paris");
  assert.equal(view.input.value, "Thursday, September 3, 2026 at 9:00 AM");
});

test("in English a range picked in the calendar gives two valid dates", () => {
  const view = renderPicker({ showWeekday: true, range: true });
  unmount = view.unmount;
  // The start is set: the next day picked ends the range.
  pickDay(3);

  const start = view.onChange.mock.calls.at(-1)?.arguments[0];
  const end = view.onOtherChange.mock.calls.at(-1)?.arguments[0];
  // The start is rebuilt at its own time, its seconds kept as they always were.
  assert.equal(start?.toISOString(), "2026-08-27T07:00:42.000Z");
  assert.ok(end && !Number.isNaN(end.getTime()), "a valid end, not an Invalid Date");
  // An end not set yet takes the first time slot, 00:00 in Paris, with no default time given.
  assert.equal(end.toISOString(), "2026-09-02T22:00:00.000Z");
});
