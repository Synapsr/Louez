import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const { validateStripePaymentAmount } = createRequire(import.meta.url)("@louez/utils");
const { closeNetworkForSuite } = createRequire(import.meta.url)("./testing/network-guard.ts");

closeNetworkForSuite();
const source = readFileSync(new URL("./stripe.ts", import.meta.url), "utf8");
// The sessions' lifetime, as the module declares it.
const CHECKOUT_SESSION_LIFETIME_SECONDS = runInNewContext(
  /export const CHECKOUT_SESSION_LIFETIME_SECONDS = ([^;]+);/.exec(source)[1],
);
const fixture = (name, nextName) => {
  const compiled = stripTypeScriptTypes(
    source
      .slice(
        source.indexOf(`export async function ${name}`),
        source.indexOf(`export async function ${nextName}`),
      )
      .replace("export ", ""),
  );
  const calls = [];
  const fn = runInNewContext(`${compiled}; ${name}`, {
    validateStripePaymentAmount,
    fromStripeCents: (amount, currency) => (currency === "JPY" ? amount : amount / 100),
    stripe: {
      checkout: {
        sessions: {
          create: async (params) => {
            calls.push(params);
            return {
              id: "session",
              url: "https://stripe.example.test/pay",
              expires_at: 1791273600,
            };
          },
        },
      },
    },
    buildReservationPaymentReference: () => ({
      metadata: {},
      clientReferenceId: "booking",
      description: "Test",
    }),
    Date,
    CHECKOUT_SESSION_LIFETIME_SECONDS,
  });
  return { fn, calls };
};

for (const amount of [9, 10, 49]) {
  test(`direct checkout API rejects ${amount} EUR cents before calling Stripe`, async () => {
    const f = fixture("createCheckoutSession", "getCheckoutSession");
    await assert.rejects(
      f.fn({ currency: "EUR", lineItems: [{ unitAmount: amount, quantity: 1 }] }),
      /errors.paymentAmountTooSmall/,
    );
    assert.equal(f.calls.length, 0);
  });
}

test("a direct payment request cannot bypass the minimum; the exact minimum works", async () => {
  const f = fixture("createPaymentRequestSession", "createDepositAuthorizationIntent");
  await assert.rejects(f.fn({ currency: "EUR", amount: 10 }), /errors.paymentAmountTooSmall/);
  assert.equal(f.calls.length, 0);
  const result = await f.fn({
    currency: "EUR",
    amount: 50,
    successUrl: "https://example.test/success",
    paymentRequestId: "request",
    feeMetadata: {},
  });
  assert.equal(result.sessionId, "session");
  assert.equal(f.calls.length, 1);
});

test("a Stripe session is expired when recording its payment fails", async () => {
  const paymentSource = readFileSync(
    new URL("./reservations/start-checkout-payment.ts", import.meta.url),
    "utf8",
  );
  const compiled = stripTypeScriptTypes(
    paymentSource
      .slice(paymentSource.indexOf("export const startCheckoutPayment"))
      .replace("export ", ""),
  );
  const { buildStripeLineItems, getCheckoutChargeAmount, sumStripeLineItems } = createRequire(
    import.meta.url,
  )("./reservations/build-stripe-line-items.ts");
  const { collectableMinor, paymentCollectorOf } = createRequire(import.meta.url)(
    "@louez/payments/collector",
  );
  const { collectorColumns, openedBy } = createRequire(import.meta.url)(
    "./reservations/checkout-session-account.ts",
  );
  const expired = [];
  const start = runInNewContext(`${compiled}; startCheckoutPayment`, {
    buildStripeLineItems,
    getCheckoutChargeAmount,
    sumStripeLineItems,
    getStorefrontUrl: () => "https://shop.example.test",
    planApplicationFee: async () => ({ applicationFeeCents: 0 }),
    buildFeeMetadata: () => ({}),
    paymentInsuranceShareMinor: () => 0,
    toMinorOrThrow: () => 0,
    markReservation: async () => {},
    toStripeCents: (amount) => Math.round(amount * 100),
    toStripeChargeCents: (amount) => Math.round(amount * 100),
    fromStripeCents: (cents) => cents / 100,
    createCheckoutSession: async () => ({
      url: "https://stripe.example.test/pay",
      sessionId: "created-session",
    }),
    collectableMinor,
    paymentCollectorOf,
    collectorColumns,
    openedBy,
    nanoid: () => "payment",
    readCheckoutSessionState: async ({ sessionId, account }) => {
      expired.push([sessionId, account]);
      return { state: "expired" };
    },
    db: {
      transaction: async () => {
        throw new Error("database failure");
      },
    },
    INSURANCE_TAX_LINE_ID: "insurance",
    DELIVERY_TAX_LINE_ID: "delivery",
    getItemTaxLineId: (index) => index.toString(),
    log: { error() {} },
    Date,
  });
  const result = await start({
    store: {
      id: "store",
      slug: "shop",
      stripeAccountId: "account",
      stripeChargesEnabled: true,
      paymentProcessor: null,
      settings: { currency: "EUR" },
    },
    reservation: { id: "booking", number: "TEST" },
    lines: [{ productName: "Test", quantity: 1, subtotal: 1 }],
    totals: {
      total: 1,
      deposit: 0,
      deliveryFee: 0,
      discount: 0,
      displayMode: "inclusive",
      taxByLineId: new Map(),
    },
    insuranceAmount: 0,
  });
  assert.equal(result, null);
  assert.deepEqual(expired, [["created-session", "account"]]);
});
