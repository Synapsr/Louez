import { renderToBuffer } from "@react-pdf/renderer";
import {
  db,
  documents,
  invoicePayments,
  invoices,
  isPaymentReceiptSql,
  payments,
  reservationLateFees,
  reservations,
  storeIntegrations,
  storeLegalProfiles,
  type Transaction,
} from "@louez/db";
import { isStripeRefundRow, resolveReservationBilling } from "@louez/utils";
import { and, eq, isNull, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import { log } from "@/lib/evlog";
import { getLocaleFromCountry } from "@/lib/email/i18n";
import { InvoiceDocument } from "@/lib/pdf/invoice";
import { generateContract } from "@/lib/pdf/generate";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { formatStoreDate } from "@/lib/utils/store-date";

import { buildCreditNoteSnapshots, buildInvoiceSnapshots, type LateFeeRate } from "./core";
import { getPaymentInvoiceGenerationEligibility } from "./eligibility";
import { isElectronicInvoicingEnabled } from "./feature";
import { readPaymentsToInvoice } from "./revenue-payments";
import { claimInvoiceNumber } from "./sequence";
import { tryTransmitInvoiceNow } from "./superpdp-transmission";
import { REVENUE_PAYMENT_TYPES } from "./util.revenue-payments";

const REVENUE_TYPES: ReadonlySet<string> = new Set(REVENUE_PAYMENT_TYPES);

export type InvoiceGenerationSkipReason =
  | "payment_not_found"
  | "payment_not_eligible"
  | "already_invoiced"
  | "invoicing_disabled"
  | "feature_disabled"
  | "generation_failed"
  /** A test reservation is never invoiced (packages/db test-reservations.ts). */
  | "test_reservation";

export type InvoiceGenerationResult =
  | {
      status: "generated";
      invoiceId: string;
      documentId: string;
      number: string;
      reservationId: string;
      kind: "initial" | "complementary" | "credit_note";
    }
  | { status: "skipped"; reason: InvoiceGenerationSkipReason };

function skipped(reason: InvoiceGenerationSkipReason): InvoiceGenerationResult {
  return { status: "skipped", reason };
}

/**
 * Whether the store's documents go out with its reservations: its invoicing on and
 * electronic invoicing open to it. Where they do, a test reservation's confirmation
 * attaches its watermarked contract (delivery.ts), and nothing else.
 */
export async function isStoreInvoiceGenerationEnabled(storeId: string): Promise<boolean> {
  const [profile] = await db
    .select({ storeId: storeLegalProfiles.storeId })
    .from(storeLegalProfiles)
    .where(
      and(eq(storeLegalProfiles.storeId, storeId), eq(storeLegalProfiles.invoicingEnabled, true)),
    )
    .limit(1);
  return Boolean(profile) && (await isElectronicInvoicingEnabled(storeId));
}

/** What each tax rate weighs in the late fees the reservation's returns charged. */
async function readLateFeeRates(tx: Transaction, reservationId: string): Promise<LateFeeRate[]> {
  const rows = await tx
    .select({
      taxRate: reservationLateFees.taxRate,
      amount: sql<string>`SUM(${reservationLateFees.amount})`,
    })
    .from(reservationLateFees)
    .where(
      and(
        eq(reservationLateFees.reservationId, reservationId),
        isNull(reservationLateFees.cancelledAt),
      ),
    )
    .groupBy(reservationLateFees.taxRate);
  return rows
    .filter((row) => Number(row.amount) > 0)
    .sort((a, b) => Number(a.taxRate ?? 0) - Number(b.taxRate ?? 0));
}

export async function generateInvoiceForPayment(
  paymentId: string,
): Promise<InvoiceGenerationResult> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");

    const payment = await tx.query.payments.findFirst({
      where: eq(payments.id, paymentId),
      columns: {
        id: true,
        amount: true,
        type: true,
        method: true,
        status: true,
        stripeRefundId: true,
        refundOfPaymentId: true,
        currency: true,
        paidAt: true,
        createdAt: true,
      },
      with: {
        reservation: {
          columns: {
            id: true,
            storeId: true,
            customerId: true,
            deliveryFee: true,
            discountAmount: true,
            subtotalExclTax: true,
            taxAmount: true,
            tulipInsuranceAmount: true,
            billingSnapshot: true,
            currency: true,
          },
          with: {
            store: {
              columns: { email: true, phone: true, settings: true, theme: true },
            },
            customer: {
              columns: {
                customerType: true,
                firstName: true,
                lastName: true,
                companyName: true,
                companyNumber: true,
                companyNumberScheme: true,
                vatNumber: true,
                address: true,
                city: true,
                postalCode: true,
                country: true,
                email: true,
                phone: true,
              },
            },
            items: {
              columns: {
                id: true,
                productId: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
                taxRate: true,
                taxAmount: true,
                priceExclTax: true,
                totalExclTax: true,
                productSnapshot: true,
              },
            },
          },
        },
      },
    });

    if (!payment) return skipped("payment_not_found");
    if (
      payment.status !== "completed" ||
      payment.stripeRefundId !== null ||
      payment.refundOfPaymentId !== null ||
      !REVENUE_TYPES.has(payment.type) ||
      Number(payment.amount) <= 0
    ) {
      return skipped("payment_not_eligible");
    }

    const [existingLink] = await tx
      .select({ invoiceId: invoicePayments.invoiceId })
      .from(invoicePayments)
      .where(eq(invoicePayments.paymentId, payment.id))
      .limit(1);
    if (existingLink) return skipped("already_invoiced");

    const [legalProfile] = await tx
      .select({
        legalName: storeLegalProfiles.legalName,
        legalForm: storeLegalProfiles.legalForm,
        companyNumber: storeLegalProfiles.companyNumber,
        companyNumberScheme: storeLegalProfiles.companyNumberScheme,
        siret: storeLegalProfiles.siret,
        vatNumber: storeLegalProfiles.vatNumber,
        rcsCity: storeLegalProfiles.rcsCity,
        shareCapital: storeLegalProfiles.shareCapital,
        registeredAddress: storeLegalProfiles.registeredAddress,
        registeredAddressComplement: storeLegalProfiles.registeredAddressComplement,
        registeredPostalCode: storeLegalProfiles.registeredPostalCode,
        registeredCity: storeLegalProfiles.registeredCity,
        country: storeLegalProfiles.country,
        invoicingEnabled: storeLegalProfiles.invoicingEnabled,
      })
      .from(storeLegalProfiles)
      .where(eq(storeLegalProfiles.storeId, payment.reservation.storeId))
      .limit(1);
    if (!legalProfile?.invoicingEnabled) {
      log.info({
        invoicing: { event: "generation_skipped", paymentId, reason: "invoicing_disabled" },
      });
      return skipped("invoicing_disabled");
    }

    await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(eq(reservations.id, payment.reservation.id))
      .for("update");
    // A late fee kept from a capture is billed by one of their two invoices.
    const toInvoice = (await readPaymentsToInvoice(tx, payment.reservation.id)).find(
      (row) => row.id === payment.id,
    );
    if (!toInvoice) return skipped("already_invoiced");
    const lateFeeRates =
      payment.type === "late_fee" ? await readLateFeeRates(tx, payment.reservation.id) : undefined;
    const [firstInvoice] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(and(eq(invoices.reservationId, payment.reservation.id), eq(invoices.type, "invoice")))
      .limit(1);
    const issueAt = payment.paidAt ?? payment.createdAt;
    const issueDate = formatStoreDate(
      issueAt,
      payment.reservation.store.settings?.timezone,
      "yyyy-MM-dd",
      "en",
    );
    const number = await claimInvoiceNumber(
      tx,
      payment.reservation.storeId,
      "invoice",
      Number(issueDate.slice(0, 4)),
    );
    const currency =
      payment.currency ??
      reservationCurrency(payment.reservation.currency, payment.reservation.store.settings);
    const snapshots = buildInvoiceSnapshots(
      {
        reservation: payment.reservation,
        items: payment.reservation.items,
        store: payment.reservation.store,
        legalProfile,
        // Billed under the identity frozen at booking; contact and address
        // stay those on file at issue time.
        customer: {
          ...payment.reservation.customer,
          ...resolveReservationBilling(payment.reservation, payment.reservation.customer),
        },
      },
      {
        number,
        issueDate,
        type: "invoice",
        currency,
        amountInclTax: toInvoice.amount,
        lateFeeRates,
        // Post-return charges are their own supply — a dedicated line, not a
        // pro-rata slice of the rental lines.
        ...(payment.type === "damage" ||
        payment.type === "adjustment" ||
        payment.type === "deposit_capture" ||
        payment.type === "late_fee"
          ? { chargeKind: payment.type }
          : {}),
      },
    );

    const [activeSuperPdp] = await tx
      .select({ id: storeIntegrations.id })
      .from(storeIntegrations)
      .where(
        and(
          eq(storeIntegrations.storeId, payment.reservation.storeId),
          eq(storeIntegrations.providerKey, "superpdp"),
          eq(storeIntegrations.enabled, true),
          eq(storeIntegrations.status, "active"),
        ),
      )
      .limit(1);
    const transmissionStatus =
      activeSuperPdp && ["FR", "BE"].includes(legalProfile.country) ? "pending" : "not_applicable";
    const locale = getLocaleFromCountry(legalProfile.country);
    const pdfBuffer = await renderToBuffer(
      InvoiceDocument({
        type: "invoice",
        number,
        issueDate,
        currency,
        locale,
        primaryColor: payment.reservation.store.theme?.primaryColor,
        seller: snapshots.seller,
        buyer: snapshots.buyer,
        lines: snapshots.lines,
        vatBreakdown: snapshots.vatBreakdown,
        totals: snapshots.totals,
        processingRule: snapshots.processingRule,
        payment: { method: payment.method, paidAt: payment.paidAt, amount: toInvoice.amount },
      }),
    );

    const documentId = nanoid();
    const invoiceId = nanoid();
    await tx.insert(documents).values({
      id: documentId,
      reservationId: payment.reservation.id,
      type: "invoice",
      number,
      fileName: `${locale === "fr" ? "facture" : "invoice"}-${number}.pdf`,
      fileUrl: `data:application/pdf;base64,${pdfBuffer.toString("base64")}`,
    });
    const kind = firstInvoice ? "complementary" : "initial";
    await tx.insert(invoices).values({
      id: invoiceId,
      storeId: payment.reservation.storeId,
      reservationId: payment.reservation.id,
      customerId: payment.reservation.customerId,
      type: "invoice",
      kind,
      number,
      issueDate,
      currency,
      sellerSnapshot: snapshots.seller,
      buyerSnapshot: snapshots.buyer,
      lines: snapshots.lines,
      vatBreakdown: snapshots.vatBreakdown,
      totalExclTax: snapshots.totals.totalExclTax,
      totalTax: snapshots.totals.totalTax,
      totalInclTax: snapshots.totals.totalInclTax,
      en16931Snapshot: snapshots.en16931,
      documentId,
      processingRule: snapshots.processingRule,
      transmissionStatus,
      nextAttemptAt: transmissionStatus === "pending" ? new Date() : null,
    });
    await tx.insert(invoicePayments).values({
      id: nanoid(),
      invoiceId,
      paymentId: payment.id,
    });

    return {
      status: "generated",
      invoiceId,
      documentId,
      number,
      reservationId: payment.reservation.id,
      kind,
    };
  });
}

