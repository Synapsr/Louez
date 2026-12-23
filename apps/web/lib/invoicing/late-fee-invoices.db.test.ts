import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { asc, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The invoices of late fees, from the real generator on a migrated database: a
// line of their own at the late items' rates, once per payment, never twice with
// the capture they were taken in, and credited when that payment is refunded.
// Only the PDF's rendering is replaced.

interface ResolveContext {
  parentURL?: string;
}
type NextResolve = (specifier: string, context: ResolveContext) => { url: string };

const PDF_STUB = new URL("./refund-credit-note-race.stubs.mjs", import.meta.url).href;
const STUBS: Record<string, string> = {
  // The invoice PDF imports "server-only", which throws outside Next.
  "server-only": "node:module",
  "@react-pdf/renderer": PDF_STUB,
  "@/lib/pdf/invoice": PDF_STUB,
  "@/lib/pdf/generate": PDF_STUB,
};
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") {
  throw new Error("This test requires node:module registerHooks");
}
registerHooks({
  resolve(specifier: string, context: ResolveContext, nextResolve: NextResolve) {
    const stub = STUBS[specifier];
    if (stub) return { shortCircuit: true, url: stub };
    return nextResolve(specifier, context);
  },
});

const STORE = "store_late_invoice";
const CUSTOMER = "customer_late_invoic";

