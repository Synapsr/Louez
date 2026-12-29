import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";

// The emails that state an amount of a reservation state it in the reservation's
// currency, frozen when it was made, whatever the store's is when they go out
// (invariant M2). The transport and the email log are fakes: nothing leaves the
// machine and no database is read.

const SENT_KEY = "__louezSendTestEmails";
/** The stored reservation a sender reads what is left to pay from; none by default. */
const ROW_KEY = "__louezSendTestReservation";
const directory = mkdtempSync(join(tmpdir(), "louez-email-send-"));
const transportPath = join(directory, "email.cjs");
writeFileSync(
  transportPath,
  [
    "module.exports = {",
    "  isEmailConfigured: () => true,",
    "  sendEmail: async (options) => {",
    `    globalThis[${JSON.stringify(SENT_KEY)}].push(options.html);`,
    "    return { messageId: 'id' };",
    "  },",
    "};",
  ].join("\n"),
);
const databasePath = join(directory, "db.cjs");
writeFileSync(
  databasePath,
  [
    "module.exports = {",
    "  db: {",
    "    insert: () => ({ values: async () => {} }),",
    `    query: { reservations: { findFirst: async () => globalThis[${JSON.stringify(ROW_KEY)}] } },`,
    "  },",
    "  emailLogs: {},",
    "  reservations: {},",
    "};",
  ].join("\n"),
);
after(() => rmSync(directory, { recursive: true }));

