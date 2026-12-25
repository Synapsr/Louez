import "@/lib/testing/install-dom";
// Before the field, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type {
  AddressDetails,
  AddressSuggestion,
  DeliverySettings,
  ProductDeliveryMode,
} from "@louez/types";

import {
  blur,
  enableMockTimers,
  focus,
  mount,
  pointerClick,
  settle,
  tick,
  typeInto,
} from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import { formatCurrency } from "@louez/utils";
import messages from "@/messages/en.json";

import { useNewReservationDelivery } from "../hooks/use-new-reservation-delivery";
import { NewReservationStepDelivery } from "./new-reservation-step-delivery";

// The delivery step of a reservation created from the dashboard, for a store
// that delivers every order: the fee comes only from an address the team
// member chose, from the list or the map.

const SEARCH_DELAY = 300;
const BLUR_DELAY = 120;
const CHOOSE_HINT = messages.common.addressInput.chooseFromListOrMap;

const STORE = { latitude: 47.2125, longitude: -1.5592 };
const DELIVERY: DeliverySettings = {
  enabled: true,
  mode: "required",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: 30,
  freeDeliveryThreshold: null,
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

/** The address and distance calls, at the network, answered by the test; a distance answers at once. */
const controlledNetwork = (routeKm: number) => ({
  queryClient: new QueryClient(),
  requests: controlledRpc({ distance: { distanceKm: routeKm } }),
});

type StepProduct = { id: string; name: string; deliveryMode: ProductDeliveryMode };

const renderStep = ({
  settings = DELIVERY,
  products = [],
  routeKm = 12,
}: { settings?: DeliverySettings; products?: StepProduct[]; routeKm?: number } = {}) => {
  const { queryClient, requests } = controlledNetwork(routeKm);
  const delivery = { current: null as ReturnType<typeof useNewReservationDelivery> | null };

  const Step = () => {
    const state = useNewReservationDelivery({
      deliverySettings: settings,
      storeLatitude: STORE.latitude,
      storeLongitude: STORE.longitude,
      subtotal: 100,
      products,
    });
    delivery.current = state;
    return (
      <NewReservationStepDelivery
        deliverySettings={settings}
        deliveryPolicy={state.deliveryPolicy}
        isAddressDeliveryEnabled={state.isAddressDeliveryEnabled}
        pickupOnlyProducts={state.pickupOnlyProducts}
        subtotal={100}
        currency="EUR"
        locations={[]}
        isDeliveryForced={state.isDeliveryForced}
        isDeliveryIncluded={state.isDeliveryIncluded}
        outboundMethod={state.outboundMethod}
        pickupLocationId={state.pickupLocationId}
        outboundAddress={state.outboundAddress}
        outboundDistance={state.outboundDistance}
        outboundFee={state.outboundFee}
        outboundError={state.outboundError}
        onOutboundMethodChange={state.handleOutboundMethodChange}
        onPickupLocationChange={state.handlePickupLocationChange}
        onOutboundAddressChange={state.handleOutboundAddressChange}
        returnMethod={state.returnMethod}
        returnLocationId={state.returnLocationId}
        returnAddress={state.returnAddress}
        returnDistance={state.returnDistance}
        returnFee={state.returnFee}
        returnError={state.returnError}
        onReturnMethodChange={state.handleReturnMethodChange}
        onReturnLocationChange={state.handleReturnLocationChange}
        onReturnAddressChange={state.handleReturnAddressChange}
        totalFee={state.totalFee}
        outboundTooFar={state.outboundTooFar}
        returnTooFar={state.returnTooFar}
        beyondRangeAccepted={state.beyondRangeAccepted}
        onBeyondRangeAcceptedChange={state.setBeyondRangeAccepted}
        isFeeManual={state.isFeeManual}
        automaticFee={state.automaticFee}
        onManualFeeChange={state.setManualFee}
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
          <Step />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  const lookups = () => requests.filter((request) => request.endpoint === "details");
  return {
    ...view,
    requests,
    lookups,
    distances: () => requests.filter((request) => request.endpoint === "distance"),
    delivery,
    get input() {
      return view.container.querySelector("input") as unknown as HTMLInputElement;
    },
    hint: () => view.container.querySelector("[data-address-choice-hint]")?.textContent ?? null,
    showsFee: () =>
      view.container.textContent?.includes(
        messages.dashboard.reservations.manualForm.deliveryFee,
      ) ?? false,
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

test("a delivery address typed and left without a pick prices nothing and asks for a choice", async () => {
  const step = renderStep();
  unmount = step.unmount;

  typeInto(step.input, "24 rue du moulin carquefou");
  blur(step.input);
  await tick(BLUR_DELAY);

  assert.deepEqual(step.lookups(), []);
  assert.deepEqual(step.distances(), []);
  assert.equal(step.input.value, "24 rue du moulin carquefou");
  assert.equal(step.delivery.current?.outboundAddress.latitude, null);
  assert.equal(step.showsFee(), false);
  assert.equal(step.hint(), CHOOSE_HINT);
});

test("a picked delivery address is priced from the pick and stays when the field is left again", async () => {
  const step = renderStep();
  unmount = step.unmount;

  typeInto(step.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  step.requests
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
  step.lookups()[0].answer.resolve({ details: carquefou });
  await settle();
  await tick(BLUR_DELAY);
  focus(step.input);
  blur(step.input);
  await tick(BLUR_DELAY);

  assert.equal(step.lookups().length, 1);
  assert.equal(step.distances().length, 1);
  assert.equal(step.delivery.current?.outboundDistance, 12, "measured from the pick");
  // The route measured is the one to the place picked, not to another point.
  const measured = await step.distances()[0].sent;
  assert.ok(measured.includes(String(carquefou.latitude)), measured);
  assert.ok(measured.includes(String(carquefou.longitude)), measured);
  assert.equal(step.input.value, carquefou.formattedAddress);
  assert.equal(step.delivery.current?.outboundAddress.latitude, carquefou.latitude);
  assert.equal(step.delivery.current?.outboundError, null);
  // A store that delivers every booking collects it too: the collection
  // address is still to choose.
  assert.equal(step.delivery.current?.returnMethod, "address");
  assert.equal(step.delivery.current?.canContinue, false);
  assert.equal(step.showsFee(), true);
  assert.equal(step.hint(), null);
});

// Each selected product's delivery mode, in a store that delivers on demand
// and lets its products set their own.

const ON_DEMAND: DeliverySettings = {
  ...DELIVERY,
  mode: "optional",
  multiLocationEnabled: true,
  perProductDeliveryModeEnabled: true,
  // Above the 100 selected: a delivery the store's customer chooses is not offered.
  minimumOrderAmountForDelivery: 500,
};
const copy = messages.dashboard.reservations.manualForm;

test("a product that must be delivered is delivered and collected, whatever the minimum order", async () => {
  const step = renderStep({
    settings: ON_DEMAND,
    products: [{ id: "stage", name: "Stage", deliveryMode: "delivery_only" }],
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.delivery.current?.outboundMethod, "address");
  assert.equal(step.delivery.current?.returnMethod, "address");
  const text = step.container.textContent ?? "";
  assert.ok(!text.includes(copy.deliveryNo), "no pickup offered");
  assert.ok(text.includes(copy.deliveryRequiredBanner));
  assert.ok(!text.includes("normally available from"), "no minimum order to override");
});

test("a pickup-only product keeps the reservation at a location, saying which one", async () => {
  const step = renderStep({
    settings: ON_DEMAND,
    products: [
      { id: "tent", name: "Tent", deliveryMode: "inherit" },
      { id: "bike", name: "Cargo bike", deliveryMode: "pickup_only" },
    ],
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.delivery.current?.isAddressDeliveryEnabled, false);
  assert.equal(step.delivery.current?.outboundMethod, "store");
  const text = step.container.textContent ?? "";
  assert.ok(text.includes("Pickup only: Cargo bike."), text);
  assert.ok(!text.includes(copy.deliveryYes), "no address offered");
});

test("products to pick up and products to deliver block the reservation, each named", async () => {
  const step = renderStep({
    settings: ON_DEMAND,
    products: [
      { id: "bike", name: "Cargo bike", deliveryMode: "pickup_only" },
      { id: "stage", name: "Stage", deliveryMode: "delivery_only" },
    ],
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.delivery.current?.isDeliveryBlocked, true);
  assert.equal(step.delivery.current?.canContinue, false);
  assert.ok(
    (step.container.textContent ?? "").includes(
      "Pickup only: Cargo bike. Delivery required: Stage. Make two separate reservations.",
    ),
  );
});

test("a store that does not let its products set their own mode: each one follows the store", async () => {
  const step = renderStep({
    settings: { ...ON_DEMAND, perProductDeliveryModeEnabled: false },
    products: [
      { id: "bike", name: "Cargo bike", deliveryMode: "pickup_only" },
      { id: "stage", name: "Stage", deliveryMode: "delivery_only" },
    ],
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.delivery.current?.isDeliveryBlocked, false);
  assert.equal(step.delivery.current?.isAddressDeliveryEnabled, true);
  assert.equal(step.delivery.current?.outboundMethod, "store");
  const text = step.container.textContent ?? "";
  assert.ok(!text.includes("Pickup only"), text);
  assert.ok(!text.includes("Delivery required"), text);
});

// A delivery past the maximum distance, which the back office may make anyway.

const NEARBY_ONLY: DeliverySettings = { ...DELIVERY, maximumDistance: 5 };

const pickCarquefou = async (step: ReturnType<typeof renderStep>) => {
  typeInto(step.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  step.requests
    .findLast((request) => request.endpoint === "autocomplete")
    ?.answer.resolve({ suggestions: [carquefouSuggestion] });
  await settle();
  pointerClick(
    document.querySelector('[data-address-suggestion="carquefou"]') as unknown as HTMLElement,
  );
  await settle();
  step.lookups()[0].answer.resolve({ details: carquefou });
  await settle();
  await tick(BLUR_DELAY);
};

const buttonNamed = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === name,
  ) as unknown as HTMLElement;

/** Opens the total's popover, and presses one of its buttons. */
const pressInFeePopover = async (name: string) => {
  const pencil = document.querySelector<HTMLElement>(
    `button[aria-label="${copy.deliveryFeeOverride.title}"]`,
  );
  assert.ok(pencil, "the total can be set by hand");
  pointerClick(pencil);
  await settle();
  pointerClick(buttonNamed(name));
  await settle();
};

test("a leg past the maximum distance, accepted, costs the rates over its real distance, or nothing once offered", async () => {
  const step = renderStep({ settings: NEARBY_ONLY });
  unmount = step.unmount;
  await pickCarquefou(step);

  // 12 km past a 5 km reach: refused until the owner accepts, priced at nothing meanwhile.
  assert.equal(step.delivery.current?.outboundTooFar, true);
  assert.equal(step.delivery.current?.outboundFee, 0);
  assert.equal(step.delivery.current?.canContinue, false);

  pointerClick(buttonNamed(copy.beyondRange.accept));
  await settle();

  // The rates over the 12 km measured: 12 × 1.50 = 18.
  assert.equal(step.delivery.current?.outboundFee, 18);
  assert.equal(step.delivery.current?.totalFee, 18);
  assert.equal(step.delivery.current?.isFeeManual, false);

  await pressInFeePopover(copy.deliveryFeeOverride.offer);
  assert.equal(step.delivery.current?.totalFee, 0);
  assert.equal(step.delivery.current?.isFeeManual, true);
  assert.equal(step.delivery.current?.automaticFee, 18);
  assert.equal(step.delivery.current?.beyondRangeAccepted, true);

  await pressInFeePopover(copy.priceOverride.resetAuto);
  assert.equal(step.delivery.current?.totalFee, 18);
  assert.equal(step.delivery.current?.isFeeManual, false);
});

test("set by hand, the total stays whatever changes, the legs show their distance alone, and it goes with the last address", async () => {
  const step = renderStep();
  unmount = step.unmount;
  await pickCarquefou(step);
  assert.ok(step.container.textContent?.includes(copy.deliveryFee));
  assert.equal(step.delivery.current?.totalFee, 18);

  act(() => step.delivery.current?.setManualFee(30));
  await settle();
  const text = () => step.container.textContent ?? "";
  assert.ok(text().includes("12 km"), text());
  assert.equal(text().split("€").length - 1, 1, `one amount, the total: ${text()}`);
  assert.ok(text().includes(`€30.00`), text());
  assert.ok(text().includes(copy.deliveryFeeOverride.edited));

  // A second leg, priced by the rates: the total stands, and the rates' amount follows.
  act(() => step.delivery.current?.handleReturnMethodChange("address"));
  act(() => step.delivery.current?.handleReturnAddressChange("3 Rue Jean Jaurès", 47.18, -1.55));
  await settle();
  assert.equal(step.delivery.current?.totalFee, 30);
  assert.equal(step.delivery.current?.automaticFee, 36);

  // Nothing delivered any more: nothing set by hand, even once delivered again.
  act(() => step.delivery.current?.handleOutboundMethodChange("store"));
  act(() => step.delivery.current?.handleReturnMethodChange("store"));
  await settle();
  assert.equal(step.delivery.current?.totalFee, 0);
  assert.equal(step.delivery.current?.isFeeManual, false);
  act(() => step.delivery.current?.handleOutboundMethodChange("address"));
  act(() => step.delivery.current?.handleOutboundAddressChange("Carquefou", 47.2969, -1.4901));
  await settle();
  assert.equal(step.delivery.current?.totalFee, 18);
});

test("a store in miles prices the leg over the miles it shows", async () => {
  const { pricePerKm: _, ...terms } = NEARBY_ONLY;
  const step = renderStep({
    settings: { ...terms, distanceUnit: "mi", pricePerMile: 2, minimumFee: 0 },
  });
  unmount = step.unmount;
  await pickCarquefou(step);
  assert.ok(step.container.textContent?.includes("5 mi"), "the maximum, in miles");

  pointerClick(buttonNamed(copy.beyondRange.accept));
  await settle();

  // 12 km read as 7.46 miles: 7.46 × 2.00 = 14.92.
  assert.equal(step.delivery.current?.outboundFee, 14.92);
  const text = step.container.textContent ?? "";
  assert.ok(text.includes("7.46 mi"), text);
  assert.ok(text.includes(formatCurrency(14.92, "EUR", "en-US")), text);
});

test("below the order minimum, the delivery card says so before it is chosen", async () => {
  const step = renderStep({
    settings: ON_DEMAND,
    products: [{ id: "tent", name: "Tent", deliveryMode: "inherit" }],
  });
  unmount = step.unmount;
  await settle();
  // Folded at first: opened to choose the legs.
  pointerClick(buttonNamed(messages.dashboard.reservations.storeLegsSummary.edit));
  await settle();

  const text = () => step.container.textContent ?? "";
  assert.ok(text().includes(`Min. ${formatCurrency(500, "EUR", "en-US")}`), text());
  assert.ok(!text().includes("normally available from"), "no warning before a delivery is chosen");
});

test("a leg within the distance the store offers is free", async () => {
  const step = renderStep({ settings: { ...DELIVERY, freeDistance: 12 } });
  unmount = step.unmount;
  await pickCarquefou(step);

  assert.equal(step.delivery.current?.outboundDistance, 12);
  assert.equal(step.delivery.current?.outboundFee, 0);
  assert.ok(step.container.textContent?.includes(copy.free), step.container.textContent ?? "");
});

test("a leg just past the distance offered shows the distance it is charged by", async () => {
  const step = renderStep({
    settings: { ...DELIVERY, freeDistance: 10, minimumFee: 15 },
    routeKm: 10.04,
  });
  unmount = step.unmount;
  await pickCarquefou(step);

  assert.equal(step.delivery.current?.outboundFee, 15);
  const text = step.container.textContent ?? "";
  assert.ok(text.includes("10.04 km"), text);
  assert.ok(!text.includes("10.0 km"), text);
});
