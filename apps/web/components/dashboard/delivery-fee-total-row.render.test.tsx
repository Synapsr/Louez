import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import {
  blur,
  enableMockTimers,
  mount,
  pointerClick,
  pressKey,
  tick,
  typeInto,
} from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { DeliveryFeeTotalRow } from "./delivery-fee-total-row";

// The total delivery fee of the creation and the edit: its pencil opens a
// popover to set it by hand, offer it, or go back to the store's rates.

const copy = messages.dashboard.reservations.manualForm;

let unmount: (() => void) | null = null;
beforeEach(enableMockTimers);
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.timers.reset();
});

const render = ({
  automaticFee = 15,
  manualFee: initial = null,
  isIncluded = false,
  isLocked = false,
  currency = "EUR",
}: {
  automaticFee?: number;
  manualFee?: number | null;
  isIncluded?: boolean;
  isLocked?: boolean;
  currency?: string;
} = {}) => {
  const set: Array<number | null> = [];
  const Row = () => {
    const [manualFee, setManualFee] = useState(initial);
    return (
      <DeliveryFeeTotalRow
        fee={manualFee ?? automaticFee}
        isManual={manualFee !== null}
        automaticFee={automaticFee}
        isIncluded={isIncluded}
        currency={currency}
        onManualFeeChange={
          isLocked
            ? undefined
            : (fee) => {
                set.push(fee);
                setManualFee(fee);
              }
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
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <Row />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  const popup = () => document.querySelector<HTMLElement>('[role="dialog"]');
  const buttonIn = (name: string) =>
    [...(popup()?.querySelectorAll<HTMLElement>("button") ?? [])].find(
      (button) => button.textContent?.trim() === name,
    );
  const pencil = () =>
    view.container.querySelector<HTMLElement>(
      `button[aria-label="${copy.deliveryFeeOverride.title}"]`,
    );
  return {
    set,
    text: () => view.container.textContent ?? "",
    badge: () =>
      [...view.container.querySelectorAll<HTMLElement>("[data-slot='tooltip-trigger']")].find(
        (element) => element.textContent === copy.deliveryFeeOverride.edited,
      ),
    pencil,
    popup,
    buttonIn,
    open: async () => {
      const trigger = pencil();
      assert.ok(trigger, "the pencil is shown");
      pointerClick(trigger);
      await tick(50);
      const input = popup()?.querySelector<HTMLInputElement>("input");
      assert.ok(input, "the popover is open");
      return input;
    },
    press: async (name: string) => {
      const button = buttonIn(name);
      assert.ok(button, name);
      pointerClick(button);
      await tick(50);
    },
  };
};

test("the rates' amount, with no badge and nothing to give back", async () => {
  const row = render();
  assert.equal(row.text(), `${copy.totalDeliveryFee}€15.00`);
  assert.equal(row.badge(), undefined);

  const input = await row.open();
  assert.equal(input.value, "15.00");
  assert.equal(input.getAttribute("aria-label"), copy.deliveryFeeOverride.newAmount);
  assert.equal(row.buttonIn(copy.priceOverride.resetAuto), undefined);
  // The popover explains nothing: its title, the field and its actions.
  assert.equal(
    row.popup()?.textContent,
    [
      copy.deliveryFeeOverride.title,
      copy.deliveryFeeOverride.newAmount,
      "€",
      copy.deliveryFeeOverride.offer,
      copy.priceOverride.apply,
    ].join(""),
  );
});

test("another amount is set on Apply, with a comma as with a point", async () => {
  const row = render();
  const input = await row.open();
  typeInto(input, "12,5");
  assert.deepEqual(row.set, [], "nothing before it is applied");
  blur(input);
  await row.press(copy.priceOverride.apply);
  assert.deepEqual(row.set, [12.5]);
  assert.ok(row.text().includes("€12.50"), row.text());
  assert.ok(row.badge());
});

test("Enter sets it too", async () => {
  const row = render();
  const input = await row.open();
  typeInto(input, "40");
  pressKey(input, "Enter");
  await tick(50);
  assert.deepEqual(row.set, [40]);
});

test("applied as it was, nothing is set by hand", async () => {
  const row = render();
  await row.open();
  await row.press(copy.priceOverride.apply);
  assert.deepEqual(row.set, []);
  assert.equal(row.badge(), undefined);
});

test("offered in one click: free, with what the rates would ask on its badge", async () => {
  const row = render();
  await row.open();
  await row.press(copy.deliveryFeeOverride.offer);
  assert.deepEqual(row.set, [0]);
  assert.ok(row.text().includes(copy.free), row.text());

  const badge = row.badge();
  assert.ok(badge);
  assert.equal(badge.tabIndex, 0, "reached from the keyboard");
  act(() => badge.focus());
  await tick(200);
  assert.ok(document.body.textContent?.includes("Automatic: €15.00"));
});

test("back to the automatic calculation, from an amount set before", async () => {
  const row = render({ manualFee: 0, automaticFee: 22.5 });
  await row.open();
  assert.ok(row.popup()?.textContent?.includes("Automatic: €22.50"), "what it goes back to");
  await row.press(copy.priceOverride.resetAuto);
  assert.deepEqual(row.set, [null]);
  assert.ok(row.text().includes("€22.50"), row.text());
  assert.equal(row.badge(), undefined);
});

test("a delivery the store includes says so, until an amount is set for it", async () => {
  const row = render({ isIncluded: true, automaticFee: 0 });
  assert.ok(row.text().includes(copy.included));
  const input = await row.open();
  typeInto(input, "20");
  blur(input);
  await row.press(copy.priceOverride.apply);
  assert.ok(row.text().includes("€20.00"), row.text());
  assert.ok(!row.text().includes(copy.included));
});

test("where the fee cannot be set, there is no pencil", () => {
  const row = render({ isLocked: true });
  assert.equal(row.pencil(), null);
  assert.ok(row.text().includes("€15.00"));
});
