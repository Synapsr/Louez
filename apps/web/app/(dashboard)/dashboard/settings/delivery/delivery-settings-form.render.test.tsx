import "@/lib/testing/install-dom";
// Before the form, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { DeliverySettings } from "@louez/types";
import { toastManager } from "@louez/ui";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { blur, mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The delivery settings: whether each product may set its own pickup or
// delivery is offered once delivery is on, and sent only once switched, so a
// save of other fields keeps what the store holds then. Turning it off says
// the modes products keep stop applying.

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    // The floating save bar reads the page it sits on.
    usePathname: () => "/dashboard/settings/delivery",
  },
});

const copy = messages.dashboard.settings.delivery;
const DELIVERY: DeliverySettings = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};

let unmount = () => {};
beforeEach(() => {
  mock.method(toastManager, "add", () => "toast");
});
afterEach(() => {
  unmount();
  mock.restoreAll();
});

const render = async (delivery: DeliverySettings) => {
  const requests = controlledRpc({ updateDelivery: { delivery: {}, links: {} } });
  const { DeliverySettingsForm } = await import("./delivery-settings-form");
  // The page's settings, as the server renders them again on `router.refresh()`.
  let serve: (next: DeliverySettings) => void = () => {};
  const Page = () => {
    const [served, setServed] = useState(delivery);
    serve = setServed;
    return (
      <DeliverySettingsForm
        store={{
          id: "store",
          name: "Atelier",
          address: "12 quai de la Douane, Brest",
          settings: { reservationMode: "request", advanceNoticeMinutes: 0, delivery: served },
          latitude: "48.3904000",
          longitude: "-4.4861000",
        }}
        hasCoordinates
        locations={[]}
        addressTestingEnabled={false}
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
      <QueryClientProvider
        // No garbage collection timer outlives the test.
        client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
      >
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <Page />
          </KeyboardShortcutsProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();

  const field = (id: string) => {
    const input = view.container.querySelector<HTMLInputElement>(`#${id}`);
    assert.ok(input, `the ${id} field is shown`);
    return input;
  };
  const unitItems = () => [
    ...view.container.querySelectorAll<HTMLElement>('[data-slot="segmented-control-item"]'),
  ];
  // A switch is labelled by its field's label.
  const switchOf = (id: string) =>
    view.container.querySelector<HTMLElement>(`[role="switch"][aria-labelledby="${id}-label"]`);
  return {
    text: () => view.container.textContent ?? "",
    /** The page refreshed with the store's settings as they are now. */
    refresh: async (next: DeliverySettings) => {
      act(() => serve(next));
      await settle();
    },
    perProductSwitch: () => switchOf("perProductDeliveryModeEnabled"),
    typePrice: async (text: string) => {
      typeInto(field("pricePerDistanceUnit"), text);
      blur(field("pricePerDistanceUnit"));
      await settle();
    },
    /** Opens the simulator's panel, on a distance of 10 and an order of 100; resolves with its text. */
    simulate: async () => {
      const open = [...view.container.querySelectorAll("button")].find(
        (button) => button.textContent === copy.simulator.open,
      );
      assert.ok(open, "the simulator is offered");
      act(() => open.click());
      await settle();
      return document.body.textContent ?? "";
    },
    price: () => field("pricePerDistanceUnit").value,
    maximumDistance: () => field("maximumDistance").value,
    unit: () =>
      unitItems().find((item) => item.querySelector('[role="radio"][aria-checked="true"]'))
        ?.textContent,
    chooseUnit: async (unit: "km" | "mi") => {
      const radio = unitItems()
        .find((item) => item.textContent === unit)
        ?.querySelector<HTMLElement>('[role="radio"]');
      assert.ok(radio, `${unit} is offered`);
      act(() => radio.click());
      await settle();
    },
    toggle: async (id: string) => {
      const element = switchOf(id);
      assert.ok(element, `the ${id} switch is shown`);
      act(() => element.click());
      await settle();
    },
    /** Submits the form; resolves with what updateDelivery was sent. */
    save: async () => {
      const form = view.container.querySelector("form");
      assert.ok(form);
      act(() => {
        form.dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event,
        );
      });
      await settle();
      const call = requests.find((request) => request.endpoint === "updateDelivery");
      assert.ok(call, "the settings are saved");
      const sent = await call.sent;
      const body: { json: Record<string, unknown> } = JSON.parse(sent.slice(sent.indexOf(" ") + 1));
      return body.json;
    },
  };
};

test("offered once delivery is on, off by default, and sent once switched", async () => {
  const form = await render(DELIVERY);
  assert.ok(form.text().includes(copy.perProductDeliveryModeEnabled));
  assert.ok(form.text().includes(copy.perProductDeliveryModeEnabledDescription));
  assert.equal(form.perProductSwitch()?.getAttribute("aria-checked"), "false");
  assert.ok(!form.text().includes(copy.perProductDeliveryModeKeptNote));

  await form.toggle("perProductDeliveryModeEnabled");
  const sent = await form.save();
  assert.equal(sent.perProductDeliveryModeEnabled, true);
  assert.equal(sent.enabled, true);
  assert.equal(sent.mode, "optional");
});

test("a save of another field leaves it out: the store keeps what it holds then", async () => {
  const form = await render({ ...DELIVERY, perProductDeliveryModeEnabled: true });
  await form.typePrice("2.5");
  const sent = await form.save();
  assert.equal(sent.pricePerDistanceUnit, "2.5");
  assert.ok(!("perProductDeliveryModeEnabled" in sent), JSON.stringify(sent));
});

test("a page refreshed with another member's choice, before or while a fee is edited, leaves it out", async () => {
  for (const loaded of [true, false]) {
    for (const order of ["refreshed first", "edited first"] as const) {
      const form = await render({ ...DELIVERY, perProductDeliveryModeEnabled: loaded });
      // Another member switched it meanwhile; a pickup point saved here refreshes the page.
      const refresh = () => form.refresh({ ...DELIVERY, perProductDeliveryModeEnabled: !loaded });
      if (order === "refreshed first") await refresh();
      await form.typePrice("2.5");
      if (order === "edited first") await refresh();
      const sent = await form.save();
      assert.equal(sent.pricePerDistanceUnit, "2.5", order);
      assert.ok(!("perProductDeliveryModeEnabled" in sent), `${order}: ${JSON.stringify(sent)}`);
      unmount();
    }
  }
});

test("hidden while delivery is off, and left as the store holds it", async () => {
  const off = await render({ ...DELIVERY, enabled: false, perProductDeliveryModeEnabled: true });
  assert.equal(off.perProductSwitch(), null);
  assert.ok(!off.text().includes(copy.perProductDeliveryModeEnabled));
  unmount();

  // Delivery turned off: the choice is hidden, and not sent.
  const on = await render({ ...DELIVERY, perProductDeliveryModeEnabled: true });
  assert.equal(on.perProductSwitch()?.getAttribute("aria-checked"), "true");
  await on.toggle("enabled");
  assert.equal(on.perProductSwitch(), null);
  const sent = await on.save();
  assert.equal(sent.enabled, false);
  assert.ok(!("perProductDeliveryModeEnabled" in sent), JSON.stringify(sent));
});

test("turned off, it says the modes products keep no longer apply", async () => {
  const form = await render({ ...DELIVERY, perProductDeliveryModeEnabled: true });
  assert.ok(!form.text().includes(copy.perProductDeliveryModeKeptNote));
  await form.toggle("perProductDeliveryModeEnabled");
  assert.ok(form.text().includes(copy.perProductDeliveryModeKeptNote));
  const sent = await form.save();
  assert.equal(sent.perProductDeliveryModeEnabled, false);
});

// The unit: the price and the maximum are converted on screen, for the store
// to adjust, and saved as they read.

test("another unit converts the price and the maximum on screen, and saves what the store left there", async () => {
  const form = await render({ ...DELIVERY, maximumDistance: 30 });
  assert.equal(form.unit(), "km");
  assert.ok(form.text().includes("Price per kilometer"));

  await form.chooseUnit("mi");
  assert.equal(form.unit(), "mi");
  assert.equal(form.price(), "2.41");
  assert.equal(form.maximumDistance(), "18.64");
  assert.ok(form.text().includes("Price per mile"));
  assert.ok(!/\bkm\b/.test(form.text().replace("kmmi", "")), form.text());

  await form.typePrice("2.5");
  const sent = await form.save();
  assert.equal(sent.distanceUnit, "mi");
  assert.equal(sent.pricePerDistanceUnit, "2.5");
  assert.equal(sent.maximumDistance, 18.64);
  assert.ok(!("pricePerKm" in sent) && !("maximumDistanceKm" in sent), JSON.stringify(sent));
});

test("a radius of a kilometre is saved in miles as the shorter figure it is", async () => {
  const form = await render({ ...DELIVERY, maximumDistance: 1 });
  await form.chooseUnit("mi");
  assert.equal(form.maximumDistance(), "0.62");
  assert.equal((await form.save()).maximumDistance, 0.62);
});

test("the simulator refuses a distance past the maximum, though the order would be delivered for free", async () => {
  const within = await render({ ...DELIVERY, maximumDistance: 10, freeDeliveryThreshold: 50 });
  assert.ok((await within.simulate()).includes(copy.simulator.freeDeliveryApplied));
  unmount();
  const past = await render({ ...DELIVERY, maximumDistance: 5, freeDeliveryThreshold: 50 });
  const text = await past.simulate();
  assert.ok(text.includes(copy.simulator.notAvailable), text);
  assert.ok(!text.includes(copy.simulator.freeDeliveryApplied), text);
});

test("back to the first unit without a change, the store finds what it had typed", async () => {
  const form = await render({ ...DELIVERY, maximumDistance: 25 });
  await form.chooseUnit("mi");
  assert.equal(form.maximumDistance(), "15.53");
  await form.chooseUnit("km");
  assert.equal(form.price(), "1.5");
  assert.equal(form.maximumDistance(), "25");

  // A price adjusted in miles is the one converted back.
  await form.chooseUnit("mi");
  await form.typePrice("2");
  await form.chooseUnit("km");
  assert.equal(form.price(), "1.24");
});

test("a store in miles opens with its own figures, never a price per kilometre", async () => {
  const { pricePerKm: _, ...terms } = DELIVERY;
  const form = await render({
    ...terms,
    distanceUnit: "mi",
    pricePerMile: 2,
    maximumDistance: 10,
  });
  assert.equal(form.unit(), "mi");
  assert.equal(form.price(), "2");
  assert.equal(form.maximumDistance(), "10");
});
