import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { before, beforeEach, describe, test } from "node:test";

import type { ApiEffectPayloads, EffectSendContext } from "@louez/api/platform/effects";

import type { ReservationEffectDeps } from "./status-change-effects";

interface ResolveContext {
  parentURL?: string;
}
type NextResolve = (specifier: string, context: ResolveContext) => { url: string };

// The senders' modules import "server-only", which throws outside Next.
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") {
  throw new Error("This test requires node:module registerHooks");
}
registerHooks({
  resolve(specifier: string, context: ResolveContext, nextResolve: NextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "node:module" };
    return nextResolve(specifier, context);
  },
});

// The senders of a reservation's outbox rows, with fakes that note each call:
// each sends one channel of the frozen payload, checks its claim before the
// provider, and passes the strict sender's failure or skip through.

type CustomerMessage = ApiEffectPayloads["reservation.customerMessage"];

const store: CustomerMessage["store"] = {
  id: "store",
  name: "Kayaks",
  slug: "kayaks",
  email: "store@example.test",
  phone: null,
  address: null,
  logoUrl: null,
  darkLogoUrl: null,
  theme: null,
  settings: null,
  emailSettings: null,
  customerNotificationSettings: null,
  hasTerms: true,
};

const message = (overrides: Partial<CustomerMessage> = {}): CustomerMessage => ({
  channel: "email",
  notification: "customer_request_accepted",
  store,
  customer: {
    id: "cus",
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.test",
    phone: "+33600000001",
  },
  reservation: {
    id: "res",
    number: "2030-0001",
    startDate: "2030-06-01T09:00:00.000Z",
    endDate: "2030-06-03T09:00:00.000Z",
    totalAmount: "70.00",
    subtotalAmount: "20.00",
    depositAmount: "50.00",
    taxRate: null,
    subtotalExclTax: null,
    taxAmount: null,
    locale: "de",
  },
  items: [{ name: "Kayak", quantity: 1, unitPrice: "20.00", totalPrice: "20.00" }],
  rejectionReason: null,
  ...overrides,
});

