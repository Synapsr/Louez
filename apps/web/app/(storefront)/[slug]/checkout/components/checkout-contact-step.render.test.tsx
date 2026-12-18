import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { useStore } from "@tanstack/react-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { EMPTY_CUSTOMER_PROFILE_FORM_VALUES } from "@/components/storefront/customer-fields/util.customer-profile-fields";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { useAppForm } from "@/hooks/form/form";
import { mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { CheckoutInitialCustomer } from "../checkout.types";
import { checkoutFormOptions } from "../validator.checkout";

// The phone field of the contact step starts on the store's country: a store
// in the United States asks for a +1 number. The customer can still pick
// another country, and the number they type is saved in that country.

// The business fields search companies through a server action; this customer is no business.
mock.module("./checkout-business-fields", {
  namedExports: { CheckoutBusinessFields: () => null },
});
let CheckoutContactStep: typeof import("./checkout-contact-step").CheckoutContactStep;
before(async () => {
  ({ CheckoutContactStep } = await import("./checkout-contact-step"));
});

// The country list walks its options with a tree walker.
Object.assign(globalThis, { NodeFilter: window.NodeFilter });

// Signed in: the step offers no login link, which needs the app router.
const customer: CheckoutInitialCustomer = {
  email: "ada@example.com",
  firstName: "Ada",
  lastName: "Lovelace",
  phone: "",
  isBusinessCustomer: false,
  companyName: "",
  companyNumber: "",
  vatNumber: "",
  address: "",
  city: "",
  postalCode: "",
};

const snapshot = { phone: "" };

const ContactStep = ({
  storeCountry,
  sampleNotice,
}: {
  storeCountry: string;
  sampleNotice?: string;
}) => {
  const form = useAppForm(checkoutFormOptions);
  snapshot.phone = useStore(form.store, (state) => state.values.phone);
  return (
    <form.AppForm>
      <CheckoutContactStep
        form={form}
        storeId="store"
        storeCountry={storeCountry}
        showAddressFields={false}
        sampleNotice={sampleNotice}
        sessionCustomer={sampleNotice ? null : customer}
        onSessionCustomer={() => {}}
        testModeEmail={null}
        addressPick={null}
        onAddressPickChange={() => {}}
        profileFields={[]}
        customerFields={[]}
        customerLayout={[]}
        savedCustomerFieldValues={{}}
        savedCustomerProfileValues={EMPTY_CUSTOMER_PROFILE_FORM_VALUES}
        isCustomFieldsLoading={false}
        onContinue={() => {}}
        stepDirection="forward"
      />
    </form.AppForm>
  );
};

const renderStep = (storeCountry: string, sampleNotice?: string) => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <StoreProvider storeId="store" currency="USD" storeSlug="shop" storeName="Shop">
            <ContactStep storeCountry={storeCountry} sampleNotice={sampleNotice} />
          </StoreProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  return {
    ...view,
    get phone() {
      return view.container.querySelector("#phone") as unknown as HTMLInputElement;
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

for (const [country, prefix, number, saved] of [
  ["US", "+1", "202 555 0143", "+12025550143"],
  ["GB", "+44", "07400 123456", "+447400123456"],
  ["IN", "+91", "98765 43210", "+919876543210"],
  ["DE", "+49", "01512 3456789", "+4915123456789"],
] as const) {
  test(`a store in ${country} starts the phone field on ${prefix}`, () => {
    const view = renderStep(country);
    unmount = view.unmount;

    assert.equal(view.phone.value, prefix);
    assert.equal(
      view.countryTrigger.getAttribute("aria-label"),
      new Intl.DisplayNames(["en"], { type: "region" }).of(country),
    );

    typeInto(view.phone, number);
    assert.equal(snapshot.phone, saved);
  });
}

test("the customer can still pick another country than the store's", async () => {
  const view = renderStep("US");
  unmount = view.unmount;

  pointerClick(view.countryTrigger);
  await settle();
  const france = [...document.querySelectorAll('[role="option"]')].find((option) =>
    option.textContent?.includes("France"),
  ) as unknown as HTMLElement | undefined;
  assert.ok(france, "the country list offers France");
  pointerClick(france);
  await settle();

  assert.equal(view.phone.value, "+33");
  typeInto(view.phone, "06 12 34 56 78");
  assert.equal(snapshot.phone, "+33612345678");
});

test("the demo displays the sample contact without a login, lookup or editable fields", () => {
  const view = renderStep("FR", "Sample contact");
  unmount = view.unmount;
  assert.ok(view.container.textContent?.includes("Sample contact"));
  assert.ok(view.phone.closest("fieldset")?.disabled);
  assert.equal(view.container.querySelector("a, #isBusinessCustomer"), null);
  const next = [...view.container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes(messages.storefront.checkout.continue),
  );
  assert.ok(next && !next.closest("fieldset[disabled]"));
});
