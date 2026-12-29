import assert from "node:assert/strict";
import { mock, test } from "node:test";

// What can take a store's payments online where it is: what the sign-up, the home and the
// settings all offer from.

const env = {
  STRIPE_SECRET_KEY: "sk_test_x" as string | undefined,
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_x",
  INTEGRATION_ENCRYPTION_KEY: "key" as string | undefined,
};
mock.module("@/env", { namedExports: { env } });

const store = (country: string | null, currency: string) => ({ settings: { country, currency } });
const FRANCE = store("FR", "EUR");
const INDIA = store("IN", "INR");
const MOROCCO = store("MA", "MAD");

const read = async (of: ReturnType<typeof store>) => {
  const services = await import("./offered-services");
  return [services.offersStripeConnect(of), services.offersOnlinePayments(of)];
};

test("Stripe where it opens accounts, another service elsewhere, nothing where none serves", async () => {
  assert.deepEqual(await read(FRANCE), [true, true]);
  assert.deepEqual(await read(INDIA), [false, true]);
  assert.deepEqual(await read(MOROCCO), [false, false]);
  // A store that has not said its country yet is not refused anything.
  assert.deepEqual(await read(store(null, "EUR")), [true, true]);
  // No key can be kept encrypted: only Louez's own Stripe is left.
  env.INTEGRATION_ENCRYPTION_KEY = undefined;
  assert.deepEqual(await read(FRANCE), [true, true]);
  assert.deepEqual(await read(INDIA), [false, false]);
  env.INTEGRATION_ENCRYPTION_KEY = "key";
  // An instance with no Stripe of its own connects a Stripe account with its key.
  env.STRIPE_SECRET_KEY = undefined;
  assert.deepEqual(await read(store("US", "USD")), [false, true]);
});
