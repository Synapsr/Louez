import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const { storeTimezone, validateStripePaymentAmount } = createRequire(import.meta.url)(
  "@louez/utils",
);
const { getCheckoutChargeAmount } = createRequire(import.meta.url)("./build-stripe-line-items.ts");
const { STORE_NOT_ACCEPTING_RESERVATIONS_ERROR } = createRequire(import.meta.url)("@louez/types");
const { renterGateRefusalParams } = createRequire(import.meta.url)(
  "../billing/reservation-gate-error.ts",
);
const { freeDeliverySubtotal } = createRequire(import.meta.url)(
  "@louez/api/services/reservation-totals",
);

const source = readFileSync(new URL("./create-reservation.ts", import.meta.url), "utf8");
const compiled = stripTypeScriptTypes(
  source.slice(source.indexOf("export const createReservation =")).replace("export ", ""),
);

for (const mode of ["request", "payment", "payment-unavailable"]) {
  test(`${mode} checkout cannot log into the account of its unverified email`, async () => {
    let tokensIssued = 0;
    const prepared = {
      store: { id: "store", slug: "shop" },
      totals: { total: 1 },
      insurance: { amount: 0, appliedOptIn: false },
      promo: null,
      delivery: {},
      cart: { lines: [] },
      window: { start: new Date(), end: new Date() },
      customerPhone: null,
    };
    const create = runInNewContext(`${compiled}; createReservation`, {
      signAtCheckout: async () => {},
      // Not a demo store (lib/demo): the ordinary checkout.
      isDemoStore: async () => false,
      db: {},
      checkMarketplaceCapability: async () => null,
      prepareReservation: async () => ({ ok: true, prepared }),
      checkReservationGate: async () => ({ accepts: true }),
      STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
      writeReservation: async () => ({
        ok: true,
        replay: false,
        reused: false,
        reservationId: "booking",
        reservationNumber: "TEST-1",
        customerId: "existing-customer",
        customerEmail: "victim@example.test",
      }),
      getEffectiveReservationMode: () => (mode === "request" ? "request" : "payment"),
      getCheckoutChargeAmount,
      validateStripePaymentAmount,
      changeSystemReservationStatus: async () => true,
      runReservationEffects: async () => {},
      runPostCreationEffects: async () => {},
      notifyRequestReceived: async () => {},
      startCheckoutPayment: async () =>
        mode === "payment" ? "https://checkout.example.test/session" : null,
      createReservationInstantAccessUrl: async () => {
        tokensIssued++;
        return "https://shop.example.test/r/booking?token=unsafe";
      },
      describeError: String,
      log: { error() {} },
      failReservation: (error) => ({ ok: false, error }),
    });
    const result = await create({
      source: "online",
      customer: { email: "victim@example.test", firstName: "Guest", lastName: "Checkout" },
      items: [{ quantity: 1 }],
    });
    assert.equal(result.ok, mode !== "payment-unavailable");
    if (!result.ok) {
      assert.equal(result.error, "errors.checkoutPaymentFailed");
      assert.equal(tokensIssued, 0);
      return;
    }
    assert.equal(result.customerId, "existing-customer");
    assert.equal(result.instantAccessUrl, null);
    assert.equal(tokensIssued, 0);
    assert.equal(
      result.paymentUrl,
      mode === "payment" ? "https://checkout.example.test/session" : null,
    );
  });
}

