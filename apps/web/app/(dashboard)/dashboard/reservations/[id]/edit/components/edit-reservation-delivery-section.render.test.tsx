import "@/lib/testing/install-dom";
// Before the field, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import type { AddressDetails, AddressSuggestion, DeliverySettings } from "@louez/types";

import {
  blur,
  enableMockTimers,
  mount,
  pointerClick,
  settle,
  tick,
  typeInto,
} from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { useEditReservationDelivery } from "../hooks/use-edit-reservation-delivery";
import type { ReservationDelivery, StoreDeliveryInfo } from "../types";
import { EditReservationDeliverySection } from "./edit-reservation-delivery-section";

// The delivery of a reservation the store edits: every address leg without
// its place is an error of the form, which refuses to save
// (`delivery.hasErrors`), whether the edit changed it or not. Picking a
// suggestion, or sending the leg back to the store, clears it. A located leg
// stored without its country, city or postal code is no error.

const SEARCH_DELAY = 300;
const BLUR_DELAY = 120;
const LEG_ERROR = messages.dashboard.reservations.edit.delivery.outboundAddressNotChosen;

const DELIVERY: DeliverySettings = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 0,
  maximumDistance: 100,
  freeDeliveryThreshold: null,
};
const STORE_DELIVERY: StoreDeliveryInfo = {
  settings: DELIVERY,
  latitude: 47.2125,
  longitude: -1.5592,
  address: "12 rue des Cyclistes, 44000 Nantes",
  locations: [],
};

const carquefou: AddressDetails = {
  placeId: "carquefou",
  formattedAddress: "24 Rue du Moulin, 44470 Carquefou",
  latitude: 47.2969,
  longitude: -1.4901,
};
const carquefouSuggestion: AddressSuggestion = {
  placeId: "carquefou",
  description: "24 Rue du Moulin, Carquefou",
  mainText: "24 Rue du Moulin",
  secondaryText: "Carquefou",
};

/** A reservation delivered for 18.00 to this address, brought back to the store. */
const deliveredTo = (outbound: {
  address: string;
  latitude: string | null;
  longitude: string | null;
}): ReservationDelivery => ({
  outboundMethod: "address",
  returnMethod: "store",
  pickupLocationId: null,
  returnLocationId: null,
  pickupLocationSnapshot: null,
  returnLocationSnapshot: null,
  deliveryAddress: outbound.address,
  deliveryCity: null,
  deliveryPostalCode: null,
  deliveryCountry: null,
  deliveryLatitude: outbound.latitude,
  deliveryLongitude: outbound.longitude,
  deliveryDistanceKm: outbound.latitude ? "12.00" : null,
  deliveryFee: "18.00",
  deliveryFeeManual: false,
  returnAddress: null,
  returnCity: null,
  returnPostalCode: null,
  returnCountry: null,
  returnLatitude: null,
  returnLongitude: null,
  returnDistanceKm: null,
});

/** The address and distance calls, at the network, answered by the test; a distance answers 12 km at once. */
const controlledNetwork = (answers: Record<string, unknown> = { distance: { distanceKm: 12 } }) => ({
  queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  requests: controlledRpc(answers),
});

const renderSection = (
  initialDelivery: ReservationDelivery,
  storeDelivery: StoreDeliveryInfo | null = STORE_DELIVERY,
  deliveryPolicyError: string | null = null,
  answers?: Record<string, unknown>,
  isRentalChanged = false,
) => {
  const { queryClient, requests } = controlledNetwork(answers);
  const delivery = { current: null as ReturnType<typeof useEditReservationDelivery> | null };

  const Section = () => {
    const state = useEditReservationDelivery({
      storeDelivery,
      initialDelivery,
      subtotal: 100,
      isRentalChanged,
    });
    delivery.current = state;
    // The form shows the section only for a store with delivery or several locations.
    if (!storeDelivery) return null;
    return (
      <EditReservationDeliverySection
        outbound={state.outbound}
        inbound={state.inbound}
        totalFee={state.totalFee}
        isFeeManual={state.isFeeManual}
        automaticFee={state.automaticFee}
        onManualFeeChange={state.setManualFee}
        isDeliveryIncluded={state.isDeliveryIncluded}
        deliveryMinimumWarning={null}
        deliveryPolicyError={deliveryPolicyError}
        storeAddress={STORE_DELIVERY.address}
        deliverySettings={storeDelivery.settings}
        locations={[]}
        currency="EUR"
        onOutboundMethodChange={state.setOutboundMethod}
        onInboundMethodChange={state.setInboundMethod}
        onOutboundLocationChange={state.setOutboundLocationId}
        onInboundLocationChange={state.setInboundLocationId}
        onOutboundAddressChange={state.setOutboundAddress}
        onInboundAddressChange={state.setInboundAddress}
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
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <Section />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  return {
    ...view,
    requests,
    delivery,
    get input() {
      // The leg cards' radios carry hidden inputs of their own.
      return view.container.querySelector("input:not([type=radio])") as unknown as HTMLInputElement;
    },
    legError: () => view.container.querySelector('[role="alert"]')?.textContent ?? null,
    fieldHint: () => view.container.querySelector("[data-address-choice-hint]"),
  };
};

let unmount: (() => void) | null = null;
beforeEach(() => enableMockTimers());
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  mock.timers.reset();
});

