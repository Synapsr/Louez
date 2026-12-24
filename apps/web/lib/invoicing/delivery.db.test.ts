import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { sql } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { EmailAttachment } from "@/lib/email/client";

// The contract the payment confirmation attaches, on a migrated database: the
// newest signed version as it was signed, whatever else the reservation keeps,
// and the working copy only while nothing was signed. What the delivery calls
// besides the database (the e-mail, the account link, the invoicing's settings)
// stands in.

const STUBS: Record<string, string> = {
  "./service": "export async function isStoreInvoiceGenerationEnabled() { return true; }\n",
  "@/lib/email/send": "export async function sendPaymentConfirmationEmail() {}\n",
  "@/lib/email/i18n": 'export function getLocaleFromCountry() { return "fr"; }\n',
  "@/lib/reservations/instant-access":
    'export async function createReservationInstantAccessUrl() { return "https://shop.example.test/access"; }\n',
  "@/lib/storefront-url":
    'export function getStorefrontUrl() { return "https://shop.example.test"; }\n',
};
const STUB_SCHEME = "louez-delivery-test:";
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    if (parent.endsWith("/lib/invoicing/delivery.ts") && specifier in STUBS) {
      return { shortCircuit: true, url: `${STUB_SCHEME}${specifier}` };
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(STUB_SCHEME)) return next(url, context);
    return { shortCircuit: true, format: "module", source: STUBS[url.slice(STUB_SCHEME.length)] };
  },
});

const STORE = "store_delivery";
const SIGNED_AT = new Date("2031-05-01T09:00:00Z");

/** A PDF data URL whose bytes carry `label`, to tell the attachments apart. */
const pdf = (label: string) =>
  `data:application/pdf;base64,${Buffer.from(`%PDF-1.4 ${label}`).toString("base64")}`;

describe(
  "the payment confirmation's contract (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let delivery: typeof import("./delivery");
    let counter = 0;

    before(async () => {
      database = await createTestDatabase("invoice_delivery");
      louezDb = await import("@louez/db");
      delivery = await import("./delivery");
      await louezDb.db
        .insert(louezDb.stores)
        .values({ id: STORE, userId: "user_delivery", name: "Shop", slug: "shop-delivery" });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    const nextId = (prefix: string) => `${prefix}_${++counter}`;

    /** A signed reservation with its initial invoice, and the contract rows given, in that order. */
    async function reservationWith(
      contracts: { label: string; version: number | null }[],
    ): Promise<{ reservationId: string; contractIds: Map<string, string> }> {
      const reservationId = nextId("res");
      const customerId = nextId("cus");
      await louezDb.db.insert(louezDb.customers).values({
        id: customerId,
        storeId: STORE,
        email: `${customerId}@example.test`,
        firstName: "Ada",
        lastName: "Lovelace",
      });
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId,
        number: reservationId,
        status: "confirmed",
        startDate: new Date("2031-05-10T09:00:00Z"),
        endDate: new Date("2031-05-12T09:00:00Z"),
        subtotalAmount: "10.00",
        depositAmount: "0.00",
        totalAmount: "10.00",
        signedAt: SIGNED_AT,
      });
      const invoiceDocumentId = nextId("doc");
      await louezDb.db.insert(louezDb.documents).values({
        id: invoiceDocumentId,
        reservationId,
        type: "invoice",
        number: `F-${reservationId}`,
        fileUrl: pdf("invoice"),
        fileName: `facture-${reservationId}.pdf`,
      });
      await louezDb.db.execute(sql`
      INSERT INTO invoices
        (id, store_id, reservation_id, customer_id, type, kind, number, issue_date, currency,
         seller_snapshot, buyer_snapshot, \`lines\`, vat_breakdown, total_excl_tax, total_tax,
         total_incl_tax, en16931_snapshot, document_id, processing_rule)
      VALUES
        (${nextId("inv")}, ${STORE}, ${reservationId}, ${customerId}, 'invoice', 'initial',
         ${`F-${reservationId}`}, '2031-05-01', 'EUR', '{}', '{}', '[]', '[]', '10.00', '0.00',
         '10.00', '{}', ${invoiceDocumentId}, 'b2c')
    `);
      const contractIds = new Map<string, string>();
      for (const contract of contracts) {
        const id = nextId("doc");
        contractIds.set(contract.label, id);
        await louezDb.db.insert(louezDb.documents).values({
          id,
          reservationId,
          type: "contract",
          number: `C-${reservationId}`,
          fileUrl: pdf(contract.label),
          fileName: `contrat-${reservationId}.pdf`,
          ...(contract.version === null
            ? {}
            : {
                version: contract.version,
                signedAt: SIGNED_AT,
                signerName: "Ada Lovelace",
                signatureMethod: "signing_link" as const,
              }),
        });
      }
      return { reservationId, contractIds };
    }

    const contractOf = (attachments: EmailAttachment[]) => {
      const contract = attachments.find((attachment) => attachment.cid.startsWith("contract-"));
      return { cid: contract?.cid, text: contract?.content.toString("ascii") };
    };

    test("attaches the newest signed version, never the working copy nor an older version", async () => {
      // The working copy first, rendered again as a draft after an extension, then
      // the version signed before it and the one signed after.
      const { reservationId, contractIds } = await reservationWith([
        { label: "draft", version: null },
        { label: "v1", version: 1 },
        { label: "v2", version: 2 },
      ]);

      const { attachments } = await delivery.prepareInitialInvoiceEmailDelivery(reservationId);

      assert.equal(attachments.length, 2, "the invoice and one contract");
      assert.deepEqual(contractOf(attachments), {
        cid: `contract-${contractIds.get("v2")}`,
        text: "%PDF-1.4 v2",
      });
    });

    test("attaches the working copy while no version was signed", async () => {
      const { reservationId, contractIds } = await reservationWith([
        { label: "draft", version: null },
      ]);

      const { attachments } = await delivery.prepareInitialInvoiceEmailDelivery(reservationId);

      assert.deepEqual(contractOf(attachments), {
        cid: `contract-${contractIds.get("draft")}`,
        text: "%PDF-1.4 draft",
      });
    });
  },
);