const checkoutFixture = ({
  total = 0.1,
  source = "online",
  salesChannel = undefined,
  replay = false,
  mode = "payment",
  paymentUrl = "https://stripe.example.test/pay",
  gate = { accepts: true },
  contact = { phone: "+33 6 12 34 56 78", email: "shop@example.test" },
  // What the write says it stored: a reused pending checkout keeps its own.
  writtenCurrency = "EUR",
} = {}) => {
  const writes = [];
  const cancellations = [];
  const notifications = [];
  const gateChecks = [];
  const postCreations = [];
  const createdEvents = [];
  const signatures = [];
  const runReservationEffects = async () => {};
  const prepared = {
    store: {
      id: "store",
      slug: "shop",
      ...contact,
      settings: { currency: "EUR", onlinePaymentDepositPercentage: 100 },
    },
    totals: { total },
    insurance: { amount: 0, appliedOptIn: false },
    promo: null,
    delivery: {},
    cart: { lines: [] },
    window: { start: new Date(), end: new Date() },
    customerPhone: null,
  };
  const create = runInNewContext(`${compiled}; createReservation`, {
    signAtCheckout: async (...args) => {
      signatures.push(args);
    },
    // Not a demo store (lib/demo): the ordinary checkout.
    isDemoStore: async () => false,
    db: {},
    checkMarketplaceCapability: async () => null,
    prepareReservation: async () => ({ ok: true, prepared }),
    checkReservationGate: async (storeId, surface) => {
      gateChecks.push({ storeId, surface });
      return gate;
    },
    STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
    renterGateRefusalParams,
    getEffectiveReservationMode: () => mode,
    getCheckoutChargeAmount,
    validateStripePaymentAmount,
    writeReservation: async () => {
      writes.push(true);
      return {
        ok: true,
        replay,
        reused: false,
        reservationId: "booking",
        reservationNumber: "TEST",
        customerId: "customer",
        currency: writtenCurrency,
      };
    },
    runPostCreationEffects: async (input) => {
      postCreations.push(input);
    },
    captureReservationCreated: (input) => {
      createdEvents.push(input);
    },
    notifyRequestReceived: async (input) => {
      notifications.push(input);
    },
    startCheckoutPayment: async () => paymentUrl,
    changeSystemReservationStatus: async (input, runner) => {
      cancellations.push({ input, runner });
      return true;
    },
    runReservationEffects,
    failReservation: (error, params) => ({ ok: false, error, params }),
    describeError: String,
    log: { error() {} },
  });
  return {
    writes,
    cancellations,
    notifications,
    gateChecks,
    postCreations,
    createdEvents,
    signatures,
    runReservationEffects,
    submit: () =>
      create({
        source,
        ...(salesChannel !== undefined && { salesChannel }),
        termsAcceptedFromIp: "203.0.113.7",
        items: [{ quantity: 1 }],
        customer: { email: "guest@example.test", firstName: "Test", lastName: "Guest" },
      }),
  };
};

for (const source of ["online", "marketplace"]) {
  test(`${source} rejects a server-priced 0.10 EUR total before writing any reservation`, async () => {
    const fixture = checkoutFixture({ source });
    const result = await fixture.submit();
    assert.equal(result.ok, false);
    assert.equal(result.error, "errors.paymentAmountTooSmall");
    assert.equal(result.params.minimumAmount, 0.5);
    assert.equal(fixture.writes.length, 0);
    assert.equal(fixture.notifications.length, 0);
  });
}

test("a zero-total checkout in payment mode succeeds cleanly without starting Stripe", async () => {
  const fixture = checkoutFixture({ total: 0, mode: "payment" });
  const result = await fixture.submit();
  assert.equal(result.ok, true);
  assert.equal(result.paymentUrl, null);
  assert.equal(fixture.writes.length, 1);
  assert.equal(fixture.notifications.length, 1);
});

test("minimum permits checkout; session failure cancels without a request notification", async () => {
  const valid = checkoutFixture({ total: 0.5 });
  assert.equal((await valid.submit()).ok, true);
  const failed = checkoutFixture({ total: 1, paymentUrl: null });
  assert.equal((await failed.submit()).error, "errors.checkoutPaymentFailed");
  assert.equal(failed.cancellations.length, 1);
  assert.equal(failed.cancellations[0].input.storeId, "store");
  // The cancellation runs its fee effects after commit.
  assert.equal(failed.cancellations[0].runner, failed.runReservationEffects);
  assert.equal(failed.notifications.length, 0);
});

for (const options of [{ mode: "request" }, { source: "phone" }]) {
  test(`small requests do not require payment: ${JSON.stringify(options)}`, async () => {
    const fixture = checkoutFixture(options);
    const result = await fixture.submit();
    assert.equal(result.ok, true);
    assert.equal(result.paymentUrl, null);
    assert.equal(fixture.notifications.length, 1);
  });
}

test("a request's messages get the currency written on the reservation, not the store's", async () => {
  // The store is on euros now; the pending checkout this one reuses was written in francs.
  const fixture = checkoutFixture({ mode: "request", writtenCurrency: "CHF" });
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(fixture.notifications.length, 1);
  assert.equal(fixture.notifications[0].reservation.currency, "CHF");
});

