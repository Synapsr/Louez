import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { StoreProvider } from "@/contexts/store-context";
import { mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { CustomerFieldControl } from "./customer-field-control";

// A phone field of the dashboard customer form starts on the store's country,
// as the store's staff mostly enters local numbers. Another country stays one
// pick away, and a store without a country keeps the platform's default.

// The country list walks its options with a tree walker.
Object.assign(globalThis, { NodeFilter: window.NodeFilter });

const definition = {
  id: "emergency-phone",
  label: "Emergency contact",
  type: "phone" as const,
  format: null,
  options: null,
  unit: null,
  helpText: null,
  isRequired: false,
  isSensitive: false,
  isSearchable: false,
};

const snapshot = { value: "" };

const PhoneField = () => {
  const [value, setValue] = useState("");
  snapshot.value = value;
  return <CustomerFieldControl definition={definition} value={value} onChange={setValue} preview />;
};

const renderField = (country: string | undefined) => {
  const view = mount(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <StoreProvider
          storeId="store"
          currency="USD"
          country={country}
          storeSlug="shop"
          storeName="Shop"
        >
          <PhoneField />
        </StoreProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return {
    ...view,
    get phone() {
      return view.container.querySelector(
        `#custom-field-${definition.id}`,
      ) as unknown as HTMLInputElement;
    },
    get countryTrigger() {
      return view.container.querySelector("button[aria-label]") as unknown as HTMLButtonElement;
    },
  };
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

test("a store in the United States starts its customers' phone fields on +1", () => {
  const view = renderField("US");
  unmount = view.unmount;

  assert.equal(view.phone.value, "+1");
  assert.equal(view.countryTrigger.getAttribute("aria-label"), "United States");

  typeInto(view.phone, "(202) 555-0143");
  assert.equal(snapshot.value, "+12025550143");
});

test("the staff can still pick another country than the store's", async () => {
  const view = renderField("US");
  unmount = view.unmount;

  pointerClick(view.countryTrigger);
  await settle();
  const unitedKingdom = [...document.querySelectorAll('[role="option"]')].find((option) =>
    option.textContent?.includes("United Kingdom"),
  ) as unknown as HTMLElement | undefined;
  assert.ok(unitedKingdom, "the country list offers the United Kingdom");
  pointerClick(unitedKingdom);
  await settle();

  assert.equal(view.phone.value, "+44");
  typeInto(view.phone, "07400 123456");
  assert.equal(snapshot.value, "+447400123456");
});

test("a picked country holds while the number is typed digit by digit, then erased", async () => {
  const view = renderField("US");
  unmount = view.unmount;

  pointerClick(view.countryTrigger);
  await settle();
  const unitedKingdom = [...document.querySelectorAll('[role="option"]')].find((option) =>
    option.textContent?.includes("United Kingdom"),
  ) as unknown as HTMLElement | undefined;
  assert.ok(unitedKingdom, "the country list offers the United Kingdom");
  pointerClick(unitedKingdom);
  await settle();

  for (const digit of "7400123456") {
    typeInto(view.phone, `${view.phone.value}${digit}`);
    assert.equal(view.countryTrigger.getAttribute("aria-label"), "United Kingdom");
  }
  assert.equal(snapshot.value, "+447400123456");

  while (view.phone.value.replace(/\D/g, "").length > 2) {
    typeInto(view.phone, view.phone.value.slice(0, -1));
    assert.equal(view.countryTrigger.getAttribute("aria-label"), "United Kingdom");
  }
  assert.equal(view.phone.value, "+44");
  assert.equal(snapshot.value, "");
});

test("a store without a country keeps the platform's default", () => {
  const view = renderField(undefined);
  unmount = view.unmount;

  assert.equal(view.phone.value, "+33");
});
