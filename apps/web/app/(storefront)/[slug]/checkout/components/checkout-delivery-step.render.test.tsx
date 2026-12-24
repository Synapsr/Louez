import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { useStore } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";

import type {
  AddressDetails,
  AddressSuggestion,
  DeliverySettings,
  ProductDeliveryMode,
} from "@louez/types";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { useAppForm } from "@/hooks/form/form";
import {
  blur,
  deferred,
  enableMockTimers,
  focus,
  mount,
  pressKey,
  settle,
  tick,
  typeInto,
} from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import { formatCurrency } from "@louez/utils";
import messages from "@/messages/en.json";

import type { StepId } from "../checkout.types";
import { useCheckoutDelivery } from "../hooks/use-checkout-delivery";
import { useCheckoutStepFlow } from "../hooks/use-checkout-step-flow";
import {
  type CustomerAddressFields,
  type CustomerAddressPick,
  getDeliveryPrefill,
} from "../util.customer-address";
import { checkoutFormOptions } from "../validator.checkout";
import { CheckoutDeliveryStep } from "./checkout-delivery-step";

// The delivery step of the checkout, mounted as the checkout mounts it, for a
// store that delivers every order: the fee is computed only from an address
// the customer chose, and the address starts from the customer's own. It sits
// in the checkout's form and step flow, shown while the flow is on its step.

const SEARCH_DELAY = 300;
const BLUR_DELAY = 120;
const CHOOSE_HINT = messages.common.addressInput.chooseFromList;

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

interface Destination {
  latitude: number;
  longitude: number;
}

const product = (id: string, name: string, deliveryMode: ProductDeliveryMode) => ({
  id,
  name,
  deliveryMode,
});
const TENT = product("tent", "Tent", "inherit");