for (const source of ["online", "marketplace", "phone"]) {
  test(`${source}: a closed card gate refuses the booking before anything is written`, async () => {
    const fixture = checkoutFixture({
      total: 10,
      source,
      gate: { accepts: false, reason: "payment_method_required" },
    });
    const result = await fixture.submit();
    assert.equal(result.ok, false);
    // Generic, with the store's contact: renters never see a billing reason.
    assert.equal(result.error, "errors.storeNotAcceptingReservations");
    assert.deepEqual(
      { ...result.params },
      {
        hasContact: "yes",
        contact: "+33 6 12 34 56 78 · shop@example.test",
      },
    );
    assert.deepEqual(fixture.gateChecks, [{ storeId: "store", surface: source }]);
    assert.equal(fixture.writes.length, 0);
    assert.equal(fixture.notifications.length, 0);
    assert.equal(fixture.cancellations.length, 0);
  });

  test(`${source}: a closed card gate of a store with no contact says so`, async () => {
    const fixture = checkoutFixture({
      total: 10,
      source,
      gate: { accepts: false, reason: "payment_method_required" },
      contact: { phone: null, email: null },
    });
    const result = await fixture.submit();
    assert.equal(result.error, "errors.storeNotAcceptingReservations");
    assert.deepEqual({ ...result.params }, { hasContact: "no", contact: "" });
    assert.equal(fixture.writes.length, 0);
  });

  test(`${source}: an open card gate changes nothing`, async () => {
    const fixture = checkoutFixture({ total: 10, source });
    assert.equal((await fixture.submit()).ok, true);
    assert.equal(fixture.gateChecks.length, 1);
    assert.equal(fixture.writes.length, 1);
  });
}

test("a Booking API hold sends its funnel event and nothing else", async () => {
  const fixture = checkoutFixture({
    total: 10,
    source: "marketplace",
    salesChannel: "marketplace",
  });
  const result = await fixture.submit();
  assert.equal(result.ok, true);
  assert.equal(result.idempotentReplay, false);
  assert.equal(result.paymentUrl, null);
  assert.equal(fixture.createdEvents.length, 1);
  assert.equal(fixture.createdEvents[0].customerId, "customer");
  assert.equal(fixture.createdEvents[0].reservation.source, "marketplace");
  assert.equal(fixture.createdEvents[0].reservation.salesChannel, "marketplace");
  // Still silent: no calendar, no ping, no message, no payment.
  assert.equal(fixture.postCreations.length, 0);
  assert.equal(fixture.notifications.length, 0);
});

test("a replayed Booking API hold sends no second event", async () => {
  const fixture = checkoutFixture({
    total: 10,
    source: "marketplace",
    salesChannel: "marketplace",
    replay: true,
  });
  const result = await fixture.submit();
  assert.equal(result.ok, true);
  assert.equal(result.idempotentReplay, true);
  assert.equal(fixture.createdEvents.length, 0);
  assert.equal(fixture.postCreations.length, 0);
});

test("the web checkout records the customer's signature once the booking is written, and only it", async () => {
  const online = checkoutFixture({ total: 10, mode: "request" });
  assert.equal((await online.submit()).ok, true);
  assert.deepEqual(online.signatures, [["store", "booking", "203.0.113.7"]]);
  // Another channel signs elsewhere; a replay was signed the first time.
  for (const options of [{ source: "marketplace" }, { source: "phone" }, { replay: true }]) {
    const fixture = checkoutFixture({ total: 10, mode: "request", ...options });
    assert.equal((await fixture.submit()).ok, true);
    assert.deepEqual(fixture.signatures, [], JSON.stringify(options));
  }
});

for (const salesChannel of ["marketplace", null]) {
  test(`a storefront checkout hands its creation effects the channel ${salesChannel}`, async () => {
    const fixture = checkoutFixture({ total: 10, mode: "request", salesChannel });
    assert.equal((await fixture.submit()).ok, true);
    assert.equal(fixture.createdEvents.length, 0);
    assert.equal(fixture.postCreations.length, 1);
    const { reservation, customer } = fixture.postCreations[0];
    assert.equal(reservation.source, "online");
    assert.equal(reservation.salesChannel, salesChannel);
    assert.equal(customer.id, "customer");
  });
}

