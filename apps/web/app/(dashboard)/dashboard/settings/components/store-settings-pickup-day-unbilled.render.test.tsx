import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { useAppForm } from "@/hooks/form/form";
import { locales } from "@/i18n/config";
import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { StoreSettingsPickupDayUnbilled } from "./store-settings-pickup-day-unbilled";

// The unbilled evening pickup: off by default, its time and a worked example
// shown once it is on.

const copy = messages.dashboard.settings.reservationSettings;

let unmount = () => {};
afterEach(() => unmount());

const renderRule = (pickupDayUnbilled: { enabled: boolean; cutoffTime: string }) => {
  const Harness = () => {
    const form = useAppForm({ defaultValues: { pickupDayUnbilled } });
    return <StoreSettingsPickupDayUnbilled form={form} />;
  };
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <Harness />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view;
};

test("off, it shows the switch alone; on, the time and an example an hour after it", async () => {
  const { container } = renderRule({ enabled: false, cutoffTime: "16:00" });
  await settle();
  const text = () => container.textContent ?? "";
  assert.ok(text().includes(copy.pickupDayUnbilled));
  assert.ok(text().includes(copy.pickupDayUnbilledDescription));
  assert.equal(container.querySelector(`[aria-label="${copy.pickupDayUnbilledCutoff}"]`), null);

  const toggle = container.querySelector<HTMLElement>('[role="switch"]');
  assert.ok(toggle, "the rule's switch");
  assert.equal(toggle.getAttribute("aria-checked"), "false");
  act(() => toggle.click());
  await settle();

  assert.ok(container.querySelector(`[aria-label="${copy.pickupDayUnbilledCutoff}"]`));
  assert.ok(
    text().includes(copy.pickupDayUnbilledExample.replace("{time}", "17:00")),
    "Friday at 17:00, Saturday and Sunday billed",
  );
});

test("a cutoff from 23:00 keeps the example's pickup on Friday evening", async () => {
  const { container } = renderRule({ enabled: true, cutoffTime: "23:00" });
  await settle();
  assert.ok(
    (container.textContent ?? "").includes(
      copy.pickupDayUnbilledExample.replace("{time}", "23:30"),
    ),
  );
});

/** Every text of the rule, where it shows: settings, storefront, dashboard, contract. */
const TEXTS = [
  "dashboard.settings.reservationSettings.pickupDayUnbilled",
  "dashboard.settings.reservationSettings.pickupDayUnbilledCutoff",
  "dashboard.settings.reservationSettings.pickupDayUnbilledDescription",
  "dashboard.settings.reservationSettings.pickupDayUnbilledExample",
  "storefront.product.booking.pickupDayUnbilled",
  "storefront.dateSelection.billedDaysPickupDayUnbilled",
  "dashboard.reservations.manualForm.pickupDayUnbilled",
  "dashboard.reservations.manualForm.pickupDayUnbilledBilled",
  "dashboard.reservations.manualForm.pickupDayUnbilledRuleWouldNotBill",
  "dashboard.reservations.manualForm.pickupDayUnbilledRuleWouldBill",
  "dashboard.reservations.pickupDayUnbilledBilled",
  "contract.period.pickupDayUnbilled",
];

const textAt = (catalog: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], catalog);

/** The ICU arguments a text takes: `{time}`, `{days, plural, …}`. */
const argumentsOf = (text: string) =>
  [...text.matchAll(/\{(\w+)[,}]/g)].map((match) => match[1]).sort();

test("every language says it, with the arguments English gives", () => {
  assert.equal(locales.length, 13);
  for (const locale of locales) {
    const catalog: unknown = JSON.parse(
      readFileSync(new URL(`../../../../../messages/${locale}.json`, import.meta.url), "utf8"),
    );
    for (const path of TEXTS) {
      const text = textAt(catalog, path);
      assert.ok(typeof text === "string" && text.trim(), `${locale}: ${path}`);
      assert.deepEqual(
        [...new Set(argumentsOf(text))],
        [...new Set(argumentsOf(textAt(messages, path) as string))],
        `${locale}: ${path}`,
      );
    }
  }
});
