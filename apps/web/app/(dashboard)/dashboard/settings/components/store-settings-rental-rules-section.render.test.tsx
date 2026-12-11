import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { act } from "react";
import { useStore } from "@tanstack/react-form";
import { NextIntlClientProvider } from "next-intl";

import { useAppForm } from "@/hooks/form/form";
import { locales } from "@/i18n/config";
import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { useStoreSettingsUnits } from "../hooks/use-store-settings-units";
import { StoreSettingsRentalRulesSection } from "./store-settings-rental-rules-section";

// The reservation rules card says when stock is taken: a quote never holds
// it, a pending request holds it as the switch says, a confirmed reservation
// holds it. The pending line follows the switch before anything is saved.

const copy = messages.dashboard.settings.reservationSettings.stockRules;

let unmount = () => {};
afterEach(() => unmount());

const renderRules = (initial: {
  reservationMode: "payment" | "request";
  pendingBlocksAvailability: boolean;
}) => {
  const Harness = () => {
    const form = useAppForm({
      defaultValues: {
        ...initial,
        onlinePaymentDepositPercentage: 100,
        minRentalMinutes: 0,
        advanceNoticeMinutes: 0,
        turnoverBufferMinutes: 0,
        durationRounding: "exact",
        requireCustomerAddress: false,
      },
    });
    const reservationMode = useStore(form.store, (state) => state.values.reservationMode);
    const pendingBlocksAvailability = useStore(
      form.store,
      (state) => state.values.pendingBlocksAvailability,
    );
    const units = useStoreSettingsUnits({ minRentalMinutes: 0, advanceNoticeMinutes: 0 });
    return (
      <StoreSettingsRentalRulesSection
        form={form}
        stripeChargesEnabled
        reservationMode={reservationMode}
        pendingBlocksAvailability={pendingBlocksAvailability}
        onStripeRequired={() => {}}
        units={units}
      />
    );
  };
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <Harness />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view;
};

const PENDING_SWITCH = '[role="switch"][aria-labelledby="pendingBlocksAvailability-label"]';

const rule = (container: HTMLElement, id: string) => {
  const row = container.querySelector(`[data-stock-rule="${id}"]`);
  assert.ok(row, `the ${id} rule`);
  return row.textContent ?? "";
};

test("the three rules, and the pending one following the switch before saving", async () => {
  const { container } = renderRules({
    reservationMode: "request",
    pendingBlocksAvailability: true,
  });
  assert.ok((container.textContent ?? "").includes(copy.title));
  assert.equal(container.querySelectorAll("[data-stock-rule]").length, 3);
  assert.equal(rule(container, "quote"), copy.quote + copy.quoteDescription);
  assert.equal(rule(container, "pending"), copy.pending + copy.pendingBlocks);
  assert.equal(rule(container, "confirmed"), copy.confirmed + copy.confirmedDescription);

  const toggle = container.querySelector<HTMLElement>(PENDING_SWITCH);
  assert.ok(toggle, "the pending request switch");
  act(() => toggle.click());
  await settle();
  assert.equal(rule(container, "pending"), copy.pending + copy.pendingAvailable);

  act(() => toggle.click());
  await settle();
  assert.equal(rule(container, "pending"), copy.pending + copy.pendingBlocks);
});

test("in payment mode the switch is hidden, and the rules still say what is saved", async () => {
  const { container } = renderRules({
    reservationMode: "payment",
    pendingBlocksAvailability: false,
  });
  await settle();
  assert.equal(container.querySelector(PENDING_SWITCH), null);
  assert.equal(container.querySelectorAll("[data-stock-rule]").length, 3);
  assert.equal(rule(container, "pending"), copy.pending + copy.pendingAvailable);
});

test("every language names the three rules", () => {
  assert.equal(locales.length, 13);
  for (const locale of locales) {
    const catalog: typeof messages = JSON.parse(
      readFileSync(new URL(`../../../../../messages/${locale}.json`, import.meta.url), "utf8"),
    );
    const translated = catalog.dashboard.settings.reservationSettings.stockRules;
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(copy).sort(), locale);
    for (const [key, value] of Object.entries(translated)) {
      assert.ok(value?.trim(), `${locale}: stockRules.${key}`);
    }
  }
});