const buildValuesSource = stripTypeScriptTypes(
  source.slice(
    source.indexOf("const buildReservationValues ="),
    source.indexOf("/** The `reservation_items` rows"),
  ),
);
const buildReservationValues = runInNewContext(`${buildValuesSource}; buildReservationValues`, {
  normalizeCurrency: (currency) => currency ?? "EUR",
  buildReservationBillingSnapshot: () => null,
  storeTimezone,
  lateFeeRuleOfBooking: ({ lateFees }, { source, salesChannel }) =>
    source === "marketplace" || salesChannel === "marketplace" ? null : lateFees,
});
const LATE_FEES = { method: "rental_rate", amount: null, graceMinutes: 60, cap: null };
const preparedForValues = {
  store: { id: "store", settings: { currency: "EUR", lateFees: LATE_FEES } },
  delivery: { hasAnyDelivery: false },
  insurance: { appliedOptIn: false, amount: 0 },
  promo: null,
  totals: { subtotal: 10, deposit: 0, total: 10, deliveryFee: 0, discount: 0 },
  window: { start: new Date(), end: new Date() },
};

test("the row keeps the request's source and writes its sales channel apart", () => {
  for (const [request, expected] of [
    // A storefront visit from reeent: still online, so no marketplace fee.
    [{ source: "online", salesChannel: "marketplace" }, ["online", "marketplace"]],
    [{ source: "online" }, ["online", null]],
    [{ source: "online", salesChannel: null }, ["online", null]],
    [{ source: "marketplace", salesChannel: "marketplace" }, ["marketplace", "marketplace"]],
    [{ source: "phone" }, ["phone", null]],
  ]) {
    const values = buildReservationValues(
      { ...request, customer: {}, items: [] },
      preparedForValues,
      "customer",
    );
    assert.deepEqual([values.source, values.salesChannel], expected, JSON.stringify(request));
    // The store's late fee rule is kept as it is at that moment, judged on the request's channel.
    assert.equal(
      values.lateFeeRule,
      request.salesChannel === "marketplace" ? null : LATE_FEES,
      JSON.stringify(request),
    );
  }
});

const writeSource = stripTypeScriptTypes(
  source.slice(
    source.indexOf("const writeReservation ="),
    source.indexOf("/**\n * Internal reservation pipeline"),
  ),
);

const writeFixture = ({ supersede, source: requestSource = "online" }) => {
  const events = [];
  const locks = [];
  const tx = { insert: () => ({ values: async () => {} }) };
  const write = runInNewContext(`${writeSource}; writeReservation`, {
    // The owner entry: one run, then its commit.
    runReservationTransaction: async (work) => {
      const result = await work(tx, {});
      events.push("commit");
      return result;
    },
    getBlockingReservationStatuses: () => [],
    shareStoreRow: async () => {
      locks.push("store row for share");
      return true;
    },
    lockMarketplaceBookability: async () => {
      locks.push("marketplace bookability");
      return true;
    },
    lockReservationProducts: async () => {
      locks.push("products");
      return new Map();
    },
    recheckDeliveryUnderLocks: async () => ({ ok: true }),
    deliveryEligibleSubtotal: () => 0,
    freeDeliverySubtotal,
    lockResumableCheckout: async (_tx, _owner, _storeId, resumable) => resumable,
    reserveInventory: async () => ({
      ok: true,
      inventory: { resolvedCombinationByLineKey: new Map() },
    }),
    openChoiceOf: () => null,
    toInventoryLine: (item) => item,
    bookedChoiceOf: () => ({ combinationKey: null, selectedAttributes: null }),
    upsertCustomer: async () => ({ id: "customer", email: "guest@example.test" }),
    saveCustomerFieldValues: async () => {},
    saveCustomerProfileValues: async () => {},
    saveCheckoutItemDetails: async () => {},
    matchPendingCheckoutItems: () => [],
    buildReservationValues: () => ({ status: "pending" }),
    buildReservationItemValues: () => [],
    isSamePendingCheckout: () => false,
    nanoid: () => "replacement",
    generateUniqueReservationNumber: async () => "TEST-2",
    insertReservation: async () => ({ effects: [] }),
    reservationItems: {},
    reservationActivity: {},
    toWholeSeconds: (date) => date,
    supersedePendingCheckout: async () => {
      events.push("supersede");
      return supersede();
    },
    runReservationEffects: async (effects) => {
      events.push(["run", [...effects]]);
    },
    expireCheckoutSessions: (_account, sessions) => {
      events.push(["expire", [...sessions].map((session) => session.sessionId)]);
    },
  });
  return {
    events,
    locks,
    submit: () =>
      write(
        {
          source: requestSource,
          items: [],
          customer: { email: "guest@example.test", firstName: "Test", lastName: "Guest" },
        },
        {
          store: { id: "store", settings: null, stripeAccountId: "acct" },
          delivery: { hasAnyDelivery: false },
          cart: { lines: [] },
          promo: null,
          window: {},
          insurance: { appliedOptIn: false, amount: 0 },
          advisorConversation: null,
          checkoutFields: {
            customerDefinitions: [],
            customerValues: {},
            profileValues: {},
            itemDetails: [],
          },
        },
        { id: "earlier", number: "TEST-1" },
      ),
  };
};

