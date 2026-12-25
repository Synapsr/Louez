import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { PROCESSOR_KEYS } from "@louez/payments/manifests";

import {
  countriesOf,
  depositProcessors,
  paymentServices,
  processorLogo,
  sortProcessors,
  type StoreProcessor,
} from "./util.payment-processors";

const processor = (key: StoreProcessor["key"], patch: Partial<StoreProcessor> = {}) => ({
  key,
  name: key,
  chargesCurrency: true,
  opensInCountry: true,
  connection: null,
  ...patch,
});
const connection = {
  mode: "live" as const,
  accountName: null,
  keyHint: "live_…1234",
  refused: false,
  pageRefused: false,
};
const sorted = (
  processors: StoreProcessor[],
  chosen: PaymentProcessorsView["chosen"] = "stripe_connect",
) => {
  const { inUse, forStore, elsewhere } = sortProcessors({
    chosen,
    chosenForDeposits: null,
    currency: "EUR",
    canConnect: true,
    processors,
  });
  const keys = (list: StoreProcessor[]) => list.map(({ key }) => key);
  return { inUse: inUse?.key ?? null, forStore: keys(forStore), elsewhere: keys(elsewhere) };
};

test("a store is offered what serves its currency and its country; the rest is elsewhere", () => {
  assert.deepEqual(
    sorted([
      processor("mollie"),
      processor("sumup", { opensInCountry: null }),
      processor("razorpay", { chargesCurrency: false }),
      processor("tap", { opensInCountry: false }),
    ]),
    { inUse: null, forStore: ["mollie", "sumup"], elsewhere: ["razorpay", "tap"] },
  );
});

test("what it uses stands apart, and what it has a key at comes first, whatever it charges", () => {
  assert.deepEqual(
    sorted(
      [
        processor("mollie"),
        processor("paypal", { connection }),
        processor("razorpay", { connection, chargesCurrency: false }),
      ],
      "paypal",
    ),
    { inUse: "paypal", forStore: ["razorpay", "mollie"], elsewhere: [] },
  );
});

test("deposits apart: a service for them first, then who keeps one on the card, then the keys there are", () => {
  const offered = (chosen: PaymentProcessorsView["chosen"]) =>
    depositProcessors({
      chosen,
      chosenForDeposits: null,
      currency: "EUR",
      canConnect: true,
      processors: [
        processor("mollie"),
        // The customer would pay the deposit there: no better than on the store's own.
        processor("sumup"),
        processor("square", { connection }),
        processor("tap", { chargesCurrency: false }),
        processor("swikly"),
      ],
    }).map(({ key }) => key);
  assert.deepEqual(offered("stripe_connect"), ["swikly", "mollie", "square"]);
  // Where the payments go is the other choice, not one of these.
  assert.deepEqual(offered("mollie"), ["swikly", "square"]);
});

test("a service for deposits alone is never offered for payments", () => {
  assert.deepEqual(sorted([processor("swikly", { connection }), processor("mollie")]), {
    inUse: null,
    forStore: ["mollie"],
    elsewhere: [],
  });
});

test("a processor is placed by the countries people know, in their language", () => {
  assert.equal(countriesOf("konnect", "fr"), "Tunisie");
  assert.equal(countriesOf("paypal", "en"), "United States, United Kingdom, Germany…");
});

test("every processor has its mark", () => {
  for (const key of PROCESSOR_KEYS) {
    assert.ok(existsSync(join(process.cwd(), "public", processorLogo(key))), key);
  }
});

test("a new store picks Louez's Stripe first where it serves, then what serves its country", () => {
  const view = {
    chosen: "stripe_connect" as const,
    chosenForDeposits: null,
    currency: "EUR",
    canConnect: true,
    processors: [
      processor("mollie"),
      processor("razorpay", { opensInCountry: false }),
      processor("swikly"),
    ],
  };
  const keys = (...args: Parameters<typeof paymentServices>) =>
    paymentServices(...args).map(({ key }) => key);
  assert.deepEqual(keys(view, { stripeOffered: true }), ["stripe_connect", "mollie"]);
  assert.deepEqual(keys(view, { stripeOffered: false }), ["mollie"]);
  // No key can be kept here, or nothing serves the store: only Louez's Stripe, or nothing.
  assert.deepEqual(keys({ ...view, canConnect: false }, { stripeOffered: true }), [
    "stripe_connect",
  ]);
  assert.deepEqual(keys({ ...view, processors: [] }, { stripeOffered: false }), []);
  // Without Stripe, the most local one is recommended: SumUp serves many countries, Mercado
  // Pago the few of its region.
  assert.deepEqual(
    keys(
      { ...view, processors: [processor("sumup"), processor("mercadopago"), processor("paypal")] },
      { stripeOffered: false },
    ),
    ["mercadopago", "sumup", "paypal"],
  );
  // One in use stands alone, and says so.
  const [inUse, ...others] = paymentServices(
    { ...view, chosen: "mollie", processors: [processor("mollie", { connection })] },
    { stripeOffered: true },
  );
  assert.deepEqual([inUse?.key, inUse?.inUse, others.length], ["mollie", true, 0]);
});
