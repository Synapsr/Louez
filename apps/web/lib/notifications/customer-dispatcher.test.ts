import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { beforeEach, describe, mock, test } from "node:test";

import type { CustomerNotificationEventType } from "@louez/types";

import { resolveFormatLocale } from "@/lib/i18n/format-locale";

// A customer e-mail about a reservation's amounts (the quote, the accepted
// request or quote, the confirmation) is handed the whole reservation the
// caller read: its discount, its delivery fee, its tax mode and where each
// leg happens, so the e-mail's totals add up and it names the right place.
// The e-mail senders are fakes that note what they were given.

// The senders' modules import "server-only", which throws outside Next.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});

type SentParams = { reservation: Record<string, unknown>; partialReturn?: unknown; logId?: string };
const sent: Array<{ name: string; params: SentParams }> = [];
const recorder = (name: string) => async (params: SentParams) => {
  sent.push({ name, params });
  return { success: true };
};
mock.module("@/lib/email/send", {
  namedExports: Object.fromEntries(
    [
      "sendRequestReceivedEmail",
      "sendRequestAcceptedEmail",
      "sendRequestRejectedEmail",
      "sendReservationConfirmationEmail",
      "sendReservationCancelledEmail",
      "sendReminderPickupEmail",
      "sendReminderReturnEmail",
      "sendPaymentRequestEmail",
      "sendDepositAuthorizationRequestEmail",
      "sendQuoteSentEmail",
      "sendPartialReturnEmail",
    ].map((name) => [name, recorder(name)]),
  ),
});
mock.module("@/lib/sms/client", {
  namedExports: { isSmsConfigured: () => false, sendSms: async () => ({ success: false }) },
});
mock.module("@/lib/plan-limits", {
  namedExports: { getSmsQuotaStatus: async () => ({ allowed: false }) },
});
mock.module("@/lib/notifications/customer-reminder-preferences", {
  namedExports: { getCustomerReminderPreferences: async () => null },
});
mock.module("@/lib/i18n/configured-format-locale", {
  namedExports: { getConfiguredFormatLocale: (locale?: string) => resolveFormatLocale(locale) },
});
mock.module("@/lib/evlog", {
  namedExports: { log: { warn: () => {}, error: () => {}, info: () => {} } },
});

// 390.00 of lines, 10.00 off, 154.24 of delivery: 534.24, tax included.
const reservation = {
  id: "res_delivered",
  number: "2030-0042",
  startDate: new Date("2030-06-01T09:00:00Z"),
  endDate: new Date("2030-06-03T17:00:00Z"),
  subtotalAmount: 390,
  discountAmount: 10,
  deliveryFee: 154.24,
  totalAmount: 534.24,
  depositAmount: 500,
  taxRate: 20,
  subtotalExclTax: 445.2,
  taxAmount: 89.04,
  taxDisplayMode: "inclusive" as const,
  outboundMethod: "address",
  returnMethod: "address",
  deliveryAddress: "5 rue des Goélands",
  deliveryCity: "Quimper",
  deliveryPostalCode: "29000",
  returnAddress: "5 rue des Goélands",
  returnCity: "Quimper",
  returnPostalCode: "29000",
  pickupLocationSnapshot: null,
  returnLocationSnapshot: null,
  locale: "fr",
  currency: "EUR",
};

const context = {
  store: {
    id: "store_dispatch",
    name: "Kayaks",
    email: "store@example.test",
    address: "1 quai du Port, 29200 Brest",
    settings: { country: "FR", currency: "EUR" },
  },
  customer: {
    id: "cus_dispatch",
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.test",
    phone: null,
  },
  reservation,
  items: [{ name: "Sea kayak", quantity: 2, unitPrice: 195, totalPrice: 390 }],
  reservationUrl: "https://kayaks.example.test/account/reservations/res_delivered",
  contractUrl: "https://kayaks.example.test/contract",
};

const EMAILS: Array<[CustomerNotificationEventType, string]> = [
  ["customer_quote_sent", "sendQuoteSentEmail"],
  ["customer_request_accepted", "sendRequestAcceptedEmail"],
  ["customer_quote_accepted", "sendRequestAcceptedEmail"],
  ["customer_reservation_confirmed", "sendReservationConfirmationEmail"],
];

describe("customer e-mails about a reservation's amounts", () => {
  let dispatcher: typeof import("@/lib/notifications/customer-dispatcher");

  beforeEach(async () => {
    dispatcher ??= await import("@/lib/notifications/customer-dispatcher");
    sent.length = 0;
  });

  for (const [event, sender] of EMAILS) {
    test(`${event} hands the delivery fee, the discount and the places to the e-mail`, async () => {
      await dispatcher.sendCustomerNotificationChannel(event, context, "email", async () => {});
      assert.equal(sent.length, 1);
      assert.equal(sent[0].name, sender);
      const { locale: _locale, ...details } = reservation;
      for (const [key, value] of Object.entries(details)) {
        assert.deepEqual(sent[0].params.reservation[key], value, `${event}: ${key}`);
      }
    });
  }
});

describe("a partial return's receipt", () => {
  let dispatcher: typeof import("@/lib/notifications/customer-dispatcher");
  const partialReturn = {
    returnedAt: new Date("2030-06-02T10:00:00Z"),
    returned: [{ name: "Sea kayak", quantity: 1, units: ["K-01"] }],
    stillOut: [{ name: "Sea kayak", quantity: 1 }],
    endDate: reservation.endDate,
    depositHeld: true,
  };

  beforeEach(async () => {
    dispatcher ??= await import("@/lib/notifications/customer-dispatcher");
    sent.length = 0;
  });

  test("goes by e-mail with what came back and what is still out, keyed on its delivery", async () => {
    await dispatcher.sendCustomerNotificationChannel(
      "customer_partial_return",
      { ...context, partialReturn },
      "email",
      async () => {},
      "effect_partial_return",
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0].name, "sendPartialReturnEmail");
    assert.deepEqual(sent[0].params.partialReturn, partialReturn);
    assert.equal(sent[0].params.logId, "effect_partial_return");
  });

  test("is never sent without its details, and never by SMS", async () => {
    await assert.rejects(
      dispatcher.sendCustomerNotificationChannel(
        "customer_partial_return",
        context,
        "email",
        async () => {},
      ),
    );
    assert.equal(
      dispatcher.shouldSendCustomerNotification("customer_partial_return", null, "sms"),
      false,
    );
    assert.equal(sent.length, 0);
  });
});
