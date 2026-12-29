import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { MotionGlobalConfig } from "framer-motion";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, tick } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { EmbedPeriodWidget } from "./embed-period-widget";

// The widget a store embeds on its own site checks the store's longest
// rental as the storefront does, and names it in words.

const DAY = 24 * 60;

let unmount = () => {};
beforeEach(() => {
  // A step's editor replaces the last one at once: no grid left behind mid-exit.
  MotionGlobalConfig.skipAnimations = true;
  // Monday 3 June 2030, 09:45 in Paris.
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date("2030-06-03T07:45:00.000Z") });
});
afterEach(() => {
  unmount();
  unmount = () => {};
  document.body.innerHTML = "";
  mock.timers.reset();
  MotionGlobalConfig.skipAnimations = false;
});

const render = (maxRentalMinutes: number | null) => {
  ({ unmount } = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <EmbedPeriodWidget
          rentalUrl="https://shop.louez.test/catalog"
          pricingMode="day"
          minRentalMinutes={DAY}
          maxRentalMinutes={maxRentalMinutes}
          timezone="Europe/Paris"
          reassurance={[]}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ));
};

/** A tap, then the editor's step change played out. */
const tap = async (element: HTMLElement | null | undefined) => {
  assert.ok(element);
  act(() => element.click());
  await tick(1_000);
};

/** The guided fill: the pickup's day and first time, then the return's. */
const choosePeriod = async (startDay: string, endDay: string) => {
  const day = (label: string) =>
    document.querySelector<HTMLElement>(`button[aria-label="${label}"]:not([disabled])`);
  const firstTime = () => document.querySelector<HTMLElement>('[role="radio"]');
  await tap(document.querySelector<HTMLElement>("button[aria-pressed]"));
  await tap(day(startDay));
  await tap(firstTime());
  await tap(day(endDay));
  await tap(firstTime());
};

const line = () => document.querySelector('[role="status"]')?.textContent ?? null;

/** The days the fields show: each field's day, then its time, the pickup's first. */
const shownDays = () => {
  const [pickup, , dropOff] = document.querySelectorAll("button[aria-pressed]");
  return [pickup?.textContent ?? "", dropOff?.textContent ?? ""];
};

test("a period longer than the store allows names its longest rental in words", async () => {
  render(3 * DAY);
  await choosePeriod("Monday 10 June", "Saturday 15 June");
  const [pickup, dropOff] = shownDays();
  assert.match(pickup ?? "", /^10 Jun/);
  assert.match(dropOff ?? "", /^15 Jun/);
  assert.equal(line(), "The maximum rental duration is 3 days.");

  unmount();
  render(null);
  await choosePeriod("Monday 10 June", "Saturday 15 June");
  assert.equal(line(), null, "no limit, nothing to say");
});
