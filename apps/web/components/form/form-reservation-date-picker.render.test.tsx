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
}: {
  showWeekday?: boolean;
  locale?: "en" | "fr";
  showTime?: boolean;
}) => {
  const onChange = mock.fn<(date: Date | undefined) => void>();
  const Picker = () => {
    const [value, setValue] = useState<Date | undefined>(PICKUP);
    return (
      <ReservationDatePickerControl
        id="start"
        label="Start"
        value={value}
        onChange={(date) => {
          onChange(date);
          setValue(date);
        }}
        timezone="Europe/Paris"
        showWeekday={showWeekday}
        showTime={showTime}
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
        timeZone="Europe/Paris"
        messages={messagesByLocale[locale]}
      >
        <Picker />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  const input = view.container.querySelector<HTMLInputElement>("input#start");
  assert.ok(input, "the date field");
  return { ...view, input, onChange };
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
