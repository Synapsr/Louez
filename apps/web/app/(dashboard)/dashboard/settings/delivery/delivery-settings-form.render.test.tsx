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
import { mount, settle, typeInto } from "@/lib/testing/dom";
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
    typePricePerKm: async (text: string) => {
      const input = view.container.querySelector<HTMLInputElement>("#pricePerKm");
      assert.ok(input, "the price per kilometre is shown");
      typeInto(input, text);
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
  await form.typePricePerKm("2.5");
  const sent = await form.save();
  assert.equal(sent.pricePerKm, "2.5");
  assert.ok(!("perProductDeliveryModeEnabled" in sent), JSON.stringify(sent));
});

test("a page refreshed with another member's choice, before or while a fee is edited, leaves it out", async () => {
  for (const loaded of [true, false]) {
    for (const order of ["refreshed first", "edited first"] as const) {
      const form = await render({ ...DELIVERY, perProductDeliveryModeEnabled: loaded });
      // Another member switched it meanwhile; a pickup point saved here refreshes the page.
      const refresh = () => form.refresh({ ...DELIVERY, perProductDeliveryModeEnabled: !loaded });
      if (order === "refreshed first") await refresh();
      await form.typePricePerKm("2.5");
      if (order === "edited first") await refresh();
      const sent = await form.save();
      assert.equal(sent.pricePerKm, "2.5", order);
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
