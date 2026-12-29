import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { eq, sql } from "drizzle-orm";

import type { ApiEffectSenders } from "@louez/api/platform/effects";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// What a refund still owes, as the store's inbox shows it, on a migrated database: a
// refund of an online payment Stripe has not confirmed a day after it was asked
// (`refund_unconfirmed`), every refund Stripe reported failed, with the credit note
// issued for it, which Louez cannot undo by itself (`refund_undone`), and a refund's credit
// note the outbox gave up on (`credit_note_not_issued`), which the cron arms again
// once a day until it is issued.

// The API's modules import these shared packages by name; loaded through require.
for (const name of [
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
  "@louez/types",
]) {
  mock.module(name, { namedExports: createRequire(import.meta.url)(name) });
}

// The credit note's document is not drawn here: the sender is given its issuer.
mock.module("@/lib/invoicing/refund-credit-note", {
  namedExports: {
    issueRefundCreditNote: async () => {
      throw new Error("no credit note is issued in this suite");
    },
  },
});

const STORE = "store_refund_inbox";

describe("refunds in the inbox (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let inbox: typeof import("@louez/api/services/inbox");
  let outbox: typeof import("@louez/api/platform/effects");
  let testUrls: typeof import("@louez/api/platform/test-urls");
  let counter = 0;

  before(async () => {
    database = await createTestDatabase("refund_inbox");
    louezDb = await import("@louez/db");
    inbox = await import("@louez/api/services/inbox");
    outbox = await import("@louez/api/platform/effects");
    testUrls = await import("@louez/api/platform/test-urls");
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: "owner",
      name: "Refund inbox",
      slug: "refund-inbox",
      stripeAccountId: "acct_refund_inbox",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  async function items(type: string) {
    const [store] = await louezDb.db
      .select()
      .from(louezDb.stores)
      .where(eq(louezDb.stores.id, STORE));
    assert.ok(store);
    const { items: all } = await inbox.listInbox(
      {
        store,
        urls: testUrls.createTestUrls(),
        hostedBy: null,
        reads: { reservations: true, payments: true },
        operationsOf: null,
      },
      {},
    );
    return all.filter((item) => item.type === type);
  }

  /** A reservation with a Stripe payment of 100.00. */
  async function paid() {
    const n = ++counter;
    const reservationId = `res_inbox_${n}`;
    const paymentId = `pay_inbox_${n}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id: reservationId,
      storeId: STORE,
      customerId: "customer",
      number: `R-${n}`,
      status: "confirmed",
      startDate: new Date("2026-10-01T09:00:00Z"),
      endDate: new Date("2026-10-03T09:00:00Z"),
      subtotalAmount: "100.00",
      depositAmount: "0.00",
      totalAmount: "100.00",
      currency: "EUR",
    });
    await louezDb.db.insert(louezDb.payments).values({
      id: paymentId,
      reservationId,
      amount: "100.00",
      type: "rental",
      method: "stripe",
      status: "completed",
      stripePaymentIntentId: `pi_inbox_${n}`,
      stripeChargeId: `ch_inbox_${n}`,
      currency: "EUR",
      grossMinor: 10_000,
    });
    return { reservationId, paymentId, n };
  }

  test("a refund operation still open a day after it was asked is shown until it is settled", async () => {
    const { reservationId, paymentId, n } = await paid();
    const operation = (status: "requested" | "unresolved", hours: number, id: string) =>
      louezDb.db.insert(louezDb.paymentRefundOperations).values({
        id,
        storeId: STORE,
        reservationId,
        paymentId,
        stripeAccountId: "acct_refund_inbox",
        stripeChargeId: `ch_inbox_${n}`,
        amountMinor: 3_000,
        currency: "EUR",
        refundType: "rental",
        reason: "requested_by_customer",
        status,
        createdAt: sql`NOW() - INTERVAL ${hours * 60} MINUTE`,
      });
    await operation("unresolved", 25, `op_old_${n}`);
    await operation("requested", 2, `op_new_${n}`);

    const shown = await items("refund_unconfirmed");
    assert.deepEqual(
      shown.map((item) => item.details?.operationId),
      [`op_old_${n}`],
    );
    assert.equal(shown[0]?.details?.amount, "30.00");

    await louezDb.db
      .update(louezDb.paymentRefundOperations)
      .set({ status: "succeeded" })
      .where(eq(louezDb.paymentRefundOperations.id, `op_old_${n}`));
    assert.deepEqual(await items("refund_unconfirmed"), []);
  });

  test("every failed refund is shown, with the credit note to correct and what Stripe listed after", async () => {
    const { reservationId, paymentId, n } = await paid();
    const refundRow = (id: string, status: "failed" | "completed") =>
      louezDb.db.insert(louezDb.payments).values({
        id,
        reservationId,
        amount: "60.00",
        type: "rental",
        method: "stripe",
        status,
        stripeRefundId: `re_${id}`,
        refundOfPaymentId: paymentId,
        currency: "EUR",
        grossMinor: 6_000,
        // As the writer marks it, on the app's clock.
        updatedAt: new Date(Date.now() - 60_000),
      });
    await refundRow(`ref_noted_${n}`, "failed");
    await refundRow(`ref_listed_${n}`, "failed");
    await refundRow(`ref_plain_${n}`, "failed");
    await refundRow(`ref_live_${n}`, "completed");
    // A credit note issued for the first, as invoicing links one.
    await louezDb.db.insert(louezDb.invoices).values({
      id: `inv_${n}`,
      storeId: STORE,
      reservationId,
      customerId: "customer",
      type: "credit_note",
      kind: "credit_note",
      number: `AV-${n}`,
      issueDate: "2026-10-02",
      currency: "EUR",
      sellerSnapshot: {} as never,
      buyerSnapshot: {} as never,
      lines: [],
      vatBreakdown: [],
      totalExclTax: "-50.00",
      totalTax: "-10.00",
      totalInclTax: "-60.00",
      en16931Snapshot: {} as never,
      documentId: `doc_${n}`,
      processingRule: "b2c",
    });
    for (const refundId of [`ref_noted_${n}`, `ref_live_${n}`]) {
      await louezDb.db.insert(louezDb.invoicePayments).values({
        id: `ip_${refundId}`,
        invoiceId: `inv_${n}`,
        paymentId: refundId,
      });
    }
    await louezDb.db.insert(louezDb.reservationActivity).values([
      {
        id: `act_listed_${n}`,
        reservationId,
        activityType: "payment_updated",
        metadata: { kind: "refund_failed_listed", paymentId: `ref_listed_${n}` },
      },
      // A line of a kind no reader knows, as an older version wrote, changes nothing.
      {
        id: `act_old_${n}`,
        reservationId,
        activityType: "payment_updated",
        metadata: { kind: "retired_kind", paymentId: `ref_plain_${n}`, amountMinor: 180 },
      },
    ]);

    const shown = await items("refund_undone");
    assert.deepEqual(
      shown
        .map((item) => [
          item.details?.refundPaymentId,
          item.details?.creditNoteNumber,
          item.details?.listedAfterFailure,
          Object.keys(item.details ?? {}).sort(),
        ])
        .sort(),
      [`ref_listed_${n}`, `ref_noted_${n}`, `ref_plain_${n}`]
        .map((id) => [
          id,
          id === `ref_noted_${n}` ? `AV-${n}` : null,
          id === `ref_listed_${n}`,
          [
            "amount",
            "creditNoteNumber",
            "currency",
            "listedAfterFailure",
            "processor",
            "refundId",
            "refundPaymentId",
            "reservationId",
            "reservationNumber",
          ],
        ])
        .sort(),
    );
    const summaryOf = (id: string) => {
      const summary = shown.find((item) => item.details?.refundPaymentId === id)?.summary;
      assert.ok(summary);
      // The reservation's dates are the shaper's.
      return summary.replace(/ on reservation (R-\d+) \([^)]*\)/, " on reservation $1");
    };
    const failed = (id: string) =>
      `Stripe reported the refund re_${id} of 60.00 EUR on reservation R-${n} failed: the customer was not refunded, and Louez counts the refund for nothing. Check it in Stripe and refund again if needed.`;
    assert.equal(summaryOf(`ref_plain_${n}`), failed(`ref_plain_${n}`));
    assert.equal(
      summaryOf(`ref_noted_${n}`),
      `${failed(`ref_noted_${n}`)} The credit note AV-${n} issued for it stands: correct it by hand in your accounting.`,
    );
    assert.equal(
      summaryOf(`ref_listed_${n}`),
      `Stripe reported the refund re_ref_listed_${n} of 60.00 EUR on reservation R-${n} failed, then listed it as moving money: Louez keeps it failed. Check in Stripe whether the customer was refunded, and refund again if needed.`,
    );
  });

  test("a deposit's refund that failed on the store's own processor names that processor", async () => {
    const { reservationId, n } = await paid();
    const row = {
      reservationId,
      amount: "40.00",
      method: "online" as const,
      processor: "razorpay",
      currency: "EUR",
      grossMinor: 4_000,
      updatedAt: new Date(Date.now() - 60_000),
    };
    await louezDb.db.insert(louezDb.payments).values([
      { ...row, id: `dep_${n}`, type: "deposit", status: "completed" },
      // A deposit's page that ended unpaid gives nothing back: it is not shown.
      { ...row, id: `dep_unpaid_${n}`, type: "deposit", status: "failed" },
      {
        ...row,
        id: `dep_back_${n}`,
        type: "deposit_return",
        status: "failed",
        processorPaymentId: `rfnd_${n}`,
        refundOfPaymentId: `dep_${n}`,
      },
    ]);

    const shown = (await items("refund_undone")).filter(
      (item) => item.details?.reservationId === reservationId,
    );
    assert.deepEqual(
      shown.map(({ details }) => [details?.refundPaymentId, details?.processor, details?.refundId]),
      [[`dep_back_${n}`, "Razorpay", `rfnd_${n}`]],
    );
    assert.match(
      shown[0]?.summary ?? "",
      /^Razorpay reported the refund rfnd_\d+ of 40\.00 EUR .* failed: .* Check it in Razorpay and refund again if needed\.$/,
    );
  });

  test("an undone refund row of the older shape, with no link, is shown with its credit note", async () => {
    const { reservationId, n } = await paid();
    // A refund row written before the link existed: it carries the charge instead.
    await louezDb.db.insert(louezDb.payments).values({
      id: `ref_unlinked_${n}`,
      reservationId,
      amount: "60.00",
      type: "rental",
      method: "stripe",
      status: "failed",
      stripeRefundId: `re_unlinked_${n}`,
      stripeChargeId: `ch_inbox_${n}`,
      currency: "EUR",
      grossMinor: 6_000,
      updatedAt: new Date(Date.now() - 60_000),
    });
    // Another one, of no payment of its reservation: nothing ties it to a charge here.
    await louezDb.db.insert(louezDb.payments).values({
      id: `ref_stray_${n}`,
      reservationId,
      amount: "60.00",
      type: "rental",
      method: "stripe",
      status: "failed",
      stripeRefundId: `re_stray_${n}`,
      stripeChargeId: `ch_elsewhere_${n}`,
      currency: "EUR",
      grossMinor: 6_000,
      updatedAt: new Date(Date.now() - 60_000),
    });
    for (const refundId of [`ref_unlinked_${n}`, `ref_stray_${n}`]) {
      await louezDb.db.insert(louezDb.invoices).values({
        id: `inv_${refundId}`,
        storeId: STORE,
        reservationId,
        customerId: "customer",
        type: "credit_note",
        kind: "credit_note",
        number: `AV-${refundId}`,
        issueDate: "2026-10-02",
        currency: "EUR",
        sellerSnapshot: {} as never,
        buyerSnapshot: {} as never,
        lines: [],
        vatBreakdown: [],
        totalExclTax: "-50.00",
        totalTax: "-10.00",
        totalInclTax: "-60.00",
        en16931Snapshot: {} as never,
        documentId: `doc_${refundId}`,
        processingRule: "b2c",
      });
      await louezDb.db.insert(louezDb.invoicePayments).values({
        id: `ip_${refundId}`,
        invoiceId: `inv_${refundId}`,
        paymentId: refundId,
      });
    }

    const shown = (await items("refund_undone")).filter(
      (item) => item.reservation?.id === reservationId,
    );
    assert.deepEqual(
      shown.map((item) => [item.details?.refundPaymentId, item.details?.creditNoteNumber]),
      [[`ref_unlinked_${n}`, `AV-ref_unlinked_${n}`]],
    );
  });

  test("a failed refund row with no link and no credit note is shown", async () => {
    const { reservationId, n } = await paid();
    await louezDb.db.insert(louezDb.payments).values({
      id: `ref_bare_unlinked_${n}`,
      reservationId,
      amount: "60.00",
      type: "rental",
      method: "stripe",
      status: "failed",
      stripeRefundId: `re_bare_unlinked_${n}`,
      stripeChargeId: `ch_inbox_${n}`,
      currency: "EUR",
      grossMinor: 6_000,
      updatedAt: new Date(Date.now() - 60_000),
    });

    const shown = (await items("refund_undone")).filter(
      (item) => item.reservation?.id === reservationId,
    );
    assert.deepEqual(
      shown.map((item) => [item.details?.refundPaymentId, item.details?.creditNoteNumber]),
      [[`ref_bare_unlinked_${n}`, null]],
    );
  });

  test("a credit note the outbox gave up on is shown, armed again a day later, once, and leaves once issued", async () => {
    const { reservationId, paymentId, n } = await paid();
    await louezDb.db.insert(louezDb.payments).values({
      id: `ref_note_${n}`,
      reservationId,
      amount: "25.00",
      type: "rental",
      method: "cash",
      status: "completed",
      refundOfPaymentId: paymentId,
      currency: "EUR",
    });
    const [effectId] = await louezDb.db.transaction((tx) =>
      outbox.enqueueEffects(tx, STORE, [
        {
          type: "payment.refundCreditNote",
          reservationId,
          payload: {
            storeId: STORE,
            reservationId,
            paymentId,
            refundId: `ref_note_${n}`,
            amount: "25.00",
            source: "test",
          },
        },
      ]),
    );
    assert.ok(effectId);
    const giveUp = (hoursAgo: number) =>
      louezDb.db.execute(sql`
        UPDATE api_effects
        SET status = 'abandoned', attempts = 8, last_error = 'invoicing unavailable',
            next_attempt_at = NOW() - INTERVAL ${hoursAgo * 60} MINUTE
        WHERE id = ${effectId}`);
    const rowOf = async () => (await outbox.readEffects([effectId]))[0];

    // Given up an hour ago: shown, and not armed yet.
    await giveUp(1);
    const shown = await items("credit_note_not_issued");
    assert.deepEqual(
      shown.map((item) => [
        item.details?.reservationNumber,
        item.details?.amount,
        item.details?.currency,
      ]),
      [[`R-${n}`, "25.00", "EUR"]],
    );
    assert.deepEqual(await outbox.rearmAbandonedEffects(), []);

    // A day later: armed again, once, even by two passes.
    await giveUp(25);
    assert.deepEqual(await outbox.rearmAbandonedEffects(), [effectId]);
    assert.deepEqual(await outbox.rearmAbandonedEffects(), []);
    assert.deepEqual(
      { status: (await rowOf())?.status, attempts: (await rowOf())?.attempts },
      { status: "pending", attempts: 0 },
    );
    assert.deepEqual(await items("credit_note_not_issued"), []);

    // Given up again at once: it waits another day.
    await giveUp(0);
    assert.deepEqual(await outbox.rearmAbandonedEffects(), []);

    // Kept past the retention while owed.
    await louezDb.db.execute(
      sql`UPDATE api_effects SET created_at = NOW() - INTERVAL 40 DAY WHERE id = ${effectId}`,
    );
    await outbox.pruneEffects();
    assert.equal((await rowOf())?.status, "abandoned");

    // Armed again and issued: done, and out of the inbox.
    await giveUp(25);
    const issued: string[] = [];
    const senders = {
      "payment.refundCreditNote": async (payload: { refundId: string }) => {
        issued.push(payload.refundId);
      },
    } as unknown as ApiEffectSenders;
    await outbox.dispatchEffects(await outbox.rearmAbandonedEffects(), senders);
    assert.deepEqual(issued, [`ref_note_${n}`]);
    assert.equal((await rowOf())?.status, "sent");
    assert.deepEqual(await items("credit_note_not_issued"), []);
  });

  /** A refund row of the payment, in a state, and its credit-note row as the writers enqueue it. */
  async function owedNote(
    status: "completed" | "failed" | "pending" | null,
    options: { createdDaysAgo?: number } = {},
  ) {
    const { reservationId, paymentId, n } = await paid();
    const refundId = `ref_class_${n}`;
    if (status) {
      await louezDb.db.insert(louezDb.payments).values({
        id: refundId,
        reservationId,
        amount: "60.00",
        type: "rental",
        method: "stripe",
        status,
        stripeRefundId: `re_class_${n}`,
        refundOfPaymentId: paymentId,
        currency: "EUR",
        grossMinor: 6_000,
      });
    }
    const [effectId] = await louezDb.db.transaction((tx) =>
      outbox.enqueueEffects(tx, STORE, [
        {
          type: "payment.refundCreditNote",
          reservationId,
          payload: {
            storeId: STORE,
            reservationId,
            paymentId,
            refundId,
            amount: "60.00",
            source: "test",
          },
        },
      ]),
    );
    assert.ok(effectId);
    if (options.createdDaysAgo) {
      await louezDb.db.execute(
        sql`UPDATE api_effects SET created_at = NOW() - INTERVAL ${options.createdDaysAgo} DAY WHERE id = ${effectId}`,
      );
    }
    return { effectId, refundId };
  }

  test("the credit-note sender tells a failed refund, a pending one and a payload of no refund apart", async () => {
    const { createRefundCreditNoteEffectSenders } =
      await import("@/lib/invoicing/refund-credit-note-effects");
    const issued: string[] = [];
    const senders = createRefundCreditNoteEffectSenders({
      issue: async (request) => {
        issued.push(request.refundId);
        return { status: "issued" } as never;
      },
    }) as unknown as ApiEffectSenders;
    const run = async (effectId: string) => {
      await outbox.dispatchEffects([effectId], senders);
      return (await outbox.readEffects([effectId]))[0];
    };

    // (i) Its refund failed: nothing applies, the row ends, nothing shows.
    const failed = await owedNote("failed");
    assert.deepEqual(
      (({ status, lastError }) => ({ status, lastError }))((await run(failed.effectId))!),
      { status: "cancelled", lastError: "Skipped: not_applicable: the refund failed" },
    );
    // (ii) Its refund is still pending: asked again later.
    const pending = await owedNote("pending");
    assert.equal((await run(pending.effectId))?.status, "failed");
    // (iii) Its payload names no refund row: given up, reported.
    const none = await owedNote(null);
    assert.equal((await run(none.effectId))?.status, "abandoned");
    // A completed refund is issued.
    const completed = await owedNote("completed");
    assert.equal((await run(completed.effectId))?.status, "sent");
    assert.deepEqual(issued, [completed.refundId]);
  });

  test("the cron arms again only a credit note still owed, and none owed more than 90 days ago", async () => {
    const abandonDayOld = (effectId: string) =>
      louezDb.db.execute(sql`
        UPDATE api_effects SET status = 'abandoned', attempts = 8,
          next_attempt_at = NOW() - INTERVAL 25 HOUR
        WHERE id = ${effectId}`);
    const failed = await owedNote("failed");
    const none = await owedNote(null);
    const issuedAlready = await owedNote("completed");
    await louezDb.db.insert(louezDb.invoices).values({
      id: `inv_issued_${counter}`,
      storeId: STORE,
      reservationId: `res_inbox_${counter}`,
      customerId: "customer",
      type: "credit_note",
      kind: "credit_note",
      number: `AV-issued-${counter}`,
      issueDate: "2026-10-02",
      currency: "EUR",
      sellerSnapshot: {} as never,
      buyerSnapshot: {} as never,
      lines: [],
      vatBreakdown: [],
      totalExclTax: "-50.00",
      totalTax: "-10.00",
      totalInclTax: "-60.00",
      en16931Snapshot: {} as never,
      documentId: `doc_issued_${counter}`,
      processingRule: "b2c",
    });
    await louezDb.db.insert(louezDb.invoicePayments).values({
      id: `ip_issued_${counter}`,
      invoiceId: `inv_issued_${counter}`,
      paymentId: issuedAlready.refundId,
    });
    const tooOld = await owedNote("completed", { createdDaysAgo: 100 });
    const owed = await owedNote("completed");
    for (const row of [failed, none, issuedAlready, tooOld, owed])
      await abandonDayOld(row.effectId);

    // Other tests' rows are in the same outbox: only these are looked at.
    const armed = new Set(await outbox.rearmAbandonedEffects(100));
    assert.deepEqual(
      [failed, none, issuedAlready, tooOld, owed].map((row) => armed.has(row.effectId)),
      [false, false, false, false, true],
    );
    // Shown while owed only: the one past 90 days stays visible for a person.
    const shown = new Set(
      (await items("credit_note_not_issued")).map((item) => item.details?.effectId),
    );
    assert.deepEqual(
      [failed, none, issuedAlready, tooOld].map((row) => shown.has(row.effectId)),
      [false, false, false, true],
    );
  });
});