test("a delivery address typed over a priced one is an error until a suggestion is picked", async () => {
  const section = renderSection(
    deliveredTo({ address: "8 Quai de la Douane, Nantes", latitude: "47.21", longitude: "-1.55" }),
  );
  unmount = section.unmount;
  assert.equal(section.delivery.current?.hasErrors, false);

  typeInto(section.input, "24 rue du moulin");
  blur(section.input);
  await tick(BLUR_DELAY);

  assert.equal(section.legError(), LEG_ERROR);
  assert.equal(section.delivery.current?.hasErrors, true, "the save is refused");
  assert.equal(section.fieldHint(), null, "the form says it once, as its error");

  typeInto(section.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  section.requests
    .findLast((request) => request.endpoint === "autocomplete")
    ?.answer.resolve({
      suggestions: [carquefouSuggestion],
    });
  await settle();
  pointerClick(
    document.querySelector('[data-address-suggestion="carquefou"]') as unknown as HTMLElement,
  );
  // The pick is sent through the client once its steps have run.
  await settle();
  section.requests
    .findLast((request) => request.endpoint === "details")
    ?.answer.resolve({
      details: carquefou,
    });
  await settle();
  await tick(BLUR_DELAY);

  assert.equal(section.legError(), null);
  assert.equal(section.delivery.current?.hasErrors, false);
  assert.equal(section.delivery.current?.outbound.address.latitude, carquefou.latitude);
});

test("a delivery address stored without its place is an error until the leg goes back to the store", async () => {
  const section = renderSection(
    deliveredTo({ address: "Le Moulin, route de Nantes", latitude: null, longitude: null }),
  );
  unmount = section.unmount;
  await settle();

  assert.equal(section.legError(), LEG_ERROR);
  assert.equal(section.delivery.current?.hasErrors, true, "the save is refused");

  const storePickup = [...section.container.querySelectorAll('[data-slot="radio-card"]')]
    .find((card) =>
      card.textContent?.includes(messages.dashboard.reservations.edit.delivery.storePickup),
    )
    ?.querySelector('[data-slot="radio"]') as unknown as HTMLButtonElement;
  act(() => storePickup.click());
  await settle();

  assert.equal(section.legError(), null);
  assert.equal(section.delivery.current?.hasErrors, false);
});

test("without a delivery section, a stored address without its place blocks no save", async () => {
  // A store with neither delivery nor several locations: the form shows no
  // delivery section and sends none, so there is nothing to choose and nothing to refuse.
  const section = renderSection(
    deliveredTo({ address: "Le Moulin, route de Nantes", latitude: null, longitude: null }),
    null,
  );
  unmount = section.unmount;
  await settle();

  assert.equal(section.delivery.current?.hasErrors, false);
  assert.equal(section.delivery.current?.outbound.error, null);
  assert.equal(section.legError(), null);
});

test("a located delivery address stored without its country, city or postal code is no error", async () => {
  const section = renderSection(
    deliveredTo({ address: "24 Rue du Moulin", latitude: "47.2969000", longitude: "-1.4901000" }),
  );
  unmount = section.unmount;
  await settle();

  assert.equal(section.legError(), null);
  assert.equal(section.delivery.current?.hasErrors, false);
});

test("a leg the products refuse is said, even on legs folded at the store", async () => {
  const refusal = "Pickup only: Cargo bike. Choose a location for the pickup and the return.";
  const section = renderSection(
    { ...deliveredTo({ address: "", latitude: null, longitude: null }), outboundMethod: "store" },
    STORE_DELIVERY,
    refusal,
  );
  unmount = section.unmount;
  await settle();

  assert.equal(section.container.querySelector('[role="alert"]')?.textContent, refusal);
});

const AT_STORE: ReservationDelivery = {
  ...deliveredTo({ address: "", latitude: null, longitude: null }),
  outboundMethod: "store",
};
const placeAt = (latitude: number, longitude: number) => ({
  address: "Chosen on the map",
  city: "",
  postalCode: "",
  country: "FR",
  latitude,
  longitude,
});

test("an address or a store on a coordinate of 0 is measured, on either leg", async () => {
  for (const [store, place] of [
    [STORE_DELIVERY, placeAt(47.2, 0)],
    [STORE_DELIVERY, placeAt(0, -1.5)],
    [{ ...STORE_DELIVERY, longitude: 0 }, placeAt(47.2, 0.1)],
    [{ ...STORE_DELIVERY, latitude: 0 }, placeAt(0.1, -1.5)],
  ] as const) {
    const section = renderSection(AT_STORE, store);
    unmount = section.unmount;
    act(() => {
      section.delivery.current?.setOutboundAddress(place);
      section.delivery.current?.setInboundAddress(place);
    });
    await settle();
    assert.equal(section.delivery.current?.outbound.distance, 12);
    assert.equal(section.delivery.current?.inbound.distance, 12);
    section.unmount();
    unmount = null;
  }
});

test("when no route answers, the leg is measured to the metre, as the server measures it", async () => {
  const section = renderSection(AT_STORE, STORE_DELIVERY, null, {});
  unmount = section.unmount;
  act(() =>
    section.delivery.current?.setOutboundAddress(placeAt(carquefou.latitude, carquefou.longitude)),
  );
  await settle();
  section.requests
    .findLast((request) => request.endpoint === "distance")
    ?.answer.reject(new TypeError("offline"));
  await settle();
  const distance = section.delivery.current?.outbound.distance;
  assert.ok(distance);
  assert.equal(distance, Number(distance.toFixed(3)));
});

test("a store in miles reads the leg and its maximum in miles", async () => {
  const { pricePerKm: _, ...terms } = DELIVERY;
  const inMiles = (maximumDistance: number): StoreDeliveryInfo => ({
    ...STORE_DELIVERY,
    settings: { ...terms, distanceUnit: "mi", pricePerMile: 2, maximumDistance },
  });
  const located = deliveredTo({
    address: "24 Rue du Moulin",
    latitude: "47.2969000",
    longitude: "-1.4901000",
  });

  // 12 km.
  const reached = renderSection(located, inMiles(10));
  await settle();
  assert.ok(reached.container.textContent?.includes("7.46 mi"), "the distance");
  reached.unmount();

  const tooFar = renderSection(
    deliveredTo({ address: "", latitude: null, longitude: null }),
    inMiles(5),
  );
  unmount = tooFar.unmount;
  act(() =>
    tooFar.delivery.current?.setOutboundAddress({
      address: carquefou.formattedAddress,
      city: "",
      postalCode: "",
      country: "FR",
      latitude: carquefou.latitude,
      longitude: carquefou.longitude,
    }),
  );
  await settle();
  assert.match(tooFar.legError() ?? "", /5 mi/);
});

// The store offers a distance since the booking: what is shown is what is stored.
const OFFERING: StoreDeliveryInfo = {
  ...STORE_DELIVERY,
  settings: { ...DELIVERY, freeDistance: 15, minimumFee: 10 },
};
const deliveryCopy = messages.dashboard.reservations.edit.delivery;

test("opened, a reservation shows the fee it stores, not today's tariff", async () => {
  const stored = deliveredTo({
    address: "24 Rue du Moulin",
    latitude: "47.2969000",
    longitude: "-1.4901000",
  });
  const section = renderSection(stored, OFFERING);
  unmount = section.unmount;
  await settle();

  assert.equal(section.delivery.current?.legsChanged, false, "nothing to save");
  assert.equal(section.delivery.current?.totalFee, 18);
  assert.ok(section.container.textContent?.includes("€18.00"));
  assert.ok(!section.container.textContent?.includes(deliveryCopy.free));
  section.unmount();

  // The dates or a line changed: today's tariff offers the 12 km.
  const repriced = renderSection(stored, OFFERING, null, undefined, true);
  unmount = repriced.unmount;
  await settle();
  assert.equal(repriced.delivery.current?.totalFee, 0);
  assert.ok(repriced.container.textContent?.includes(deliveryCopy.free));
});

test("a stored fee shared by two legs is shown once, as their total", async () => {
  const roundTrip: ReservationDelivery = {
    ...deliveredTo({
      address: "24 Rue du Moulin",
      latitude: "47.2969000",
      longitude: "-1.4901000",
    }),
    deliveryFee: "57.00",
    returnMethod: "address",
    returnAddress: "3 Rue Jean Jaurès, 44400 Rezé",
    returnLatitude: "47.1833000",
    returnLongitude: "-1.5500000",
    returnDistanceKm: "30.00",
  };
  const section = renderSection(roundTrip, OFFERING);
  unmount = section.unmount;
  await settle();
  const text = section.container.textContent ?? "";
  assert.equal(text.split("€57.00").length - 1, 1);
  assert.ok(!text.includes(deliveryCopy.free), text);
  section.unmount();

  // Booked at what today's tariff gives (12 km offered, 30 km for the 15
  // beyond): still one fee for both, until the edit changes something.
  const sameTotal = { ...roundTrip, deliveryFee: "22.50" };
  const kept = renderSection(sameTotal, OFFERING);
  unmount = kept.unmount;
  await settle();
  assert.equal(kept.delivery.current?.outbound.fee, null);
  assert.equal(kept.delivery.current?.inbound.fee, null);
  assert.equal(kept.delivery.current?.totalFee, 22.5);
  assert.ok(!kept.container.textContent?.includes(deliveryCopy.free));
  kept.unmount();

  const repriced = renderSection(sameTotal, OFFERING, null, undefined, true);
  unmount = repriced.unmount;
  await settle();
  assert.equal(repriced.delivery.current?.outbound.fee, 0);
  assert.equal(repriced.delivery.current?.inbound.fee, 22.5);
  assert.ok(repriced.container.textContent?.includes(deliveryCopy.free));
});

test("a leg shows the distance it is charged by, past the one offered", async () => {
  const section = renderSection(
    {
      ...deliveredTo({ address: "Rezé", latitude: "47.1833000", longitude: "-1.5500000" }),
      deliveryDistanceKm: "10.04",
      deliveryFee: "15.00",
    },
    { ...STORE_DELIVERY, settings: { ...DELIVERY, freeDistance: 10, minimumFee: 15 } },
  );
  unmount = section.unmount;
  await settle();
  const text = section.container.textContent ?? "";
  assert.ok(text.includes(`${deliveryCopy.distance}: 10.04 km`), text);
  assert.ok(text.includes("€15.00"), text);
});

// The amount set by hand.
const RATES: StoreDeliveryInfo = {
  ...STORE_DELIVERY,
  settings: { ...DELIVERY, minimumFee: 10 },
};
const located = deliveredTo({
  address: "24 Rue du Moulin",
  latitude: "47.2969000",
  longitude: "-1.4901000",
});
const rowCopy = messages.dashboard.reservations.manualForm;

test("a fee set by hand opens as such: the total, its badge, and the leg's distance alone", async () => {
  const section = renderSection(
    { ...located, deliveryFee: "30.00", deliveryFeeManual: true },
    RATES,
  );
  unmount = section.unmount;
  await settle();
  const text = section.container.textContent ?? "";
  assert.equal(section.delivery.current?.legsChanged, false);
  assert.equal(section.delivery.current?.editedManualFee, undefined, "nothing to save");
  assert.equal(text.split("€30.00").length - 1, 1, text);
  assert.ok(text.includes("12 km"), text);
  assert.ok(text.includes(rowCopy.deliveryFeeOverride.edited), text);
  // 12 km at the store's 1.50.
  assert.equal(section.delivery.current?.automaticFee, 18);

  // Another address: the amount stays, what the rates ask is worked out again.
  await act(async () => {
    section.delivery.current?.setInboundMethod("address");
  });
  await act(async () => {
    section.delivery.current?.setInboundAddress({
      address: "Rezé",
      city: "",
      postalCode: "",
      country: "FR",
      latitude: 47.1833,
      longitude: -1.55,
    });
  });
  await settle();
  assert.equal(section.delivery.current?.totalFee, 30);
  assert.equal(section.delivery.current?.automaticFee, 36);
  assert.equal(section.delivery.current?.editedManualFee, undefined);
});

test("set, offered or given back to the rates, it is what the edit sends", async () => {
  const automatic = renderSection(located, RATES);
  unmount = automatic.unmount;
  await settle();
  act(() => automatic.delivery.current?.setManualFee(0));
  assert.equal(automatic.delivery.current?.editedManualFee, 0);
  assert.equal(automatic.delivery.current?.totalFee, 0);
  assert.ok(automatic.container.textContent?.includes(rowCopy.free));
  // Given back before it is saved: the reservation is as it was stored.
  act(() => automatic.delivery.current?.setManualFee(null));
  assert.equal(automatic.delivery.current?.editedManualFee, undefined);
  assert.equal(automatic.delivery.current?.totalFee, 18);
  automatic.unmount();

  const manual = renderSection({ ...located, deliveryFee: "0.00", deliveryFeeManual: true }, RATES);
  unmount = manual.unmount;
  await settle();
  act(() => manual.delivery.current?.setManualFee(null));
  assert.equal(manual.delivery.current?.editedManualFee, null);
  assert.equal(manual.delivery.current?.totalFee, 18);
  // Its last address goes: nothing to send, the server lifts it with the delivery.
  act(() => manual.delivery.current?.setOutboundMethod("store"));
  assert.equal(manual.delivery.current?.editedManualFee, undefined);
  assert.equal(manual.delivery.current?.totalFee, 0);
});