const renderStep = ({
  customer = { address: "", postalCode: "", city: "" },
  pick = null,
  settings = DELIVERY,
  products = [TENT],
  distanceKm = 12,
}: {
  customer?: CustomerAddressFields;
  pick?: CustomerAddressPick | null;
  settings?: DeliverySettings;
  products?: ReturnType<typeof product>[];
  /** What an address measures from the store, told apart by its latitude when they differ. */
  distanceKm?: number | ((latitude: number) => number);
} = {}) => {
  const searches: Array<{
    query: string;
    answer: ReturnType<typeof deferred<AddressSuggestion[]>>;
  }> = [];
  const details: Array<{ placeId: string; answer: ReturnType<typeof deferred<AddressDetails>> }> =
    [];
  const distances: Destination[] = [];
  const delivery = { current: null as ReturnType<typeof useCheckoutDelivery> | null };
  const flow = { current: null as ReturnType<typeof useCheckoutStepFlow> | null };

  const source = {
    search: (query: string) => {
      const answer = deferred<AddressSuggestion[]>();
      searches.push({ query, answer });
      return answer.promise;
    },
    details: (placeId: string) => {
      const answer = deferred<AddressDetails>();
      details.push({ placeId, answer });
      return answer.promise;
    },
  };

  const Step = () => {
    const form = useAppForm({
      ...checkoutFormOptions,
      defaultValues: { ...checkoutFormOptions.defaultValues, ...customer },
    });
    const state = useCheckoutDelivery({
      deliverySettings: settings,
      storeLatitude: STORE.latitude,
      storeLongitude: STORE.longitude,
      products,
      subtotal: 100,
      resolveDistance: ({ destinationLatitude, destinationLongitude }) => {
        distances.push({ latitude: destinationLatitude, longitude: destinationLongitude });
        return typeof distanceKm === "number" ? distanceKm : distanceKm(destinationLatitude);
      },
    });
    delivery.current = state;
    const stepFlow = useCheckoutStepFlow({
      isDeliveryEnabled: true,
      hasDetailsStep: false,
      validateCurrentStep: async () => true,
      isDeliveryReady: state.canContinue,
      scrollTargetRef: { current: null },
    });
    flow.current = stepFlow;
    const values = useStore(form.store, (formState) => ({
      address: formState.values.address,
      postalCode: formState.values.postalCode,
      city: formState.values.city,
    }));
    // As the checkout does: a leg that switches to an address starts from the customer's.
    const useCustomerAddress = (leg: "outbound" | "return") => {
      const legAddress = leg === "outbound" ? state.outboundAddress : state.returnAddress;
      const prefill = getDeliveryPrefill(pick, values);
      if (legAddress.address || !prefill) return;
      (leg === "outbound" ? state.handleOutboundAddressChange : state.handleReturnAddressChange)(
        prefill.address,
        prefill.latitude,
        prefill.longitude,
      );
    };
    return (
      <form.AppForm>
        <form onKeyDown={stepFlow.handleFormKeyDown}>
          {stepFlow.currentStep === "delivery" && (
            <CheckoutDeliveryStep
              form={form}
              deliverySettings={settings}
              delivery={state}
              storeName="Atelier"
              storeLatitude={STORE.latitude}
              storeLongitude={STORE.longitude}
              onUseCustomerAddress={useCustomerAddress}
              onBack={() => {}}
              onContinue={stepFlow.goToNextStep}
              stepDirection="forward"
              showMap={false}
              geolocationEnabled={false}
              addressSource={source}
              autoFocus={false}
            />
          )}
        </form>
      </form.AppForm>
    );
  };

  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <Step />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );

  act(() => flow.current?.goToStep("delivery"));

  const continueButton = () =>
    [...view.container.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === messages.storefront.checkout.continue,
    ) as unknown as HTMLButtonElement;

  return {
    ...view,
    searches,
    details,
    distances,
    delivery,
    currentStep: () => flow.current?.currentStep,
    goToStep: (stepId: StepId) => act(() => flow.current?.goToStep(stepId)),
    get input() {
      return view.container.querySelector(
        "#fulfillment-outbound-address",
      ) as unknown as HTMLInputElement;
    },
    hint: () => view.container.querySelector("[data-address-choice-hint]")?.textContent ?? null,
    canContinue: () => !continueButton().disabled,
    option: (placeId: string) =>
      document.querySelector(`[data-address-suggestion="${placeId}"]`) as unknown as HTMLElement,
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
  // Enter shows what can be chosen; it neither sends the step nor resolves the text.
  pressKey(step.input, "Enter");
  step.searches.at(-1)?.answer.resolve([]);
  await settle();
  blur(step.input);
  await tick(BLUR_DELAY);

  assert.deepEqual(step.details, []);
  assert.deepEqual(step.distances, []);
  assert.equal(step.input.value, "24 rue du moulin carquefou");
  assert.equal(step.delivery.current?.outboundAddress.latitude, null);
  assert.equal(step.hint(), CHOOSE_HINT);
  assert.equal(step.canContinue(), false);
});

