import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// An archived reservation's contract, downloaded by its customer from their
// account and by the marketplace: each gets the PDF stored for it, byte for
// byte, and nothing is rendered or written again. The session, the store, the
// marketplace's checks and the rendering are stubs (the rendering throws); the
// database is real.

const STORE = "store_arch_downloads";
const CUSTOMER = "cus_arch_downloads";
const STORED_PDF = Buffer.from("%PDF-1.4\n% the contract as it was signed\n%%EOF\n");
const GENERATED_AT = new Date("2030-06-01T08:00:00.000Z");

const STUBS: Record<string, string> = {
  "@/lib/pdf/generate": [
    'export async function generateContract() { throw new Error("rendered again"); }',
    'export async function getContractPdfBuffer() { throw new Error("read again"); }',
    "",
  ].join("\n"),
  "@/lib/customer-auth/session": `export async function getCustomerSession() { return { customerId: ${JSON.stringify(CUSTOMER)} }; }\n`,
  "@/lib/storefront/get-store-by-slug": `export async function getStoreBySlug() { return { id: ${JSON.stringify(STORE)} }; }\n`,
  "@/lib/storefront-url": 'export function getStorefrontUrl() { return "https://shop.test"; }\n',
  "@/lib/evlog": [
    "export const log = { error() {}, info() {}, warn() {} };",
    "export function useLogger() { return { error() {}, set() {} }; }",
    "export function withEvlog(handler) { return handler; }",
    "",
  ].join("\n"),
  "@/lib/booking-api-route": [
    "export const bookingJson = (body, status = 200) => new Response(JSON.stringify(body), { status });",
    "export const bookingServiceError = () => new Response(null, { status: 500 });",
    "export async function verifyBookingGet() { return true; }",
    "",
  ].join("\n"),
  "@louez/api/services": [
    "export class ApiServiceError extends Error {}",
    "export async function getMarketplaceReservationContext(id) { return { id, contractAvailable: true }; }",
    "",
  ].join("\n"),
};
const STUB_SCHEME = "louez-archived-downloads-test:";
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    if (parent.endsWith("/contract/route.ts") && specifier in STUBS) {
      return { url: `${STUB_SCHEME}${specifier}`, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(STUB_SCHEME)) return next(url, context);
    return { shortCircuit: true, format: "module", source: STUBS[url.slice(STUB_SCHEME.length)] };
  },
});

describe(
  "downloads of an archived reservation's contract (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let customerRoute: typeof import("@/app/(storefront)/[slug]/account/reservations/[reservationId]/contract/route");
    let marketplaceRoute: typeof import("@/app/api/booking/v1/bookings/[reservationId]/contract/route");

    before(async () => {
      database = await createTestDatabase("archived_downloads");
      louezDb = await import("@louez/db");
      customerRoute =
        await import("@/app/(storefront)/[slug]/account/reservations/[reservationId]/contract/route");
      marketplaceRoute =
        await import("@/app/api/booking/v1/bookings/[reservationId]/contract/route");
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "renter@example.test",
        firstName: "Renter",
        lastName: "Test",
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    let counter = 0;
    /** An archived completed reservation, edited and signed after its contract was stored. */
    async function archivedWithContract() {
      const id = `res_arch_dl_${String(++counter).padStart(9, "0")}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "completed",
        startDate: new Date("2030-06-01T09:00:00.000Z"),
        endDate: new Date("2030-06-03T09:00:00.000Z"),
        subtotalAmount: "70.00",
        depositAmount: "0.00",
        totalAmount: "70.00",
        signedAt: new Date("2030-06-02T09:00:00.000Z"),
        contractValidatedAt: GENERATED_AT,
        updatedAt: new Date("2030-07-01T10:00:00.000Z"),
        archivedAt: new Date("2030-07-01T10:00:00.000Z"),
      });
      await louezDb.db.insert(louezDb.documents).values({
        id: `doc_arch_dl_${counter}`,
        reservationId: id,
        type: "contract",
        number: `2030-${String(counter).padStart(4, "0")}`,
        fileName: "contract-2030.pdf",
        fileUrl: `data:application/pdf;base64,${STORED_PDF.toString("base64")}`,
        generatedAt: GENERATED_AT,
      });
      return id;
    }

    const storedRow = async (id: string) =>
      louezDb.db.query.documents.findFirst({ where: eq(louezDb.documents.reservationId, id) });

    const assertStored = async (response: Response) => {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/pdf");
      assert.equal(
        response.headers.get("content-disposition"),
        'attachment; filename="contract-2030.pdf"',
      );
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), STORED_PDF);
    };

    test("the customer downloads it from their account as it was stored, in any language", async () => {
      const id = await archivedWithContract();
      const before = await storedRow(id);
      for (const query of ["", "?lang=de"]) {
        await assertStored(
          await customerRoute.GET(
            new Request(`https://shop.test/rental/account/reservations/${id}/contract${query}`),
            { params: Promise.resolve({ slug: "rental", reservationId: id }) },
          ),
        );
      }
      assert.deepEqual(await storedRow(id), before);
    });

    test("the marketplace downloads it as it was stored, in any language", async () => {
      const id = await archivedWithContract();
      const before = await storedRow(id);
      const request = new Request(
        `https://app.louez.test/api/booking/v1/bookings/${id}/contract?lang=en`,
      ) as unknown as NextRequest;
      Object.assign(request, { nextUrl: new URL(request.url) });
      const response = await marketplaceRoute.GET(request, {
        params: Promise.resolve({ reservationId: id }),
      });
      await assertStored(response);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await storedRow(id), before);
    });
  },
);
