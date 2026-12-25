import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { toPricingCatalogProduct } from "@louez/api/services/catalogue-line-pricing";
import type { PricingMode } from "@louez/types";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { enableMockTimers, mount, pointerClick, tick } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import ja from "@/messages/ja.json";
import nl from "@/messages/nl.json";

import { TAX_OF_TODAY } from "@louez/api/services/edit-line-pricing";

import type { CalculatedEditableItem, Product } from "../types";
import { EditReservationItemCard } from "./edit-reservation-item-card";

// A line of the reservation being edited says its period in the dashboard's
// language, as creation says it: "1 × 3 days · €50.00/day", "€/day" in the
// price field, "-20% (7+ days)" for the tier it reached. A price set by hand
// says what it locks, on the line (a tooltip) and in the price's popover.

const product: Product = {
  id: "bike",
  name: "City bike",
  price: "50.00",
  deposit: "0.00",
  images: [],
  quantity: 5,
  stockKind: "returnable",
  deliveryMode: "inherit",
  pricingKind: "duration",
  pricingMode: "day",
  basePeriodMinutes: null,
  enforceStrictTiers: false,
  pricingTiers: [{ id: "week", minDuration: 7, discountPercent: 20 }],
  seasonalPricings: [],
  catalogue: toPricingCatalogProduct(
    {
      id: "bike",
      name: "City bike",
      description: null,
      images: [],
      price: "50.00",
      deposit: "0.00",
      pricingKind: "duration",
      pricingMode: "day",
      basePeriodMinutes: null,
      enforceStrictTiers: false,
      stockKind: "returnable",
      quantity: 5,
      trackUnits: false,
      bookingAttributeAxes: null,
      taxSettings: null,
      promotion: null,
    },
    [],
    [],
  ),
};

/** Three days at 50.00 a day, the price the catalogue gives. */
const dayLine: CalculatedEditableItem = {
  id: "item-1",
  productId: product.id,
  quantity: 1,
  consumedQuantity: 0,
  unitPrice: 50,
  depositPerUnit: 0,
  isManualPrice: false,
  pricingMode: "day",
  pricingKind: "duration",
  basePeriodMinutes: null,
  enforceStrictTiers: false,
  productSnapshot: { name: product.name, description: null, images: [] },
  product,
  stored: null,
  totalPrice: 150,
  duration: 3,
  displayDuration: 3,
  effectiveUnitPrice: 50,
  displayPricingMode: "day",
  tierDiscount: null,
  discount: 0,
  originalSubtotal: 150,
  savings: 0,
  discountPercent: null,
  tax: TAX_OF_TODAY,
  promotion: null,
};

/** Eight days, the week tier reached: 20 % off. */
const tierLine: CalculatedEditableItem = {
  ...dayLine,
  duration: 8,
  displayDuration: 8,
  totalPrice: 320,
  effectiveUnitPrice: 40,
  tierDiscount: { percent: 20, threshold: { minDuration: 7, pricingMode: "day" } },
};

const manualLine: CalculatedEditableItem = { ...dayLine, isManualPrice: true, unitPrice: 45 };
const fixedManualLine: CalculatedEditableItem = {
  ...manualLine,
  pricingKind: "fixed",
  duration: 1,
  displayDuration: 1,
  totalPrice: 45,
  product: { ...product, pricingKind: "fixed" },
};

const catalogs = { en, fr, ja, nl } as const;

let unmount: (() => void) | undefined;
beforeEach(() => enableMockTimers());
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
  mock.timers.reset();
});

const render = (
  item: CalculatedEditableItem,
  locale: keyof typeof catalogs = "en",
  onToggleManualPrice: (id: string, price?: number, mode?: PricingMode) => void = () => {},
) => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale={locale} timeZone="Europe/Paris" messages={catalogs[locale]}>
        <EditReservationItemCard
          item={item}
          warning={undefined}
          originalTotal={null}
          itemsCount={2}
          currencySymbol="€"
          currency="EUR"
          onQuantityChange={() => {}}
          onPriceChange={() => {}}
          onTotalPriceChange={() => {}}
          onDepositChange={() => {}}
          onToggleManualPrice={onToggleManualPrice}
          onRemoveItem={() => {}}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

/** The muted note under the line's name: its rate, its tier, its options. */
const noteOf = (container: HTMLElement) =>
  container.querySelector(".text-muted-foreground span.min-w-0")?.textContent ?? "";

/** Opens the price's popover and gives its popup. */
const openPrice = async (container: HTMLElement, title: string) => {
  const trigger = container.querySelector<HTMLElement>(`button[aria-label^="${title}"]`);
  assert.ok(trigger, "the price opens its popover");
  pointerClick(trigger);
  await tick(50);
  const popup = document.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(popup, "the price's popover is open");
  return popup;
};

const suffixOf = (popup: HTMLElement, label: string) => {
  const input = popup.querySelector<HTMLInputElement>(`input[aria-label^="${label}"]`);
  assert.ok(input, label);
  // The suffix sits beside the field, inside its box.
  return input.closest('[data-slot="input-control"]')?.parentElement?.textContent ?? "";
};