test("a delivery address picked with the keyboard is priced from the pick, and no lookup follows", async () => {
  const step = renderStep();
  unmount = step.unmount;

  typeInto(step.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  step.searches.at(-1)?.answer.resolve([carquefouSuggestion]);
  await settle();
  pressKey(step.input, "ArrowDown");
  pressKey(step.input, "Enter");
  step.details[0].answer.resolve(carquefou);
  await settle();
  await tick(BLUR_DELAY * 2);

  assert.deepEqual(
    step.details.map((request) => request.placeId),
    ["carquefou"],
  );
  assert.deepEqual(step.distances.at(-1), {
    latitude: carquefou.latitude,
    longitude: carquefou.longitude,
  });
  assert.equal(step.input.value, carquefou.formattedAddress);
  assert.equal(step.hint(), null);
  assert.equal(step.canContinue(), true);
});

test("Enter leaves the delivery step only once its address is chosen", async () => {
  const step = renderStep();
  unmount = step.unmount;

  typeInto(step.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  step.searches.at(-1)?.answer.resolve([carquefouSuggestion]);
  await settle();

  // The list open with nothing highlighted, then closed: the step stays.
  pressKey(step.input, "Enter");
  await settle();
  assert.equal(step.currentStep(), "delivery");
  pressKey(step.input, "Escape");
  pressKey(step.input, "Enter");
  await settle();
  assert.equal(step.currentStep(), "delivery");
  step.searches.at(-1)?.answer.resolve([carquefouSuggestion]);
  await settle();

  // Enter on a highlighted suggestion picks it, and the step waits for it.
  pressKey(step.input, "ArrowDown");
  pressKey(step.input, "Enter");
  await settle();
  assert.equal(step.currentStep(), "delivery");
  step.details[0].answer.resolve(carquefou);
  await settle();
  await tick(BLUR_DELAY * 2);
  assert.equal(step.currentStep(), "delivery");
  assert.equal(step.input.value, carquefou.formattedAddress);
  assert.equal(step.canContinue(), true);

  pressKey(step.input, "Enter");
  await settle();
  assert.equal(step.currentStep(), "confirm");
});

test("a jump to a later step stops on a delivery step whose address is no longer chosen", async () => {
  const step = renderStep();
  unmount = step.unmount;

  typeInto(step.input, "24 rue du moulin");
  await tick(SEARCH_DELAY);
  step.searches.at(-1)?.answer.resolve([carquefouSuggestion]);
  await settle();
  pressKey(step.input, "ArrowDown");
  pressKey(step.input, "Enter");
  step.details[0].answer.resolve(carquefou);
  await settle();
  await tick(BLUR_DELAY * 2);
  step.goToStep("confirm");
  assert.equal(step.currentStep(), "confirm");

  // Back on the step, the address is typed over: it is to choose again.
  step.goToStep("delivery");
  typeInto(step.input, "25 rue du moulin");
  await settle();
  assert.equal(step.canContinue(), false);
  step.goToStep("confirm");
  assert.equal(step.currentStep(), "delivery");

  // From an earlier step too, the jump lands on the delivery step.
  step.goToStep("contact");
  assert.equal(step.currentStep(), "contact");
  step.goToStep("confirm");
  assert.equal(step.currentStep(), "delivery");
});

test("the customer's own address without a pick starts the delivery address as text to choose", async () => {
  const step = renderStep({
    customer: { address: "24 rue du Moulin", postalCode: "44470", city: "Carquefou" },
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.input.value, "24 rue du Moulin, 44470 Carquefou");
  assert.equal(step.delivery.current?.outboundAddress.latitude, null);
  assert.deepEqual(step.distances, []);
  assert.equal(step.hint(), CHOOSE_HINT);
  assert.equal(step.canContinue(), false);

  focus(step.input);
  await settle();
  assert.deepEqual(
    step.searches.map((search) => search.query),
    ["24 rue du Moulin, 44470 Carquefou"],
  );
});

test("the customer's picked address starts the delivery address with its coordinates", async () => {
  const fields = { address: "24 Rue du Moulin", postalCode: "44470", city: "Carquefou" };
  const step = renderStep({
    customer: fields,
    pick: { fields, latitude: carquefou.latitude, longitude: carquefou.longitude },
  });
  unmount = step.unmount;
  await settle();

  assert.equal(step.input.value, "24 Rue du Moulin");
  assert.deepEqual(step.distances.at(-1), {
    latitude: carquefou.latitude,
    longitude: carquefou.longitude,
  });
  assert.equal(step.hint(), null);
  assert.equal(step.canContinue(), true);

  focus(step.input);
  blur(step.input);
  await tick(BLUR_DELAY);
  assert.deepEqual(step.searches, []);
  assert.deepEqual(step.details, []);
  assert.equal(step.delivery.current?.outboundAddress.latitude, carquefou.latitude);
});

// Each product's delivery mode, in a store that delivers on demand and lets
// its products set their own.

const ON_DEMAND: DeliverySettings = {
  ...DELIVERY,
  mode: "optional",
  perProductDeliveryModeEnabled: true,
  // Above the cart's 100: an optional delivery is not offered.
  minimumOrderAmountForDelivery: 500,
};
const optionLabels = (container: HTMLElement) =>
  [...container.querySelectorAll("[role=radio], label")].map((node) => node.textContent ?? "");

test("a product that must be delivered locks both legs on an address, whatever the minimum order", async () => {
  const step = renderStep({
    settings: ON_DEMAND,
    products: [TENT, product("stage", "Stage", "delivery_only")],
  });
  unmount = step.unmount;
  await settle();

  const delivery = step.delivery.current;
  assert.equal(delivery?.deliveryPolicy.kind, "delivery_only");
  assert.equal(delivery?.outboundMethod, "address");
  assert.equal(delivery?.returnMethod, "address");
  assert.equal(delivery?.isDeliveryAmountEligible, true);
  assert.ok(step.input, "the address is asked");
  const text = step.container.textContent ?? "";
  assert.ok(text.includes(messages.storefront.checkout.deliveryRequiredDescription));
  assert.ok(
    !optionLabels(step.container).some((label) =>
      label.includes(messages.storefront.checkout.pickupAtLocation),
    ),
    "no pickup offered",
  );
});

test("a pickup-only product keeps the order at a pickup point, saying why", async () => {
  const step = renderStep({
    settings: { ...ON_DEMAND, minimumOrderAmountForDelivery: null, multiLocationEnabled: true },
    products: [TENT, product("bike", "Cargo bike", "pickup_only")],
  });
  unmount = step.unmount;
  await settle();

  const delivery = step.delivery.current;
  assert.equal(delivery?.deliveryPolicy.kind, "pickup_only");
  assert.equal(delivery?.outboundMethod, "store");
  assert.equal(delivery?.isAddressDeliveryEnabled, false);
  assert.equal(delivery?.isDeliveryEnabled, true, "the pickup point is still chosen");
  const text = step.container.textContent ?? "";
  assert.ok(text.includes("Pickup only: Cargo bike."), text);
  assert.ok(
    !optionLabels(step.container).some((label) =>
      label.includes(messages.storefront.checkout.deliverToAddress),
    ),
    "no delivery offered",
  );
});

test("without pickup points, a pickup-only order has no delivery step; a conflict has none either", async () => {
  const pickup = renderStep({
    settings: { ...ON_DEMAND, minimumOrderAmountForDelivery: null },
    products: [product("bike", "Cargo bike", "pickup_only")],
  });
  assert.equal(pickup.delivery.current?.isDeliveryEnabled, false);
  pickup.unmount();

  const conflict = renderStep({
    settings: { ...ON_DEMAND, minimumOrderAmountForDelivery: null },
    products: [
      product("bike", "Cargo bike", "pickup_only"),
      product("stage", "Stage", "delivery_only"),
    ],
  });
  unmount = conflict.unmount;
  const policy = conflict.delivery.current?.deliveryPolicy;
  assert.equal(policy?.kind, "conflict");
  assert.equal(conflict.delivery.current?.isDeliveryEnabled, false);
});

test("a store that does not let its products set their own mode offers its own delivery to each", async () => {
  const step = renderStep({
    settings: {
      ...ON_DEMAND,
      minimumOrderAmountForDelivery: null,
      perProductDeliveryModeEnabled: false,
    },
    products: [
      product("bike", "Cargo bike", "pickup_only"),
      product("stage", "Stage", "delivery_only"),
    ],
  });
  unmount = step.unmount;
  await settle();

  const delivery = step.delivery.current;
  assert.equal(delivery?.deliveryPolicy.kind, "optional");
  assert.equal(delivery?.isAddressDeliveryEnabled, true);
  assert.equal(delivery?.outboundMethod, "store");
  const labels = optionLabels(step.container);
  for (const option of [
    messages.storefront.checkout.deliverToAddress,
    messages.storefront.checkout.pickupAtLocation,
  ]) {
    assert.ok(
      labels.some((label) => label.includes(option)),
      option,
    );
  }
  const text = step.container.textContent ?? "";
  assert.ok(!text.includes("Pickup only"), text);
  assert.ok(!text.includes("Delivery required"), text);
});

// A store in miles: the distance shown, times its price per mile, is the fee.

const { pricePerKm: _pricePerKm, ...TERMS } = DELIVERY;
const IN_MILES: DeliverySettings = {
  ...TERMS,
  distanceUnit: "mi",
  pricePerMile: 2,
  minimumFee: 0,
  maximumDistance: 11,
};
const fields = { address: "24 Rue du Moulin", postalCode: "44470", city: "Carquefou" };
const PICKED = {
  customer: fields,
  pick: { fields, latitude: carquefou.latitude, longitude: carquefou.longitude },
};

test("a store in miles shows its price, its distance and its fee in miles", async () => {
  const step = renderStep({ ...PICKED, settings: IN_MILES, distanceKm: 16.58 });
  unmount = step.unmount;
  await settle();

  const text = step.container.textContent ?? "";
  assert.ok(text.includes(`${formatCurrency(2, "EUR", "en-US")}/mi`), text);
  assert.ok(text.includes(`10.3 mi · ${formatCurrency(20.6, "EUR", "en-US")}`), text);
  assert.ok(!/\bkm\b/.test(text), text);
  assert.equal(step.canContinue(), true);
});

test("past the store's maximum in miles, the customer reads it in miles and cannot continue", async () => {
  // 11.18 miles.
  const step = renderStep({ ...PICKED, settings: IN_MILES, distanceKm: 18 });
  unmount = step.unmount;
  await settle();

  const text = step.container.textContent ?? "";
  assert.ok(text.includes("11 mi"), text);
  assert.equal(step.delivery.current?.totalFee, 0);
  assert.equal(step.canContinue(), false);
});

test("a leg within the distance the store offers is free, the other one charged for the rest", async () => {
  const [near, far] = [47.25, 47.45];
  const step = renderStep({
    settings: { ...DELIVERY, freeDistance: 10, minimumFee: 15 },
    distanceKm: (latitude) => (latitude === near ? 8 : 30),
  });
  unmount = step.unmount;
  act(() => step.delivery.current?.handleOutboundAddressChange("8 rue de Siam", near, -1.5));
  await settle();
  // Collected from the same place: free both ways.
  assert.equal(step.delivery.current?.totalFee, 0);
  assert.ok(step.container.textContent?.includes("8 km · Free"), step.container.textContent ?? "");

  act(() => step.delivery.current?.handleReturnSameAsPickupChange(false));
  act(() => step.delivery.current?.handleReturnMethodChange("address"));
  act(() => step.delivery.current?.handleReturnAddressChange("2 route du Port", far, -1.5));
  await settle();
  assert.equal(step.delivery.current?.outboundFee, 0);
  assert.equal(step.delivery.current?.returnFee, 30);
  assert.equal(step.delivery.current?.totalFee, 30);
  assert.ok(step.container.textContent?.includes("8 km · Free"));
  assert.ok(step.container.textContent?.includes("30 km · €30.00"));
});

test("a trip just past the distance offered never reads as within it", async () => {
  const step = renderStep({
    settings: { ...DELIVERY, freeDistance: 10, minimumFee: 15 },
    distanceKm: 10.04,
  });
  unmount = step.unmount;
  act(() => step.delivery.current?.handleOutboundAddressChange("8 rue de Siam", 47.25, -1.5));
  await settle();
  assert.equal(step.delivery.current?.outboundFee, 15);
  const text = step.container.textContent ?? "";
  assert.ok(text.includes("10.04 km · €15.00"), text);
  assert.ok(!text.includes("10.0 km") && !/\b10 km · /.test(text), text);
});

test("a distance offered in miles is counted and shown in miles", async () => {
  const step = renderStep({
    ...PICKED,
    settings: { ...IN_MILES, freeDistance: 6 },
    // 6 miles exactly, then a hundredth more.
    distanceKm: 9.656,
  });
  unmount = step.unmount;
  await settle();
  assert.equal(step.delivery.current?.totalFee, 0);
  assert.ok(step.container.textContent?.includes("6 mi · Free"), step.container.textContent ?? "");
  step.unmount();

  const past = renderStep({
    ...PICKED,
    settings: { ...IN_MILES, freeDistance: 6 },
    distanceKm: 9.672,
  });
  unmount = past.unmount;
  await settle();
  assert.ok(
    past.container.textContent?.includes("6.01 mi · €0.02"),
    past.container.textContent ?? "",
  );
});

// What each option says it costs, before its address is known and after.

/** Delivery the customer may choose, or not. */
const CHOSEN = { ...DELIVERY, mode: "optional" } satisfies DeliverySettings;

/** The price in each option's pill, by the option's words. */
const pills = (container: HTMLElement) =>
  Object.fromEntries(
    [...container.querySelectorAll<HTMLElement>("[data-checkout-method]")].map((option) => {
      const price = option.lastElementChild?.textContent ?? "";
      return [option.textContent?.slice(0, -price.length).trim(), price];
    }),
  );
const checkoutCopy = messages.storefront.checkout;
const OUTBOUND = checkoutCopy.deliverToAddress;
const SAME = checkoutCopy.returnSamePlace;
const BACK = checkoutCopy.returnMyAddress;
const deliverTo = async (step: ReturnType<typeof renderStep>, latitude = 47.25) => {
  act(() => step.delivery.current?.handleOutboundMethodChange("address"));
  await settle();
  act(() => step.delivery.current?.handleOutboundAddressChange("8 rue de Siam", latitude, -1.5));
  await settle();
};

test("before an address, each option says the rate, the distance offered, or that delivery is free", async () => {
  const { pricePerKm: _rate, ...terms } = CHOSEN;
  for (const [settings, price] of [
    [CHOSEN, "€1.50/km"],
    [{ ...terms, distanceUnit: "mi", pricePerMile: 2 }, "€2.00/mi"],
    [{ ...CHOSEN, freeDistance: 10 }, "First 10 km free"],
    [{ ...terms, distanceUnit: "mi", pricePerMile: 2, freeDistance: 6 }, "First 6 mi free"],
    // The order, 100.00, reached the amount it is free from; or it is free from nothing.
    [{ ...CHOSEN, freeDistance: 10, freeDeliveryThreshold: 100 }, checkoutCopy.free],
    [{ ...CHOSEN, freeDeliveryThreshold: 0 }, checkoutCopy.free],
    [{ ...CHOSEN, freeDeliveryThreshold: 100.01 }, "€1.50/km"],
    // Neither a price nor a minimum; then a minimum alone, the same at any distance.
    [{ ...CHOSEN, pricePerKm: 0, minimumFee: 0 }, checkoutCopy.free],
    [{ ...CHOSEN, pricePerKm: 0, minimumFee: 12 }, "€12.00"],
  ] satisfies Array<[DeliverySettings, string]>) {
    const step = renderStep({ settings });
    unmount = step.unmount;
    await settle();
    const before = pills(step.container);
    assert.equal(before[OUTBOUND], price);
    assert.equal(before[BACK], price);
    assert.equal(before[SAME], checkoutCopy.free, "given back at the store");

    // Delivered, no address given yet: the same words, in the area's line too.
    act(() => step.delivery.current?.handleOutboundMethodChange("address"));
    await settle();
    const chosen = pills(step.container);
    assert.equal(chosen[OUTBOUND], price);
    assert.equal(chosen[SAME], price);
    assert.ok(step.container.textContent?.includes(`delivery area · ${price}`), price);
    step.unmount();
  }
});

test("free at any distance, the total says so before any address; otherwise it waits for one", async () => {
  for (const [settings, total] of [
    [{ ...CHOSEN, freeDeliveryThreshold: 0 }, checkoutCopy.free],
    [{ ...CHOSEN, freeDistance: 10 }, "—"],
    [CHOSEN, "—"],
  ] satisfies Array<[DeliverySettings, string]>) {
    const step = renderStep({ settings });
    unmount = step.unmount;
    act(() => step.delivery.current?.handleOutboundMethodChange("address"));
    await settle();
    const text = step.container.textContent ?? "";
    assert.ok(text.includes(`${checkoutCopy.totalDeliveryFee}${total}`), text);
    assert.equal(step.canContinue(), false, "an address is still needed");
    step.unmount();
  }
});

test("once its address is known, an option costs what the map says of its trip", async () => {
  const [near, far] = [47.25, 47.45];
  const step = renderStep({
    settings: { ...CHOSEN, freeDistance: 10, minimumFee: 15 },
    distanceKm: (latitude) => (latitude === near ? 8 : 30),
  });
  unmount = step.unmount;
  await deliverTo(step, near);
  assert.ok(step.container.textContent?.includes("8 km · Free"));
  let shown = pills(step.container);
  assert.equal(shown[OUTBOUND], checkoutCopy.free);
  assert.equal(shown[SAME], checkoutCopy.free, "as long as the way there");
  assert.equal(shown[BACK], "First 10 km free", "another address, not known yet");

  act(() => step.delivery.current?.handleOutboundAddressChange("2 route du Port", far, -1.5));
  await settle();
  shown = pills(step.container);
  assert.equal(shown[OUTBOUND], "€30.00");
  assert.equal(shown[SAME], "€30.00");

  // Collected elsewhere: that option alone follows its own address.
  act(() => step.delivery.current?.handleReturnSameAsPickupChange(false));
  act(() => step.delivery.current?.handleReturnMethodChange("address"));
  await settle();
  act(() => step.delivery.current?.handleReturnAddressChange("8 rue de Siam", near, -1.5));
  await settle();
  shown = pills(step.container);
  assert.equal(shown[OUTBOUND], "€30.00");
  assert.equal(shown[SAME], "€30.00");
  assert.equal(shown[BACK], checkoutCopy.free);
});

test("while an address is measured again, no option keeps the price of the one before", async () => {
  const step = renderStep({
    settings: { ...CHOSEN, freeDistance: 10, minimumFee: 15, maximumDistance: 20 },
    distanceKm: (latitude) => (latitude === 47.25 ? 12 : 90),
  });
  unmount = step.unmount;
  await deliverTo(step);
  assert.equal(pills(step.container)[OUTBOUND], "€15.00");
  act(() => step.delivery.current?.handleOutboundAddressChange("Far away", 48.2, -1.5));
  assert.equal(pills(step.container)[OUTBOUND], "First 10 km free");
  assert.ok(!step.container.textContent?.includes("12 km · "));
  // Beyond the store's reach: there is no price for it.
  await settle();
  assert.equal(pills(step.container)[OUTBOUND], "First 10 km free");
});

test("included comes first, and a minimum order is still asked before any price", async () => {
  const included = renderStep({ settings: { ...CHOSEN, mode: "included", freeDistance: 10 } });
  unmount = included.unmount;
  await settle();
  assert.ok(included.container.textContent?.includes(`delivery area · ${checkoutCopy.included}`));
  included.unmount();

  const below = renderStep({
    settings: { ...CHOSEN, freeDeliveryThreshold: 0, minimumOrderAmountForDelivery: 500 },
  });
  unmount = below.unmount;
  await settle();
  assert.match(pills(below.container)[OUTBOUND] ?? "", /€500/);
});