describe("reservation effect senders", () => {
  let calls: Array<[string, unknown[]]> = [];
  let claimChecks = 0;
  let failWith: Error | null = null;
  let emailConfigured = true;
  let smsConfigured = true;
  /** The reservations whose `is_test` reads true when a row goes out. */
  let testReservations = new Set<string>();
  /** The reservations whose row is gone (purged) when a row goes out. */
  let goneReservations = new Set<string>();

  const context: EffectSendContext = {
    effectId: "effect_test",
    row: { storeId: "store", reservationId: null, customerId: null },
    signal: new AbortController().signal,
    throwIfAborted: () => {},
    assertClaim: async () => {
      claimChecks += 1;
    },
  };

  const deps: Partial<ReservationEffectDeps> = {
    isEmailConfigured: () => emailConfigured,
    isSmsConfigured: () => smsConfigured,
    loadStoreRouting: async (storeId: string) => {
      calls.push(["loadStoreRouting", [storeId]]);
      return {
        id: storeId,
        name: "Kayaks",
        email: "store@example.test",
        discordWebhookUrl: null,
        ownerPhone: null,
        notificationSettings: null,
        settings: null,
      };
    },
    createReservationInstantAccessUrl: async (params) => {
      calls.push(["createReservationInstantAccessUrl", [params]]);
      return "https://kayaks.example.test/contract";
    },
    sendCustomerNotificationChannel: async (event, ctx, channel, beforeSend, deliveryKey) => {
      await beforeSend();
      calls.push(["sendCustomerNotificationChannel", [event, ctx, channel, deliveryKey]]);
      if (failWith) throw failWith;
      return undefined;
    },
    sendStoreNotificationChannel: async (event, ctx, channel, beforeSend, deliveryKey) => {
      await beforeSend();
      calls.push(["sendStoreNotificationChannel", [event, ctx, channel, deliveryKey]]);
      return { skipped: "the store turned it off" };
    },
    sendPlatformReservationStatus: async (channel, kind, input, beforeSend) => {
      await beforeSend();
      calls.push(["sendPlatformReservationStatus", [channel, kind, input]]);
      return undefined;
    },
    captureReservationActionSucceededOrThrow: async (event) => {
      calls.push(["captureReservationActionSucceededOrThrow", [event]]);
    },
    readReservationIsTest: async (reservationId) => {
      calls.push(["readReservationIsTest", [reservationId]]);
      if (goneReservations.has(reservationId)) return null;
      return testReservations.has(reservationId);
    },
  };

  let senders: ReturnType<typeof import("./status-change-effects").createReservationEffectSenders>;

  before(async () => {
    const { createReservationEffectSenders } = await import("./status-change-effects");
    senders = createReservationEffectSenders(deps);
  });

  beforeEach(() => {
    calls = [];
    claimChecks = 0;
    failWith = null;
    emailConfigured = true;
    smsConfigured = true;
    testReservations = new Set();
    goneReservations = new Set();
  });

  const argsOf = (name: string) => calls.find(([called]) => called === name)?.[1] ?? [];

  test("an acceptance email sends the frozen message, with the contract link", async () => {
    await senders["reservation.customerMessage"](message(), context);
    const [event, ctx, channel] = argsOf("sendCustomerNotificationChannel") as [
      string,
      {
        contractUrl?: string;
        termsUrl: string | null;
        customer: { email: string };
        reservation: { locale?: string | null; startDate: Date };
        items: Array<{ name: string; totalPrice: number }>;
      },
      string,
    ];
    assert.equal(event, "customer_request_accepted");
    assert.equal(channel, "email");
    assert.equal(ctx.contractUrl, "https://kayaks.example.test/contract");
    assert.ok(ctx.termsUrl);
    assert.equal(ctx.reservation.locale, "de", "the language frozen with the message");
    assert.equal(ctx.reservation.startDate.toISOString(), "2030-06-01T09:00:00.000Z");
    // A row queued before the products' photos were frozen in it lists them without one.
    assert.deepEqual(ctx.items, [
      { name: "Kayak", quantity: 1, unitPrice: 20, totalPrice: 20, imageUrl: null },
    ]);
    assert.equal(claimChecks, 1, "the claim is checked before the provider");
  });

  test("an acceptance email states the delivery fee, the discount and the places frozen with it", async () => {
    const { reservation } = message();
    await senders["reservation.customerMessage"](
      message({
        reservation: {
          ...reservation,
          subtotalAmount: "390.00",
          discountAmount: "10.00",
          deliveryFee: "154.24",
          totalAmount: "534.24",
          taxRate: "20.00",
          subtotalExclTax: "445.20",
          taxAmount: "89.04",
          taxDisplayMode: "inclusive",
          outboundMethod: "address",
          returnMethod: "store",
          deliveryOption: "delivery",
          deliveryAddress: "5 rue des Goélands",
          deliveryCity: "Quimper",
          deliveryPostalCode: "29000",
          returnAddress: null,
          returnCity: null,
          returnPostalCode: null,
          pickupLocationSnapshot: null,
          returnLocationSnapshot: null,
        },
      }),
      context,
    );
    const [, ctx] = argsOf("sendCustomerNotificationChannel") as [
      string,
      { reservation: Record<string, unknown> },
    ];
    assert.deepEqual(
      {
        subtotalAmount: ctx.reservation.subtotalAmount,
        discountAmount: ctx.reservation.discountAmount,
        deliveryFee: ctx.reservation.deliveryFee,
        totalAmount: ctx.reservation.totalAmount,
        depositAmount: ctx.reservation.depositAmount,
        taxRate: ctx.reservation.taxRate,
        subtotalExclTax: ctx.reservation.subtotalExclTax,
        taxAmount: ctx.reservation.taxAmount,
        taxDisplayMode: ctx.reservation.taxDisplayMode,
        outboundMethod: ctx.reservation.outboundMethod,
        placesRecorded: ctx.reservation.placesRecorded,
        deliveryAddress: ctx.reservation.deliveryAddress,
        deliveryCity: ctx.reservation.deliveryCity,
        deliveryPostalCode: ctx.reservation.deliveryPostalCode,
      },
      {
        subtotalAmount: 390,
        discountAmount: 10,
        deliveryFee: 154.24,
        totalAmount: 534.24,
        depositAmount: 50,
        taxRate: 20,
        subtotalExclTax: 445.2,
        taxAmount: 89.04,
        taxDisplayMode: "inclusive",
        outboundMethod: "address",
        placesRecorded: true,
        deliveryAddress: "5 rue des Goélands",
        deliveryCity: "Quimper",
        deliveryPostalCode: "29000",
      },
    );
  });

  test("a row queued before the details still sends, with its total alone", async () => {
    await senders["reservation.customerMessage"](message(), context);
    const [, ctx] = argsOf("sendCustomerNotificationChannel") as [
      string,
      { reservation: Record<string, unknown> },
    ];
    assert.equal(ctx.reservation.totalAmount, 70);
    assert.equal(ctx.reservation.deliveryFee, null);
    assert.equal(ctx.reservation.discountAmount, null);
    assert.equal(ctx.reservation.outboundMethod, null);
    // It may have been a delivery: the e-mail names no place rather than the store's.
    assert.equal(ctx.reservation.placesRecorded, false);
  });

  test("a store pickup recorded with empty fields still names the store", async () => {
    const { reservation } = message();
    await senders["reservation.customerMessage"](
      message({ reservation: { ...reservation, outboundMethod: "store", returnMethod: "store" } }),
      context,
    );
    const [, ctx] = argsOf("sendCustomerNotificationChannel") as [
      string,
      { reservation: Record<string, unknown> },
    ];
    assert.equal(ctx.reservation.placesRecorded, true);
  });

  test("the message states the currency frozen with it; a row queued before the field still sends", async () => {
    const currencySent = async (reservation: CustomerMessage["reservation"]) => {
      calls = [];
      await senders["reservation.customerMessage"](message({ reservation }), context);
      const [, ctx] = argsOf("sendCustomerNotificationChannel") as [
        string,
        { reservation: { currency?: string | null } },
      ];
      return ctx.reservation.currency;
    };
    const { reservation } = message();

    assert.equal(await currencySent({ ...reservation, currency: "EUR" }), "EUR");
    // Older than its own currency, or queued before the payload carried one: the
    // message goes out and states the store's.
    assert.equal(await currencySent({ ...reservation, currency: null }), null);
    assert.equal(await currencySent(reservation), undefined);
  });

  test("without an e-mail service, an e-mail is given up at once and nothing is minted; an SMS still goes", async () => {
    emailConfigured = false;
    for (const notification of [
      "customer_request_accepted",
      "customer_request_rejected",
      "customer_reservation_cancelled",
    ] as const) {
      assert.deepEqual(
        await senders["reservation.customerMessage"](message({ notification }), context),
        { abandoned: "email_not_configured: no e-mail service is set up" },
      );
    }
    assert.deepEqual(calls, [], "no link minted, no provider called");
    assert.equal(claimChecks, 0);

    await senders["reservation.customerMessage"](message({ channel: "sms" }), context);
    assert.equal(argsOf("sendCustomerNotificationChannel")[2], "sms");
  });

  test("without an SMS provider, an SMS is given up at once; an e-mail still goes", async () => {
    smsConfigured = false;
    assert.deepEqual(
      await senders["reservation.customerMessage"](message({ channel: "sms" }), context),
      { abandoned: "sms_not_configured: no SMS service is set up" },
    );
    assert.deepEqual(calls, [], "no provider called");
    assert.equal(claimChecks, 0);

    await senders["reservation.customerMessage"](message(), context);
    assert.equal(argsOf("sendCustomerNotificationChannel")[2], "email");
  });

  test("an SMS sends its own channel, without a contract link", async () => {
    await senders["reservation.customerMessage"](message({ channel: "sms" }), context);
    assert.equal(argsOf("sendCustomerNotificationChannel")[2], "sms");
    assert.deepEqual(argsOf("createReservationInstantAccessUrl"), []);
  });

  test("a rejection sends its reason, and a failure reaches the outbox", async () => {
    await senders["reservation.customerMessage"](
      message({ notification: "customer_request_rejected", rejectionReason: "Fully booked" }),
      context,
    );
    const [event, ctx] = argsOf("sendCustomerNotificationChannel") as [string, { reason?: string }];
    assert.equal(event, "customer_request_rejected");
    assert.equal(ctx.reason, "Fully booked");

    failWith = new Error("smtp down");
    await assert.rejects(senders["reservation.customerMessage"](message(), context), /smtp down/);
  });

  test("a store's cancellation sends the cancellation message, with its items, never a contract", async () => {
    for (const channel of ["email", "sms"] as const) {
      calls = [];
      await senders["reservation.customerMessage"](
        message({ notification: "customer_reservation_cancelled", channel }),
        context,
      );
      const [event, ctx, sentOn, deliveryKey] = argsOf("sendCustomerNotificationChannel") as [
        string,
        {
          contractUrl?: string;
          storefrontUrl?: string;
          reason?: string;
          reservation: { number: string; locale?: string | null };
          items: Array<{ name: string; quantity: number }>;
        },
        string,
        string,
      ];
      assert.equal(event, "customer_reservation_cancelled");
      assert.equal(deliveryKey, "effect_test", "keyed by its outbox row, across retries");
      assert.equal(sentOn, channel);
      assert.equal(ctx.reservation.number, "2030-0001");
      assert.equal(ctx.reservation.locale, "de");
      assert.deepEqual(
        ctx.items.map((item) => [item.name, item.quantity]),
        [["Kayak", 1]],
      );
      assert.ok(ctx.storefrontUrl, "the online store, to book again");
      assert.equal(ctx.contractUrl, undefined);
      assert.equal(ctx.reason, undefined);
      assert.deepEqual(argsOf("createReservationInstantAccessUrl"), []);
    }
  });

  test("the store's notification reads its routing when it goes out, and passes a skip", async () => {
    const outcome = await senders["reservation.storeNotification"](
      {
        channel: "discord",
        event: "reservation_cancelled",
        actor: "store",
        storeId: "store",
        reservation: {
          id: "res",
          number: "2030-0001",
          startDate: "2030-06-01T09:00:00.000Z",
          endDate: "2030-06-03T09:00:00.000Z",
          totalAmount: "70.00",
          currency: "GBP",
        },
        customer: {
          firstName: "Ada",
          lastName: "Lovelace",
          email: "ada@example.test",
          phone: null,
        },
      },
      context,
    );
    assert.deepEqual(argsOf("loadStoreRouting"), ["store"]);
    assert.deepEqual(argsOf("sendStoreNotificationChannel").slice(0, 1), ["reservation_cancelled"]);
    assert.equal(argsOf("sendStoreNotificationChannel")[2], "discord");
    assert.equal(argsOf("sendStoreNotificationChannel")[3], "effect_test", "keyed by its row");
    // The store's own change, in the reservation's currency: the dispatcher emails no one
    // for it, and prices it as the customer paid.
    const ctx = argsOf("sendStoreNotificationChannel")[1] as {
      actor: string;
      reservation: { currency?: string | null; totalAmount: number };
    };
    assert.equal(ctx.actor, "store");
    assert.equal(ctx.reservation.currency, "GBP");
    assert.equal(ctx.reservation.totalAmount, 70);
    assert.deepEqual(outcome, { skipped: "the store turned it off" });
  });

  test("the platform's notification reads whether its reservation is a test when it goes out", async () => {
    const payload = {
      channel: "discord" as const,
      kind: "confirmed" as const,
      store: { id: "store", name: "Kayaks", slug: "kayaks" },
      number: "2030-0001",
      totalAmount: "70.00",
      currency: "EUR",
    };
    const rowOf = (reservationId: string): EffectSendContext => ({
      ...context,
      row: { storeId: "store", reservationId, customerId: null },
    });
    const sentFlags = () =>
      calls
        .filter(([name]) => name === "sendPlatformReservationStatus")
        .map(([, args]) => (args[2] as { isTest?: boolean }).isTest);

    // The payload carries no flag: the reservation's own, read now, counts.
    testReservations = new Set(["res_test"]);
    await senders["reservation.platformNotification"](payload, rowOf("res_test"));
    await senders["reservation.platformNotification"](payload, rowOf("res_real"));
    assert.deepEqual(sentFlags(), [true, false]);
    assert.deepEqual(
      calls.filter(([name]) => name === "readReservationIsTest").map(([, args]) => args[0]),
      ["res_test", "res_real"],
    );
    assert.equal(claimChecks, 2);
  });

  test("the platform's notification of a reservation gone since is skipped, never sent untagged", async () => {
    goneReservations = new Set(["res_purged"]);
    const outcome = await senders["reservation.platformNotification"](
      {
        channel: "discord",
        kind: "cancelled",
        store: { id: "store", name: "Kayaks", slug: "kayaks" },
        number: "2030-0001",
        totalAmount: "70.00",
        currency: "EUR",
      },
      { ...context, row: { storeId: "store", reservationId: "res_purged", customerId: null } },
    );
    assert.deepEqual(outcome, { skipped: "reservation_gone: the reservation is gone" });
    assert.deepEqual(argsOf("sendPlatformReservationStatus"), []);
    assert.equal(claimChecks, 0, "nothing claimed for a row that sends nothing");
  });

  test("the platform's notification and the analytics event", async () => {
    await senders["reservation.platformNotification"](
      {
        channel: "fromhello",
        kind: "completed",
        store: { id: "store", name: "Kayaks", slug: "kayaks" },
        number: "2030-0001",
        totalAmount: "70.00",
        currency: "EUR",
      },
      context,
    );
    assert.deepEqual(argsOf("sendPlatformReservationStatus"), [
      "fromhello",
      "completed",
      {
        store: { id: "store", name: "Kayaks", slug: "kayaks" },
        number: "2030-0001",
        totalAmount: 70,
        currency: "EUR",
        isTest: false,
      },
    ]);
    // A row of no reservation reads no flag.
    assert.deepEqual(argsOf("readReservationIsTest"), []);

    await senders["reservation.statusAnalytics"](
      {
        eventUuid: "0190f3f0-5b6e-7c3a-9d2e-1a2b3c4d5e6f",
        occurredAt: "2026-11-08T10:00:00.000Z",
        ownerUserId: "owner",
        storeId: "store",
        reservationId: "res",
        from: "confirmed",
        to: "cancelled",
        transport: "mcp",
        warningCount: 0,
      },
      context,
    );
    const [analytics] = argsOf("captureReservationActionSucceededOrThrow") as [
      { action: string; properties: Record<string, unknown>; identity: unknown },
    ];
    assert.equal(analytics.action, "cancel_reservation");
    // The row's event id and time, the same on every retry.
    assert.deepEqual(analytics.identity, {
      eventUuid: "0190f3f0-5b6e-7c3a-9d2e-1a2b3c4d5e6f",
      occurredAt: "2026-11-08T10:00:00.000Z",
    });
    assert.deepEqual(analytics.properties, {
      status_before: "confirmed",
      status_after: "cancelled",
      actor: "mcp",
      surface: "mcp",
    });
  });
});
