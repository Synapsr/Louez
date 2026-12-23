import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { buildCombinationKey } from "@louez/utils";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { PeriodAvailability } from "../hooks/use-new-reservation-warnings";
import type { Product, ProductPricingDetails, SelectedProduct } from "../types";
import { getProductCombinationAvailabilityKey } from "../utils/variant-lines";
import { NewReservationProductCard } from "./new-reservation-product-card";

// A product of a new reservation whose + no longer adds a unit says why, in
// the card's muted ink: every unit added in the note under its name, a
// variant or the dates run out at the line's end. The count of units left
// does not say it a second time.

const words = messages.dashboard.reservations.manualForm;

const pricing: ProductPricingDetails = {
  productPricingMode: "week",
  productDuration: 1,
  basePrice: 90,
  calculatedPrice: 90,
  effectivePrice: 90,
  hasPriceOverride: false,
  hasDiscount: false,
  applicableTierDiscountPercent: null,
  hasTieredPricing: false,
  isRateBased: false,
  lineSubtotal: 90,
  lineUnitPrice: 90,
  lineOriginalSubtotal: 90,
  lineSavings: 0,
  reductionPercent: null,
  ratePlan: null,
  basePeriodMinutes: null,
};

const lens: Product = {
  id: "lens",
  name: "Canon RF 24-105mm lens",
  price: "90.00",
  deposit: null,
  quantity: 1,
  stockKind: "returnable",
  deliveryMode: "inherit",
  pricingKind: "duration",
  pricingMode: "week",
  images: null,
  trackUnits: false,
  bookingAttributeAxes: null,
  units: [],
  pricingTiers: [],
};

const sizeAxis = { key: "size", label: "Size", position: 0 };
const boots: Product = {
  ...lens,
  id: "boots",
  name: "Ski boots",
  quantity: 3,
  trackUnits: true,
  bookingAttributeAxes: [sizeAxis],
  units: [
    { lifecycleStatus: "active", attributes: { size: "38" } },
    { lifecycleStatus: "active", attributes: { size: "38" } },
    { lifecycleStatus: "active", attributes: { size: "40" } },
  ],
};

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

const render = (
  product: Product,
  lines: SelectedProduct[],
  reservedByProductCombination = new Map<string, number>(),
) => {
  const periodAvailability: PeriodAvailability = {
    reservedByProduct: new Map(),
    reservedByProductCombination,
    productsById: new Map(),
  };
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.example.com",
        NEXT_PUBLIC_APP_DOMAIN: "example.com",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <NewReservationProductCard
          product={product}
          productLines={lines}
          periodAvailability={periodAvailability}
          hasSelectedPeriod={false}
          startDate={undefined}
          endDate={undefined}
          durationLabel=""
          addProduct={() => {}}
          updateQuantity={() => {}}
          updateSelectedAttributes={() => {}}
          removeSelectedProductLine={() => {}}
          openPriceOverrideDialog={() => {}}
          getProductPricingDetails={() => pricing}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

const hints = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('[role="status"]'),
];

test("a product without variants, its one unit added: the note under its name says so, and the count goes", () => {
  const container = render(lens, [{ lineId: "l1", productId: lens.id, quantity: 1 }]);

  const [hint] = hints(container);
  assert.equal(hint?.textContent, "Only unit, already added");
  // In the note under the name, not in a line row.
  assert.ok(!hint.closest("ul"));
  assert.ok(Boolean(hint.closest(".text-muted-foreground")));
  assert.equal(container.querySelector(".text-warning-ink"), null);
  assert.ok(!container.textContent?.includes(`0 ${words.available}`));
});

test("a size used up while another is free: the line names the size, the count stays", () => {
  const container = render(boots, [
    { lineId: "l1", productId: boots.id, quantity: 2, selectedAttributes: { size: "38" } },
  ]);

  assert.deepEqual(
    hints(container).map((hint) => hint.textContent),
    ["Size 38: no unit left on these dates"],
  );
  assert.ok(container.textContent?.includes(`1 ${words.available}`));
  assert.equal(container.querySelector(".text-warning-ink"), null);
});

test("a size used up and nothing else free on the dates: the line says the dates ran out", () => {
  const reserved = new Map([
    [
      getProductCombinationAvailabilityKey(
        boots.id,
        buildCombinationKey([sizeAxis], { size: "40" }),
      ),
      1,
    ],
  ]);
  const container = render(
    boots,
    [{ lineId: "l1", productId: boots.id, quantity: 2, selectedAttributes: { size: "38" } }],
    reserved,
  );

  assert.deepEqual(
    hints(container).map((hint) => hint.textContent),
    ["No unit left on these dates"],
  );
  assert.ok(!container.textContent?.includes(`0 ${words.available}`));
});

test("every unit of a product with variants in the reservation: said once, in the note", () => {
  const container = render(boots, [
    { lineId: "l1", productId: boots.id, quantity: 2, selectedAttributes: { size: "38" } },
    { lineId: "l2", productId: boots.id, quantity: 1, selectedAttributes: { size: "40" } },
  ]);

  assert.deepEqual(
    hints(container).map((hint) => hint.textContent),
    ["All 3 units added"],
  );
  assert.ok(!hints(container)[0]?.closest("ul"));
});