const VOID = { type: "legacy_fee.void", storeId: "store", reservationId: "earlier" };

test("a resubmitted cart runs the superseded checkout's void after commit", async () => {
  const fixture = writeFixture({
    supersede: () => ({
      sessions: [{ sessionId: "cs_earlier", stripeAccountId: "acct" }],
      effects: [VOID],
    }),
  });

  assert.equal((await fixture.submit()).ok, true);
  assert.deepEqual(fixture.events, [
    "supersede",
    "commit",
    ["run", [VOID]],
    ["expire", ["cs_earlier"]],
  ]);
});

test("a resubmitted cart that rolls back runs no effect", async () => {
  const fixture = writeFixture({
    supersede: () => {
      throw new Error("Could not supersede checkout earlier: unexpected_status");
    },
  });

  await assert.rejects(fixture.submit(), /unexpected_status/);
  assert.deepEqual(fixture.events, ["supersede"]);
});

test("every checkout takes the store row for share once, before its products", async () => {
  // `lockMarketplaceBookability` reads the marketplace status under that same
  // lock on the store row, so a marketplace booking takes no other.
  for (const [requestSource, storeLock] of [
    ["online", "store row for share"],
    ["phone", "store row for share"],
    ["marketplace", "marketplace bookability"],
  ]) {
    const fixture = writeFixture({
      source: requestSource,
      supersede: () => ({ sessions: [], effects: [] }),
    });

    assert.equal((await fixture.submit()).ok, true, requestSource);
    assert.deepEqual(fixture.locks, [storeLock, "products"], requestSource);
  }
});

const expireSource = stripTypeScriptTypes(
  source.slice(
    source.indexOf("/** A superseded checkout's Stripe session"),
    source.indexOf("const writeReservation ="),
  ),
);
const { checkoutSessionAccount } = createRequire(import.meta.url)("./checkout-session-account.ts");

test("a superseded session is expired on the account its payment names, even one the store left; one not expired is logged", async () => {
  const expireAsked = [];
  const warnings = [];
  let deferred = async () => {};
  const expireCheckoutSessions = runInNewContext(`${expireSource}; expireCheckoutSessions`, {
    runAfterResponse: (task) => {
      deferred = task;
    },
    checkoutSessionAccount,
    getStripe: () => ({
      checkout: {
        sessions: {
          expire: async (sessionId, { stripeAccount }) => {
            expireAsked.push([sessionId, stripeAccount]);
            if (sessionId === "cs_over") throw Object.assign(new Error("over"), { code: "gone" });
          },
        },
      },
    }),
    describeWebhookError: (error) => ({ error: { code: error.code } }),
    // Copied into this realm, to compare.
    log: { warn: (entry) => warnings.push(structuredClone(entry)) },
  });

  // The store moved from acct_a to acct_b since the sessions were created.
  expireCheckoutSessions("acct_b", [
    { sessionId: "cs_on_a", stripeAccountId: "acct_a" },
    { sessionId: "cs_unnamed", stripeAccountId: null },
    { sessionId: "cs_over", stripeAccountId: "acct_a" },
  ]);
  await deferred();
  assert.deepEqual(expireAsked, [
    ["cs_on_a", "acct_a"],
    ["cs_unnamed", "acct_b"],
    ["cs_over", "acct_a"],
  ]);
  assert.deepEqual(warnings, [
    {
      checkout: {
        event: "superseded_session_not_expired",
        sessionId: "cs_over",
        stripeAccountId: "acct_a",
        error: { code: "gone" },
      },
    },
  ]);

  // Disconnected since: a row that names no account cannot be reached.
  expireAsked.length = 0;
  warnings.length = 0;
  expireCheckoutSessions(null, [{ sessionId: "cs_unnamed", stripeAccountId: null }]);
  await deferred();
  assert.deepEqual(expireAsked, []);
  assert.deepEqual(warnings, [
    {
      checkout: {
        event: "superseded_session_not_expired",
        sessionId: "cs_unnamed",
        reason: "no_account",
      },
    },
  ]);
});