test("in English, the line says its period in words, as creation says it", async () => {
  const container = render(dayLine);
  assert.equal(noteOf(container), "1 × 3 days · €50.00/day");

  const popup = await openPrice(
    container,
    en.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(popup.textContent?.includes("Unit price / day"));
  assert.equal(suffixOf(popup, "Unit price"), "€/day");
  // A screen reader hears the period the label shows.
  assert.ok(popup.querySelector('input[aria-label="Unit price / day, City bike"]'));
});

test("in Dutch, the line, the unit price's label and its field say days in Dutch", async () => {
  const container = render(dayLine, "nl");
  const note = noteOf(container);
  assert.match(note, /^1 × 3 dagen · €\s?50,00\/dag$/);

  const popup = await openPrice(
    container,
    nl.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(popup.textContent?.includes(`${nl.dashboard.reservations.edit.unitPrice} / dag`));
  assert.equal(suffixOf(popup, nl.dashboard.reservations.edit.unitPrice), "€/dag");
  assert.ok(
    popup.querySelector(
      `input[aria-label="${nl.dashboard.reservations.edit.unitPrice} / dag, City bike"]`,
    ),
  );
});

test("no French unit is left on a line in another language", async () => {
  for (const locale of ["en", "nl", "ja"] as const) {
    const container = render(tierLine, locale);
    const popup = await openPrice(
      container,
      catalogs[locale].dashboard.reservations.manualForm.priceOverride.dialogTitle,
    );
    const text = `${noteOf(container)} ${popup.textContent}`;
    assert.doesNotMatch(text, /\d j\b|\/j\b|\bsem\b|\d\+ j\b/, locale);
    unmount?.();
    unmount = undefined;
    document.body.innerHTML = "";
  }
});

test("the tier reached reads in the dashboard's language, on the line and in the popover", async () => {
  const container = render(tierLine);
  assert.equal(noteOf(container), "1 × 8 days · €40.00/day · -20% (7+ days)");
  const popup = await openPrice(
    container,
    en.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(popup.textContent?.includes("-20% (7+ days)"));
});

test("the tier reached in Dutch, French and Japanese", () => {
  assert.ok(noteOf(render(tierLine, "nl")).endsWith("-20% (7+ dagen)"));
  unmount?.();
  assert.ok(noteOf(render(tierLine, "fr")).endsWith("-20 % (7+ jours)"));
  unmount?.();
  assert.ok(noteOf(render(tierLine, "ja")).endsWith("-20%（7日以上）"));
});

test("a discount without a tier says its percentage alone", () => {
  const rateDiscount: CalculatedEditableItem = {
    ...dayLine,
    tierDiscount: { percent: 15, threshold: null },
  };
  assert.equal(noteOf(render(rateDiscount)), "1 × 3 days · €50.00/day · -15%");
  unmount?.();
  assert.ok(noteOf(render(rateDiscount, "fr")).endsWith("-15 %"));
});

const manualBadge = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[data-slot='tooltip-trigger']")].find(
    (element) =>
      element.textContent === en.dashboard.reservations.manualForm.priceOverride.modified,
  );

test("a price set by hand: its badge's tooltip says the unit price is locked, the total still follows quantity and duration", async () => {
  const container = render(manualLine);
  const badge = manualBadge(container);
  assert.ok(badge, "the badge opens a tooltip");
  // Reached from the keyboard too.
  assert.equal(badge.tabIndex, 0);
  act(() => badge.focus());
  await tick(200);
  assert.ok(
    document.body.textContent?.includes(en.dashboard.reservations.edit.manualPriceHint),
    "the tooltip explains the badge",
  );
});

test("a price set by hand: the popover says it at once, for a touch screen", async () => {
  const container = render(manualLine);
  const popup = await openPrice(
    container,
    en.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(popup.textContent?.includes(en.dashboard.reservations.edit.manualPriceHint));
  assert.ok(!popup.textContent?.includes(en.dashboard.reservations.edit.manualPriceHintFixed));
});

test("a flat price set by hand: the note says the total follows the quantity, not the duration", async () => {
  const container = render(fixedManualLine);
  const badge = manualBadge(container);
  assert.ok(badge);
  act(() => badge.focus());
  await tick(200);
  assert.ok(
    document.body.textContent?.includes(en.dashboard.reservations.edit.manualPriceHintFixed),
  );

  const popup = await openPrice(
    container,
    en.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(popup.textContent?.includes(en.dashboard.reservations.edit.manualPriceHintFixed));
  // A flat price has no period, on screen or for a screen reader.
  assert.ok(popup.querySelector('input[aria-label="Unit price, City bike"]'));
  assert.equal(suffixOf(popup, "Unit price"), "€");
});

test("a price from the catalogue says no manual note", async () => {
  const container = render(dayLine);
  assert.equal(manualBadge(container), undefined);
  const popup = await openPrice(
    container,
    en.dashboard.reservations.manualForm.priceOverride.dialogTitle,
  );
  assert.ok(!popup.textContent?.includes(en.dashboard.reservations.edit.manualPriceHint));
});

test("lock and back to automatic: the same toggle, with the price and period shown", async () => {
  const calls: unknown[][] = [];
  const toggle = (...args: unknown[]) => void calls.push(args);

  const auto = render(dayLine, "en", toggle);
  const lock = [...(await openPrice(auto, "Edit price")).querySelectorAll("button")].find(
    (button) => button.textContent === en.dashboard.reservations.edit.lockPrice,
  );
  assert.ok(lock);
  pointerClick(lock);
  assert.deepEqual(calls.at(-1), ["item-1", 50, "day"]);
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";

  const manual = render(manualLine, "en", toggle);
  const reset = [...(await openPrice(manual, "Edit price")).querySelectorAll("button")].find(
    (button) => button.textContent === en.dashboard.reservations.manualForm.priceOverride.resetAuto,
  );
  assert.ok(reset);
  pointerClick(reset);
  assert.deepEqual(calls.at(-1), ["item-1", 50, "day"]);
  assert.equal(calls.length, 2);
});