describe("the invoices of late fees (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let service: typeof import("./service");
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${++counter}`;

  before(async () => {
    database = await createTestDatabase("late_fee_invoices");
    louezDb = await import("@louez/db");
    service = await import("./service");
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: "owner",
      name: "Late invoices",
      slug: "late-invoices",
      settings: {
        currency: "EUR",
        country: "FR",
        timezone: "Europe/Paris",
        tax: { enabled: true, defaultRate: 20, displayMode: "inclusive" },
      } as never,
    });
    await louezDb.db.insert(louezDb.storeLegalProfiles).values({
      id: "legal_late_invoice",
      storeId: STORE,
      legalName: "Late SAS",
      legalForm: "SAS",
      companyNumber: "123456789",
      registeredAddress: "1 rue de la Paix",
      registeredPostalCode: "75002",
      registeredCity: "Paris",
      country: "FR",
      invoicingEnabled: true,
    } as never);
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "customer@example.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** A returned rental whose late returns charged these amounts, at these rates. */
  async function lateReservation(fees: Array<[amount: string, taxRate: string | null]>) {
    const id = nextId("res_late");
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id,
      status: "completed",
      startDate: new Date("2026-10-01T09:00:00Z"),
      endDate: new Date("2026-10-03T09:00:00Z"),
      subtotalAmount: "100.00",
      depositAmount: "100.00",
      totalAmount: "100.00",
      currency: "EUR",
    });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: nextId("item"),
      reservationId: id,
      quantity: 1,
      unitPrice: "100.00",
      depositPerUnit: "0.00",
      totalPrice: "100.00",
      productSnapshot: { name: "Bike", description: null, images: [] },
    } as never);
    for (const [amount, taxRate] of fees) {
      await louezDb.db.insert(louezDb.reservationLateFees).values({
        storeId: STORE,
        reservationId: id,
        taxRate,
        dueAt: new Date("2026-10-03T09:00:00Z"),
        returnedAt: new Date("2026-10-04T09:00:00Z"),
        computedAmount: amount,
        amount,
      });
    }
    return id;
  }

  async function pay(
    reservationId: string,
    values: Pick<typeof louezDb.payments.$inferInsert, "type" | "amount"> &
      Partial<typeof louezDb.payments.$inferInsert>,
  ) {
    const id = nextId("pay_late");
    await louezDb.db.insert(louezDb.payments).values({
      id,
      reservationId,
      method: "cash",
      status: "completed",
      currency: "EUR",
      paidAt: new Date(Date.UTC(2026, 9, 5, 9, counter)),
      ...values,
    });
    return id;
  }

  const invoicesOf = async (reservationId: string) => {
    const i = louezDb.invoices;
    const rows = await louezDb.db
      .select({ type: i.type, total: i.totalInclTax, lines: i.lines })
      .from(i)
      .where(eq(i.reservationId, reservationId))
      .orderBy(asc(i.createdAt), asc(i.number));
    return rows.map(({ lines, ...row }) => ({
      ...row,
      lines: lines.map((line) => [line.description, line.taxRate, line.totalInclTax]),
    }));
  };

  test("a payment of late fees has its own invoice, a line per rate, and only one", async () => {
    const id = await lateReservation([
      ["30.00", "20.00"],
      ["10.00", "5.50"],
    ]);
    const paid = await pay(id, { type: "late_fee", amount: "40.00" });
    assert.equal((await service.generateInvoiceForPayment(paid)).status, "generated");
    assert.equal((await service.generateInvoiceForPayment(paid)).status, "skipped");
    const invoices = await invoicesOf(id);
    assert.equal(invoices.length, 1);
    assert.equal(invoices[0]?.total, "40.00");
    assert.deepEqual(
      invoices[0]?.lines.map(([label, rate, total]) => [label, Number(rate), total]),
      [
        ["Frais de retard", 5.5, "10.00"],
        ["Frais de retard", 20, "30.00"],
      ],
    );
  });

  test("taken with a capture, the late fees and the damages are each billed once, whichever comes first", async () => {
    for (const lateFeeFirst of [true, false]) {
      const id = await lateReservation([["20.00", "20.00"]]);
      const capture = await pay(id, {
        type: "deposit_capture",
        method: "stripe",
        amount: "50.00",
        stripePaymentIntentId: nextId("pi"),
      });
      const fee = await pay(id, {
        type: "late_fee",
        method: "other",
        amount: "20.00",
        retainedFromPaymentId: capture,
      });
      for (const paymentId of lateFeeFirst ? [fee, capture] : [capture, fee]) {
        assert.equal((await service.generateInvoiceForPayment(paymentId)).status, "generated");
      }
      const totals = (await invoicesOf(id)).map((invoice) => invoice.total).sort();
      assert.deepEqual(totals, ["20.00", "30.00"]);
    }
  });

  test("a capture for late fees alone is billed as late fees, not as damages too", async () => {
    const id = await lateReservation([["20.00", "20.00"]]);
    const capture = await pay(id, {
      type: "deposit_capture",
      method: "stripe",
      amount: "20.00",
      stripePaymentIntentId: nextId("pi"),
    });
    const fee = await pay(id, {
      type: "late_fee",
      method: "other",
      amount: "20.00",
      retainedFromPaymentId: capture,
    });
    assert.equal((await service.generateInvoiceForPayment(capture)).status, "skipped");
    assert.equal((await service.generateInvoiceForPayment(fee)).status, "generated");
    assert.deepEqual(
      (await invoicesOf(id)).map((invoice) => [invoice.total, invoice.lines[0]?.[0]]),
      [["20.00", "Frais de retard"]],
    );
  });

  test("a late fee refunded has its credit note, on that invoice", async () => {
    const id = await lateReservation([["30.00", "20.00"]]);
    const paid = await pay(id, { type: "late_fee", amount: "30.00" });
    assert.equal((await service.generateInvoiceForPayment(paid)).status, "generated");
    const refund = await pay(id, { type: "rental", amount: "12.00", refundOfPaymentId: paid });
    const note = await service.generateCreditNoteForRefund(
      { originalPaymentId: paid, refundPaymentId: refund },
      "12.00",
    );
    assert.equal(note.status, "generated", JSON.stringify(note));
    const written = await invoicesOf(id);
    assert.equal(written.length, 2);
    for (const [type, total] of [
      ["invoice", 30],
      ["credit_note", 12],
    ] as const) {
      const invoice = written.find((candidate) => candidate.type === type);
      assert.equal(Math.abs(Number(invoice?.total)), total, type);
    }
  });
});
