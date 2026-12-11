import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import type { ProductDeliveryMode } from "@louez/types";
import { getDeliveryAvailability, type DeliveryAvailability } from "@louez/utils";

import { useAppForm } from "@/hooks/form/form";
import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { ProductFormSectionDelivery } from "./product-form-section-delivery";

// The product form's delivery mode, shown while the store delivers and lets
// its products set their own: the four modes, what each one needs from the
// store, and a product that must be delivered by a store whose address is not
// on the map, which the form names without changing it.

// The address link is a `next/link`, which schedules its prefetch on `self`.
Object.assign(globalThis, { self: window });

const copy = messages.dashboard.products.form.deliveryMode;
const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const DELIVERY = {
  enabled: true,
  perProductDeliveryModeEnabled: true,
  mode: "optional" as const,
  pricePerKm: 1,
  minimumFee: 5,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};
const DELIVERS = getDeliveryAvailability(DELIVERY, BREST);
const UNDELIVERABLE = getDeliveryAvailability(DELIVERY, { latitude: null, longitude: null });

let unmount = () => {};
afterEach(() => unmount());

const renderSection = (initial: ProductDeliveryMode, storeDelivery: DeliveryAvailability) => {
  const value = { current: initial };
  const Harness = () => {
    const form = useAppForm({ defaultValues: { deliveryMode: initial } });
    return (
      <form.Subscribe selector={(state) => state.values.deliveryMode}>
        {(mode) => {
          value.current = mode;
          return <ProductFormSectionDelivery form={form} storeDelivery={storeDelivery} />;
        }}
      </form.Subscribe>
    );
  };
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <Harness />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return { ...view, value };
};

test("the four modes, the store's setting first, and a choice the form keeps", async () => {
  const section = renderSection("inherit", DELIVERS);
  const text = section.container.textContent ?? "";
  for (const option of Object.values(copy.options)) {
    assert.ok(text.includes(option.label), option.label);
  }
  assert.ok(text.indexOf(copy.options.inherit.label) < text.indexOf(copy.options.pickupOnly.label));
  assert.ok(!text.includes(copy.needsAddress), "a store that delivers needs nothing more");
  assert.ok(!text.includes(copy.addressLink));
  assert.equal(section.container.querySelector("a"), null);

  const radios = [...section.container.querySelectorAll('[role="radio"]')];
  assert.equal(radios.length, 4);
  act(() => (radios[1] as HTMLElement).click());
  await settle();
  assert.equal(section.value.current, "pickup_only");
});

test("a store without its address on the map: what delivery needs, and a warning that changes nothing", async () => {
  const kept = renderSection("delivery_only", UNDELIVERABLE);
  await settle();
  const text = kept.container.textContent ?? "";
  assert.equal(text.split(copy.needsAddress).length - 1, 2, "on delivery only and the choice");
  assert.ok(text.includes(copy.unavailableWarning));
  assert.equal(
    kept.container.querySelector('a[href="/online-store/contact"]')?.textContent,
    copy.addressLink,
  );
  assert.equal(kept.value.current, "delivery_only", "the mode is kept as saved");
  kept.unmount();

  const pickup = renderSection("pickup_only", UNDELIVERABLE);
  assert.ok(!(pickup.container.textContent ?? "").includes(copy.unavailableWarning));
});
