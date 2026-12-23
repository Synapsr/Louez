import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { mount } from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import enMessages from "@/messages/en.json";
import jaMessages from "@/messages/ja.json";
import nlMessages from "@/messages/nl.json";

import { EditReservationSummarySection } from "./edit-reservation-summary-section";

// The edit's recap names the period's ends with their day of the week, in the
// store's zone and the member's regional format: in full where the row has
// room, abbreviated where not, the full reading on hover either way.

// A canvas that measures a Latin character 7px wide and a CJK one 14px, as a
// 14px font roughly does, and rows whose width the test sets.
const textWidth = (text: string) =>
  Array.from(text).reduce(
    (width, char) => width + (/[\u3000-\u9fff\uac00-\ud7af]/.test(char) ? 14 : 7),
    0,
  );
let rowWidth = 400;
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
  get: () => rowWidth,
});
Object.defineProperty(window.HTMLCanvasElement.prototype, "getContext", {
  configurable: true,
  value: () => ({ font: "", measureText: (text: string) => ({ width: textWidth(text) }) }),
});

const resize = (width: number) => {
  rowWidth = width;
  act(() => {
    for (const observer of observers) observer.callback([], {} as ResizeObserver);
  });
};

// Friday 4 to Sunday 6 September 2026 in Paris.
const START = new Date("2026-09-04T07:00:00.000Z");
const END = new Date("2026-09-06T16:00:00.000Z");

const messagesByLocale = { en: enMessages, nl: nlMessages, ja: jaMessages };

const renderSummary = (locale: keyof typeof messagesByLocale) =>
  mount(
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
        <EditReservationSummarySection
          startDate={START}
          endDate={END}
          timezone="Europe/Paris"
          itemCount={2}
          lineSavings={0}
          insuranceDisplay={{ state: "none" }}
          availabilityWarnings={[]}
          figures={{
            before: 120,
            after: 120,
            difference: 0,
            discount: 0,
            taxLines: null,
            subtotalExclTax: false,
            balance: null,
          }}
          originalDeposit={0}
          originalDeliveryFee={0}
          calculations={{
            items: [],
            subtotal: 120,
            linesSubtotal: 120,
            deposit: 0,
            totalSavings: 0,
          }}
          pickupDayUnbilled={null}
          deliveryFee={0}
          currency="EUR"
          isLoading={false}
          isDeliveryCalculating={false}
          hasChanges={false}
          notifyCustomerByEmail={false}
          onNotifyCustomerByEmailChange={() => {}}
          hasScheduleChanges={false}
          onSave={() => {}}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );

const periodEnds = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("time")).map((time) => ({
    dateTime: time.getAttribute("dateTime"),
    title: time.getAttribute("title"),
    text: time.textContent,
  }));

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  rowWidth = 400;
});

test("English reads the ends month first on a 12-hour clock, the day in full or short", () => {
  const view = renderSummary("en");
  unmount = view.unmount;
  const full = ["Friday, September 4, 2026 at 9:00 AM", "Sunday, September 6, 2026 at 6:00 PM"];
  assert.deepEqual(periodEnds(view.container), [
    { dateTime: START.toISOString(), title: full[0], text: full[0] },
    { dateTime: END.toISOString(), title: full[1], text: full[1] },
  ]);

  // A narrow column: the day abbreviated, the full reading still on hover.
  resize(220);
  assert.deepEqual(periodEnds(view.container), [
    { dateTime: START.toISOString(), title: full[0], text: "Fri, Sep 4, 2026 at 9:00 AM" },
    { dateTime: END.toISOString(), title: full[1], text: "Sun, Sep 6, 2026 at 6:00 PM" },
  ]);

  resize(400);
  assert.equal(periodEnds(view.container)[0]?.text, full[0]);
  assert.ok(!view.container.textContent?.includes("4 Sep 2026 09:00"), "no raw pattern left");
});

test("Dutch and Japanese read the day in their own order", () => {
  const dutch = renderSummary("nl");
  assert.deepEqual(
    periodEnds(dutch.container).map(({ title, text }) => [title, text]),
    [
      ["vrijdag 4 september 2026 om 09:00", "vrijdag 4 september 2026 om 09:00"],
      ["zondag 6 september 2026 om 18:00", "zondag 6 september 2026 om 18:00"],
    ],
  );
  resize(200);
  assert.deepEqual(
    periodEnds(dutch.container).map(({ text }) => text),
    ["vri 4 sep. 2026 om 09:00", "zon 6 sep. 2026 om 18:00"],
  );
  dutch.unmount();

  rowWidth = 400;
  const japanese = renderSummary("ja");
  unmount = japanese.unmount;
  assert.deepEqual(
    periodEnds(japanese.container).map(({ text }) => text),
    ["2026年9月4日金曜日 09:00", "2026年9月6日日曜日 18:00"],
  );
  // The full reading takes 6 × 14 + 12 × 7 = 168px, the short one 1 × 14 + 19 × 7 = 147px.
  resize(160);
  assert.deepEqual(
    periodEnds(japanese.container).map(({ title, text }) => [title, text]),
    [
      ["2026年9月4日金曜日 09:00", "2026/09/04 (金) 09:00"],
      ["2026年9月6日日曜日 18:00", "2026/09/06 (日) 18:00"],
    ],
  );
});