const sent: string[] = [];
Reflect.set(globalThis, SENT_KEY, sent);

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    const parent = context.parentURL ?? "";
    // The logo helper imports "server-only", which throws outside Next.
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    if (specifier === "@louez/email" && parent.includes("email/client.ts")) {
      return { url: pathToFileURL(transportPath).href, shortCircuit: true };
    }
    if (
      specifier === "@louez/db" &&
      (parent.includes("email/send.ts") || parent.includes("email/read-payment-instructions.ts"))
    ) {
      return { url: pathToFileURL(databasePath).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

// The store has moved to dollars since the reservation was booked.
const store = {
  id: "store_send",
  name: "Harbour Bikes",
  email: "contact@bikes.test",
  settings: { currency: "USD", country: "US", timezone: "America/New_York" },
};
const customer = { firstName: "Lea", lastName: "Martin", email: "lea@example.test" };
const to = customer.email;
const locale = "en" as const;
const startDate = new Date("2031-05-01T08:00:00Z");
const endDate = new Date("2031-05-03T08:00:00Z");
const url = "https://bikes.example.test/reservation";
const items = [{ name: "Bike", quantity: 1, unitPrice: 120, totalPrice: 120 }];

describe("emails that state an amount", () => {
  let send: typeof import("./send");

  before(async () => {
    send = await import("./send");
  });

  beforeEach(() => {
    sent.length = 0;
  });

  /** Each sender, given a reservation of 120.00 with that currency of its own. */
  const senders = (currency: string | null) => {
    const reservation = { id: "res_send", number: "R-1001", currency };
    const base = { to, store, customer, locale };
    return {
      sendNewRequestLandlordEmail: () =>
        send.sendNewRequestLandlordEmail({
          ...base,
          reservation: { ...reservation, startDate, endDate, totalAmount: 120 },
          dashboardUrl: url,
        }),
      sendReservationConfirmationEmail: () =>
        send.sendReservationConfirmationEmail({
          ...base,
          reservation: {
            ...reservation,
            startDate,
            endDate,
            subtotalAmount: 120,
            depositAmount: 0,
            totalAmount: 120,
          },
          items,
          reservationUrl: url,
        }),
      sendRequestAcceptedEmail: () =>
        send.sendRequestAcceptedEmail({
          ...base,
          reservation: {
            ...reservation,
            startDate,
            endDate,
            subtotalAmount: 120,
            depositAmount: 0,
            totalAmount: 120,
          },
          items,
          reservationUrl: url,
          contractUrl: url,
        }),
      sendQuoteSentEmail: () =>
        send.sendQuoteSentEmail({
          ...base,
          reservation: {
            ...reservation,
            startDate,
            endDate,
            subtotalAmount: 120,
            depositAmount: 0,
            totalAmount: 120,
          },
          items,
          reservationUrl: url,
        }),
      sendPaymentRequestEmail: () =>
        send.sendPaymentRequestEmail({
          ...base,
          reservation,
          amount: 120,
          description: "Rental",
          paymentUrl: url,
        }),
      sendDepositAuthorizationRequestEmail: () =>
        send.sendDepositAuthorizationRequestEmail({
          ...base,
          reservation,
          depositAmount: 120,
          authorizationUrl: url,
        }),
      sendPaymentConfirmationEmail: () =>
        send.sendPaymentConfirmationEmail({
          ...base,
          reservation,
          paymentAmount: 120,
          paymentDate: startDate,
        }),
      sendPaymentFailedEmail: () =>
        send.sendPaymentFailedEmail({ ...base, reservation, paymentAmount: 120 }),
      sendReservationCompletedEmail: () =>
        send.sendReservationCompletedEmail({
          ...base,
          reservation: { ...reservation, startDate, endDate },
          depositAmount: 120,
          depositReturned: true,
        }),
      sendReminderPickupAdminEmail: () =>
        send.sendReminderPickupAdminEmail({
          ...base,
          reservation: { ...reservation, startDate, totalAmount: 120 },
          dashboardUrl: url,
        }),
      sendReminderReturnAdminEmail: () =>
        send.sendReminderReturnAdminEmail({
          ...base,
          reservation: { ...reservation, endDate, totalAmount: 120 },
          dashboardUrl: url,
        }),
      sendInstantAccessEmail: () =>
        send.sendInstantAccessEmail({
          ...base,
          reservation: { ...reservation, startDate, endDate, totalAmount: 120 },
          items,
          accessUrl: url,
          showPaymentCta: true,
        }),
    };
  };

  const htmlOf = async (sender: () => Promise<unknown>) => {
    sent.length = 0;
    await sender();
    assert.equal(sent.length, 1);
    return sent[0] ?? "";
  };

  for (const name of Object.keys(senders("EUR")) as Array<keyof ReturnType<typeof senders>>) {
    test(`${name}: the reservation's currency, not the store's of today`, async () => {
      const frozen = await htmlOf(senders("EUR")[name]);
      assert.match(frozen, /€\s?120\.00/, "booked in euros");
      assert.doesNotMatch(frozen, /\$\s?120\.00/, "booked in euros");

      // A reservation older than its own currency states the store's.
      const legacy = await htmlOf(senders(null)[name]);
      assert.match(legacy, /\$\s?120\.00/, "no currency of its own");
      assert.doesNotMatch(legacy, /€/, "no currency of its own");
    });
  }
});

describe("reservation emails state the delivery fee, the discount and where the equipment goes", () => {
  let send: typeof import("./send");

  before(async () => {
    send = await import("./send");
  });

  // 200.00 of lines, 20.00 off, 35.50 of delivery: 215.50 to pay, the deposit apart.
  const reservation = {
    id: "res_delivered",
    number: "R-2002",
    currency: "EUR",
    startDate,
    endDate,
    subtotalAmount: 200,
    discountAmount: 20,
    deliveryFee: 35.5,
    totalAmount: 215.5,
    depositAmount: 300,
    outboundMethod: "address",
    returnMethod: "address",
    deliveryAddress: "8 Quay Street",
    deliveryCity: "Portsmouth",
    deliveryPostalCode: "PO1 2AB",
  };
  const base = { to, store: { ...store, address: "1 Harbour Road, Southsea" }, customer, locale };

  const emails = {
    quote: () => send.sendQuoteSentEmail({ ...base, reservation, items, reservationUrl: url }),
    accepted: () =>
      send.sendRequestAcceptedEmail({
        ...base,
        reservation,
        items,
        reservationUrl: url,
        contractUrl: url,
      }),
    confirmed: () =>
      send.sendReservationConfirmationEmail({
        ...base,
        reservation,
        items,
        reservationUrl: url,
      }),
  };

  for (const [name, sender] of Object.entries(emails)) {
    test(`${name}: every amount the total adds up from, and the delivery address`, async () => {
      sent.length = 0;
      await sender();
      const html = (sent[0] ?? "").replace(/<!-- -->/g, "");
      const order = ["Subtotal", "Discount", "Delivery fee", "Total to pay", "Deposit"].map(
        (label) => html.indexOf(`>${label}<`),
      );
      assert.ok(
        order.every((index) => index >= 0),
        `${name}: every row is there`,
      );
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        order,
        `${name}: rows add up in order`,
      );
      for (const amount of ["€200.00", "-€20.00", "€35.50", "€215.50", "€300.00"]) {
        assert.ok(html.includes(amount), `${name}: ${amount}`);
      }
      assert.match(html, /Delivery and collection address/);
      assert.match(html, /8 Quay Street, PO1 2AB Portsmouth/);
      assert.doesNotMatch(html, /Pickup address/, `${name}: not the store's address`);
      assert.doesNotMatch(
        html,
        /Harbour Bikes<br\s*\/?>\s*8 Quay Street/,
        `${name}: no store name above the customer's address`,
      );
    });
  }
});

describe("an email that leaves something to pay says how, in the store's words", () => {
  let send: typeof import("./send");

  before(async () => {
    send = await import("./send");
  });
  after(() => Reflect.deleteProperty(globalThis, ROW_KEY));

  /** The reservation as stored when the email goes out: 120.00, less what was paid. */
  const stored = (paid: string | null, link: string | null = "https://paypal.me/harbour") => ({
    status: "confirmed",
    totalAmount: "120.00",
    currency: "GBP",
    payments: paid
      ? [{ type: "rental", status: "completed", method: "transfer", amount: paid }]
      : [],
    store: {
      settings: { paymentInstructions: { text: "Sort code 00-00-00\nOr cash at pickup", link } },
      stripeAccountId: null,
      stripeChargesEnabled: false,
      demoVertical: null,
    },
  });
  const reservation = {
    id: "res_instructions",
    number: "R-3003",
    currency: "GBP",
    startDate,
    endDate,
    subtotalAmount: 120,
    totalAmount: 120,
    depositAmount: 0,
  };
  const base = { to, store, customer, locale, reservation, items, reservationUrl: url };
  const htmlOf = async (row: unknown, sender: () => Promise<unknown>) => {
    Reflect.set(globalThis, ROW_KEY, row);
    sent.length = 0;
    await sender();
    return (sent[0] ?? "").replace(/<!-- -->/g, "");
  };
  const accepted = (paymentUrl?: string) => () =>
    send.sendRequestAcceptedEmail({ ...base, contractUrl: url, paymentUrl });
  const confirmed = () => send.sendReservationConfirmationEmail(base);

  for (const [name, sender] of Object.entries({ accepted: accepted(), confirmed })) {
    test(`${name}: what is left then, the text, the reference and the store's page`, async () => {
      const html = await htmlOf(stored("50.00"), sender);
      assert.match(html, /How to pay £70\.00/);
      assert.match(html, /Sort code 00-00-00\nOr cash at pickup/);
      assert.match(html, /Reference to give with your payment: R-3003/);
      assert.match(html, /href="https:\/\/paypal\.me\/harbour"/);
      assert.match(html, /Pay on paypal\.me/);

      const textAlone = await htmlOf(stored(null, null), sender);
      assert.match(textAlone, /How to pay £120\.00/);
      assert.doesNotMatch(textAlone, /Pay on/);
    });

    test(`${name}: nothing once it is paid`, async () => {
      assert.doesNotMatch(await htmlOf(stored("120.00"), sender), /How to pay/);
    });
  }

  test("accepted with a link to pay online: that link alone", async () => {
    const html = await htmlOf(stored(null), accepted("https://pay.louez.test/session"));
    assert.match(html, /https:\/\/pay\.louez\.test\/session/);
    assert.doesNotMatch(html, /How to pay/);
  });
});