async function tryGenerateInitialContract(reservationId: string, source: string): Promise<void> {
  try {
    await generateContract({ reservationId });
  } catch (error) {
    log.error(
      "invoicing",
      `contract generation failed (${source}): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function tryGenerateInvoiceForPayment(
  paymentId: string,
  source: string,
): Promise<InvoiceGenerationResult> {
  try {
    // A test reservation gets no invoice, no number, no transmission. Where the
    // store's confirmation would attach documents, its contract is generated
    // (watermarked) for the attachment alone.
    const [testPayment] = await db
      .select({ reservationId: reservations.id, storeId: reservations.storeId })
      .from(payments)
      .innerJoin(reservations, eq(reservations.id, payments.reservationId))
      .where(and(eq(payments.id, paymentId), eq(reservations.isTest, true)))
      .limit(1);
    if (testPayment) {
      if (await isStoreInvoiceGenerationEnabled(testPayment.storeId)) {
        await tryGenerateInitialContract(testPayment.reservationId, source);
      }
      log.info({
        invoicing: { event: "trigger_skipped", paymentId, source, reason: "test_reservation" },
      });
      return skipped("test_reservation");
    }

    const eligibility = await getPaymentInvoiceGenerationEligibility(paymentId);
    if (!eligibility.enabled) {
      log.info({
        invoicing: { event: "trigger_skipped", paymentId, source, reason: eligibility.reason },
      });
      return skipped(eligibility.reason);
    }
    const result = await generateInvoiceForPayment(paymentId);
    if (result.status !== "generated") return result;

    // Immediate transmission for connected stores (fire-and-forget; the cron
    // queue stays the retry path). fr:212 e-reporting is posted after a
    // successful send, once Super PDP has assigned the invoice an id.
    void tryTransmitInvoiceNow(result.invoiceId);

    if (result.kind === "initial") {
      await tryGenerateInitialContract(result.reservationId, source);
    }

    return result;
  } catch (error) {
    log.error(
      "invoicing",
      `invoice generation failed (${source}): ${error instanceof Error ? error.message : String(error)}`,
    );
    return skipped("generation_failed");
  }
}

export interface RefundInvoiceContext {
  originalPaymentId: string;
  refundPaymentId: string;
}

export async function generateCreditNoteForRefund(
  context: RefundInvoiceContext,
  /** What the caller expects the refund to be; the note's amount is the refund row's own. */
  expectedAmount: string | number,
): Promise<InvoiceGenerationResult> {
  return db.transaction(async (tx) => {
    const lockedPaymentIds = [context.originalPaymentId, context.refundPaymentId].sort();
    for (const paymentId of lockedPaymentIds) {
      await tx
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for("update");
    }

    const refundPayment = await tx.query.payments.findFirst({
      where: eq(payments.id, context.refundPaymentId),
      columns: {
        id: true,
        amount: true,
        type: true,
        method: true,
        status: true,
        stripeRefundId: true,
        stripePaymentIntentId: true,
        stripeCheckoutSessionId: true,
        stripeChargeId: true,
        stripeAccountId: true,
        refundOfPaymentId: true,
        currency: true,
        paidAt: true,
        createdAt: true,
        reservationId: true,
      },
      with: {
        reservation: {
          columns: {
            id: true,
            storeId: true,
            customerId: true,
            deliveryFee: true,
            discountAmount: true,
            subtotalExclTax: true,
            taxAmount: true,
            tulipInsuranceAmount: true,
            billingSnapshot: true,
            currency: true,
          },
          with: {
            store: {
              columns: { email: true, phone: true, settings: true, theme: true },
            },
            customer: {
              columns: {
                customerType: true,
                firstName: true,
                lastName: true,
                companyName: true,
                companyNumber: true,
                companyNumberScheme: true,
                vatNumber: true,
                address: true,
                city: true,
                postalCode: true,
                country: true,
                email: true,
                phone: true,
              },
            },
            items: {
              columns: {
                id: true,
                productId: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
                taxRate: true,
                taxAmount: true,
                priceExclTax: true,
                totalExclTax: true,
                productSnapshot: true,
              },
            },
          },
        },
      },
    });
    const originalPayment = await tx.query.payments.findFirst({
      where: eq(payments.id, context.originalPaymentId),
      columns: {
        id: true,
        type: true,
        stripeRefundId: true,
        stripePaymentIntentId: true,
        stripeCheckoutSessionId: true,
        stripeChargeId: true,
        stripeAccountId: true,
        refundOfPaymentId: true,
        reservationId: true,
      },
    });

    if (!refundPayment || !originalPayment) return skipped("payment_not_found");
    // Told apart by the repo's rule (`isStripeRefundRow`): the original is money received,
    // whatever refund id the oldest webhooks stamped on it; the row the note is for is a
    // refund of it, a Stripe refund row (linked to it, or older with no link) or a refund
    // given by hand linked to it, never an original payment.
    const originalIsReceipt =
      originalPayment.refundOfPaymentId === null && !isStripeRefundRow(originalPayment);
    // An older Stripe refund row with no link gives back the one payment of its
    // reservation that holds its charge, on the same Stripe account: none, or several,
    // and no note is issued. A row with no account (written before rows carried one)
    // is taken to be on the account of the reservation's other rows of that charge,
    // when none of them names another: two accounts named, and no note is issued.
    let unlinkedOriginalIsTheCharge = false;
    if (isStripeRefundRow(refundPayment) && refundPayment.refundOfPaymentId === null) {
      const chargeRows = refundPayment.stripeChargeId
        ? await tx
            .select({
              id: payments.id,
              accountId: payments.stripeAccountId,
              isReceipt: sql<number>`${isPaymentReceiptSql()}`,
            })
            .from(payments)
            .where(
              and(
                eq(payments.reservationId, refundPayment.reservationId),
                eq(payments.stripeChargeId, refundPayment.stripeChargeId),
              ),
            )
        : [];
      const holders = chargeRows.filter((row) => Number(row.isReceipt) === 1);
      const accounts = new Set(
        [
          ...chargeRows.map((row) => row.accountId),
          refundPayment.stripeAccountId,
          originalPayment.stripeAccountId,
        ].filter((account): account is string => Boolean(account)),
      );
      unlinkedOriginalIsTheCharge =
        holders.length === 1 && holders[0]?.id === originalPayment.id && accounts.size <= 1;
    }
    const refundGivesOriginalBack = isStripeRefundRow(refundPayment)
      ? refundPayment.refundOfPaymentId === originalPayment.id || unlinkedOriginalIsTheCharge
      : !refundPayment.stripeRefundId && refundPayment.refundOfPaymentId === originalPayment.id;
    // The note's amount is the refund row's own; a caller expecting another refunds nothing.
    const refundAmount = refundPayment.amount;
    if (
      !REVENUE_TYPES.has(originalPayment.type) ||
      !originalIsReceipt ||
      originalPayment.reservationId !== refundPayment.reservationId ||
      !["rental", "deposit_return"].includes(refundPayment.type) ||
      refundPayment.status !== "completed" ||
      !refundGivesOriginalBack ||
      Number(refundAmount) <= 0 ||
      Number(expectedAmount).toFixed(2) !== Number(refundAmount).toFixed(2)
    ) {
      return skipped("payment_not_eligible");
    }

    const [existingLink] = await tx
      .select({ invoiceId: invoicePayments.invoiceId })
      .from(invoicePayments)
      .where(eq(invoicePayments.paymentId, refundPayment.id))
      .limit(1);
    if (existingLink) return skipped("already_invoiced");

    const [originalInvoice] = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        issueDate: invoices.issueDate,
        seller: invoices.sellerSnapshot,
        buyer: invoices.buyerSnapshot,
        lines: invoices.lines,
        vatBreakdown: invoices.vatBreakdown,
        processingRule: invoices.processingRule,
        totalInclTax: invoices.totalInclTax,
      })
      .from(invoicePayments)
      .innerJoin(invoices, eq(invoicePayments.invoiceId, invoices.id))
      .where(and(eq(invoicePayments.paymentId, originalPayment.id), eq(invoices.type, "invoice")))
      .limit(1);
    if (!originalInvoice || Number(refundAmount) > Number(originalInvoice.totalInclTax)) {
      return skipped("payment_not_eligible");
    }

    const [legalProfile] = await tx
      .select({
        legalName: storeLegalProfiles.legalName,
        legalForm: storeLegalProfiles.legalForm,
        companyNumber: storeLegalProfiles.companyNumber,
        companyNumberScheme: storeLegalProfiles.companyNumberScheme,
        siret: storeLegalProfiles.siret,
        vatNumber: storeLegalProfiles.vatNumber,
        rcsCity: storeLegalProfiles.rcsCity,
        shareCapital: storeLegalProfiles.shareCapital,
        registeredAddress: storeLegalProfiles.registeredAddress,
        registeredAddressComplement: storeLegalProfiles.registeredAddressComplement,
        registeredPostalCode: storeLegalProfiles.registeredPostalCode,
        registeredCity: storeLegalProfiles.registeredCity,
        country: storeLegalProfiles.country,
        invoicingEnabled: storeLegalProfiles.invoicingEnabled,
      })
      .from(storeLegalProfiles)
      .where(eq(storeLegalProfiles.storeId, refundPayment.reservation.storeId))
      .limit(1);
    if (!legalProfile?.invoicingEnabled) {
      log.info({
        invoicing: {
          event: "credit_note_skipped",
          refundPaymentId: refundPayment.id,
          reason: "invoicing_disabled",
        },
      });
      return skipped("invoicing_disabled");
    }

    const issueAt = refundPayment.paidAt ?? refundPayment.createdAt;
    const issueDate = formatStoreDate(
      issueAt,
      refundPayment.reservation.store.settings?.timezone,
      "yyyy-MM-dd",
      "en",
    );
    const number = await claimInvoiceNumber(
      tx,
      refundPayment.reservation.storeId,
      "credit_note",
      Number(issueDate.slice(0, 4)),
    );
    const currency =
      refundPayment.currency ??
      reservationCurrency(
        refundPayment.reservation.currency,
        refundPayment.reservation.store.settings,
      );
    const precedingInvoice = {
      number: originalInvoice.number,
      issueDate: originalInvoice.issueDate,
    };
    const snapshots = buildCreditNoteSnapshots(
      {
        seller: originalInvoice.seller,
        buyer: originalInvoice.buyer,
        lines: originalInvoice.lines,
        vatBreakdown: originalInvoice.vatBreakdown,
        processingRule: originalInvoice.processingRule,
      },
      {
        reservation: refundPayment.reservation,
        items: refundPayment.reservation.items,
        store: refundPayment.reservation.store,
        legalProfile,
        customer: {
          ...refundPayment.reservation.customer,
          ...resolveReservationBilling(
            refundPayment.reservation,
            refundPayment.reservation.customer,
          ),
        },
      },
      {
        number,
        issueDate,
        type: "credit_note",
        currency,
        amountInclTax: Number(refundAmount).toFixed(2),
        precedingInvoice,
      },
    );

    const [activeSuperPdp] = await tx
      .select({ id: storeIntegrations.id })
      .from(storeIntegrations)
      .where(
        and(
          eq(storeIntegrations.storeId, refundPayment.reservation.storeId),
          eq(storeIntegrations.providerKey, "superpdp"),
          eq(storeIntegrations.enabled, true),
          eq(storeIntegrations.status, "active"),
        ),
      )
      .limit(1);
    const transmissionStatus =
      activeSuperPdp && ["FR", "BE"].includes(legalProfile.country) ? "pending" : "not_applicable";
    const locale = getLocaleFromCountry(legalProfile.country);
    const pdfBuffer = await renderToBuffer(
      InvoiceDocument({
        type: "credit_note",
        number,
        issueDate,
        currency,
        locale,
        primaryColor: refundPayment.reservation.store.theme?.primaryColor,
        seller: snapshots.seller,
        buyer: snapshots.buyer,
        lines: snapshots.lines,
        vatBreakdown: snapshots.vatBreakdown,
        totals: snapshots.totals,
        processingRule: snapshots.processingRule,
        payment: {
          method: refundPayment.method,
          paidAt: refundPayment.paidAt,
          amount: Number(refundAmount).toFixed(2),
        },
        precedingInvoice,
      }),
    );

    const documentId = nanoid();
    const invoiceId = nanoid();
    await tx.insert(documents).values({
      id: documentId,
      reservationId: refundPayment.reservation.id,
      type: "invoice",
      number,
      fileName: `${locale === "fr" ? "avoir" : "credit-note"}-${number}.pdf`,
      fileUrl: `data:application/pdf;base64,${pdfBuffer.toString("base64")}`,
    });
    await tx.insert(invoices).values({
      id: invoiceId,
      storeId: refundPayment.reservation.storeId,
      reservationId: refundPayment.reservation.id,
      customerId: refundPayment.reservation.customerId,
      type: "credit_note",
      kind: "credit_note",
      number,
      issueDate,
      currency,
      sellerSnapshot: snapshots.seller,
      buyerSnapshot: snapshots.buyer,
      lines: snapshots.lines,
      vatBreakdown: snapshots.vatBreakdown,
      totalExclTax: snapshots.totals.totalExclTax,
      totalTax: snapshots.totals.totalTax,
      totalInclTax: snapshots.totals.totalInclTax,
      en16931Snapshot: snapshots.en16931,
      documentId,
      precedingInvoiceId: originalInvoice.id,
      processingRule: snapshots.processingRule,
      transmissionStatus,
      nextAttemptAt: transmissionStatus === "pending" ? new Date() : null,
    });
    await tx.insert(invoicePayments).values({
      id: nanoid(),
      invoiceId,
      paymentId: refundPayment.id,
    });

    return {
      status: "generated",
      invoiceId,
      documentId,
      number,
      reservationId: refundPayment.reservation.id,
      kind: "credit_note",
    };
  });
}

export async function tryGenerateCreditNoteForRefund(
  context: RefundInvoiceContext,
  refundAmount: string | number,
  source: string,
): Promise<InvoiceGenerationResult> {
  try {
    const eligibility = await getPaymentInvoiceGenerationEligibility(context.refundPaymentId);
    if (!eligibility.enabled) {
      log.info({
        invoicing: {
          event: "credit_note_trigger_skipped",
          refundPaymentId: context.refundPaymentId,
          source,
          reason: eligibility.reason,
        },
      });
      return skipped(eligibility.reason);
    }
    const result = await generateCreditNoteForRefund(context, refundAmount);
    if (result.status === "generated") {
      void tryTransmitInvoiceNow(result.invoiceId);
    }
    return result;
  } catch (error) {
    log.error(
      "invoicing",
      `credit note generation failed (${source}): ${error instanceof Error ? error.message : String(error)}`,
    );
    return skipped("generation_failed");
  }
}
