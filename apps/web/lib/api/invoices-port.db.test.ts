import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { apiErrorCode } from "@/lib/orpc/errors";

// The store's invoices, asked for from the dashboard: which payments get one,
// which invoice is sent again, and that another store's are not found. Issuing
// an invoice and the invoicing platform are replaced: what they were asked is noted.

const STORE = "ip_store_000000000001";
const OTHER_STORE = "ip_store_000000000002";
const RESERVATION = "ip_reservation_000001";

const invoiced: string[] = [];
const transmitted: string[] = [];
let polls = 0;
/** What the platform's statuses read ends with. */
let poll: () => Promise<void> = async () => {};
const failures: string[] = [];

mock.module("@/lib/invoicing/service", {
  namedExports: {
    tryGenerateInvoiceForPayment: async (paymentId: string) => {
      invoiced.push(paymentId);
      return { status: paymentId === "pay_refused" ? "skipped" : "generated" };
    },
  },
});
mock.module("@/lib/invoicing/superpdp-events", {
  namedExports: {
    pollSuperPdpInvoiceEvents: () => {
      polls += 1;
      return poll();
    },
  },
});
mock.module("@/lib/invoicing/superpdp-transmission", {
  namedExports: { tryTransmitInvoiceNow: async (id: string) => void transmitted.push(id) },
});
mock.module("@/lib/evlog", {
  namedExports: { log: { error: (_tag: string, message: string) => failures.push(message) } },
});

describe("the store's invoices (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let port: (typeof import("./invoices-port"))["invoicesPort"];

  before(async () => {
    database = await createTestDatabase("invoices_port");
    louezDb = await import("@louez/db");
    port = (await import("./invoices-port")).invoicesPort;
    const { db } = louezDb;
    await db.insert(louezDb.stores).values([
      { id: STORE, userId: "owner", name: "Invoices", slug: "invoices" },
      { id: OTHER_STORE, userId: "owner", name: "Other", slug: "invoices-other" },
    ]);
    await db.insert(louezDb.storeLegalProfiles).values(
      [STORE, OTHER_STORE].map((storeId) => ({
        storeId,
        legalName: "Louez Test",
        legalForm: "SAS",
        companyNumber: "123456789",
        registeredAddress: "1 rue du Port",
        registeredPostalCode: "29000",
        registeredCity: "Quimper",
        country: "FR",
        vatRegime: "vat_exemption" as const,
        invoicingEnabled: true,
      })),
    );
    await db.insert(louezDb.reservations).values({
      id: RESERVATION,
      storeId: STORE,
      customerId: "ip_customer_000000001",
      number: "IP-1",
      status: "completed",
      startDate: new Date("2030-06-01T09:00:00Z"),
      endDate: new Date("2030-06-02T09:00:00Z"),
      subtotalAmount: "30.00",
      depositAmount: "0.00",
      totalAmount: "30.00",
    });
    const payment = (id: string, day: number, extra: object = {}) => ({
      id,
      reservationId: RESERVATION,
      amount: "10.00",
      type: "rental" as const,
      method: "cash" as const,
      status: "completed" as const,
      paidAt: new Date(`2030-06-0${day}T10:00:00Z`),
      ...extra,
    });
    await db
      .insert(louezDb.payments)
      .values([
        payment("pay_second", 2),
        payment("pay_first", 1),
        payment("pay_refused", 3),
        payment("pay_invoiced", 1),
        payment("pay_pending", 1, { status: "pending" }),
        payment("pay_deposit", 1, { type: "deposit" }),
        payment("pay_refund", 1, { stripeRefundId: "re_1" }),
      ]);
    await db
      .insert(louezDb.invoicePayments)
      .values({ id: "ip_link_0000000000001", invoiceId: "ip_inv", paymentId: "pay_invoiced" });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(() => {
    invoiced.length = 0;
    transmitted.length = 0;
    failures.length = 0;
    polls = 0;
    poll = async () => {};
  });

  test("each paid payment without an invoice gets one, oldest first", async () => {
    const issued = await port.generateForReservation({
      storeId: STORE,
      reservationId: RESERVATION,
    });

    assert.deepEqual(invoiced, ["pay_first", "pay_second", "pay_refused"]);
    assert.deepEqual(issued, { generatedCount: 2 });
  });

  test("another store's reservation, or a store that issues none, gets nothing", async () => {
    const refused = (error: unknown) => apiErrorCode(error) === "INVOICING_DISABLED";
    await assert.rejects(
      port.generateForReservation({ storeId: OTHER_STORE, reservationId: RESERVATION }),
      refused,
    );

    const invoicing = (invoicingEnabled: boolean) =>
      louezDb.db
        .update(louezDb.storeLegalProfiles)
        .set({ invoicingEnabled })
        .where(eq(louezDb.storeLegalProfiles.storeId, STORE));
    await invoicing(false);
    await assert.rejects(
      port.generateForReservation({ storeId: STORE, reservationId: RESERVATION }),
      refused,
    );
    await invoicing(true);
    assert.deepEqual(invoiced, []);
  });

  test("another store's invoice is not found, and nothing is sent", async () => {
    await assert.rejects(
      port.recheckTransmission({ storeId: OTHER_STORE, invoiceId: "ip_invoice_unknown_01" }),
      (error: unknown) => apiErrorCode(error) === "INVOICE_NOT_FOUND",
    );
    assert.deepEqual(transmitted, []);
    assert.equal(polls, 0);
  });

  test("an invoice still to transmit is sent, and a failed read of the statuses hides nothing", async () => {
    const invoiceId = "ip_invoice_0000000001";
    const connection = await database.connect();
    try {
      await connection.query(
        `INSERT INTO invoices
           (id, store_id, reservation_id, customer_id, type, kind, number, issue_date, currency,
            seller_snapshot, buyer_snapshot, \`lines\`, vat_breakdown, total_excl_tax, total_tax,
            total_incl_tax, en16931_snapshot, document_id, processing_rule, transmission_status)
         VALUES (?, ?, ?, 'ip_customer_000000001', 'invoice', 'initial', 'F-1', '2030-06-02', 'EUR',
            '{}', '{}', '[]', '[]', '10.00', '0.00', '10.00', '{}', 'ip_document_000000001', 'b2c',
            'failed')`,
        [invoiceId, STORE, RESERVATION],
      );
    } finally {
      await connection.end();
    }
    poll = async () => {
      throw new Error("platform down");
    };

    const { transmissionStatus } = await port.recheckTransmission({ storeId: STORE, invoiceId });

    assert.equal(transmissionStatus, "failed");
    assert.deepEqual(transmitted, [invoiceId]);
    assert.equal(polls, 1);
    assert.deepEqual(failures, ["event poll during recheck failed: platform down"]);
  });
});
