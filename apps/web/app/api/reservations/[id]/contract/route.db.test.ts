import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The contract download of an archived reservation: the PDF stored for it goes
// out byte for byte, never rendered again, and its stored row is left as it
// was. Any other copy goes out in its own language, said only when known. The
// session, the analytics and the rendering are stubs; the database is real.

const STORE = "store_arch_contract";
const CUSTOMER = "cus_arch_contract";
const STORED_PDF = Buffer.from("%PDF-1.4\n% the contract as it was signed\n%%EOF\n");
const GENERATED_AT = new Date("2030-06-01T08:00:00.000Z");

// What the route calls besides the database: the session's store and the
// analytics, stubbed; and the contract's rendering, which an archived
// reservation's stored contract must never reach: it throws, unless a test
// gives the copy it returns.
const GENERATED_KEY = "__louezContractRouteCopy";
const STUBS: Record<string, string> = {
  "@/lib/pdf/generate": [
    "export async function generateContract() {",
    `  const copy = globalThis[${JSON.stringify(GENERATED_KEY)}];`,
    '  if (!copy) throw new Error("rendered again");',
    "  return copy;",
    "}",
    "",
  ].join("\n"),
  "@/lib/store-context": `export async function getCurrentStore() { return { id: ${JSON.stringify(STORE)}, userId: "user_arch_contract" }; }\n`,
  "@/lib/product-analytics/analytics":
    "export async function captureProductServerEvent() {}\nexport async function captureReservationActionSucceeded() {}\n",
};
const STUB_SCHEME = "louez-archived-contract-test:";
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier in STUBS) return { url: `${STUB_SCHEME}${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(STUB_SCHEME)) return next(url, context);
    return { shortCircuit: true, format: "module", source: STUBS[url.slice(STUB_SCHEME.length)] };
  },
});

describe(
  "an archived reservation's contract (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let route: typeof import("./route");

    before(async () => {
      database = await createTestDatabase("archived_contract");
      louezDb = await import("@louez/db");
      route = await import("./route");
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
    async function reservationWithContract(archivedAt: Date | null, storeId = STORE) {
      const id = `res_arch_contract_${++counter}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId,
        customerId: CUSTOMER,
        number: id,
        status: "completed",
        startDate: new Date("2030-06-01T09:00:00.000Z"),
        endDate: new Date("2030-06-03T09:00:00.000Z"),
        subtotalAmount: "70.00",
        depositAmount: "0.00",
        totalAmount: "70.00",
        // Signed after the contract was stored: a download of a reservation in use
        // would render it again.
        signedAt: new Date("2030-06-01T09:00:00.000Z"),
        contractValidatedAt: GENERATED_AT,
        archivedAt,
      });
      await louezDb.db.insert(louezDb.documents).values({
        id: `doc_arch_contract_${counter}`,
        reservationId: id,
        type: "contract",
        number: "2030-0001",
        fileName: "contract-2030-0001.pdf",
        fileUrl: `data:application/pdf;base64,${STORED_PDF.toString("base64")}`,
        generatedAt: GENERATED_AT,
      });
      return id;
    }

    const download = (id: string) =>
      route.GET(new Request(`https://app.louez.test/api/reservations/${id}/contract?lang=en`), {
        params: Promise.resolve({ id }),
      });

    const storedRow = async (id: string) => {
      const [row] = await louezDb.db
        .select({
          number: louezDb.documents.number,
          fileName: louezDb.documents.fileName,
          fileUrl: louezDb.documents.fileUrl,
          generatedAt: louezDb.documents.generatedAt,
        })
        .from(louezDb.documents)
        .where(eq(louezDb.documents.reservationId, id));
      return row;
    };

    test("the stored PDF goes out as it is, and nothing is written", async () => {
      const id = await reservationWithContract(new Date("2030-07-01T10:00:00.000Z"));
      const before = await storedRow(id);

      const response = await download(id);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/pdf");
      assert.equal(
        response.headers.get("content-disposition"),
        'attachment; filename="contract-2030-0001.pdf"',
      );
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), STORED_PDF);
      assert.deepEqual(await storedRow(id), before, "the stored contract is not rendered again");
    });

    test("a copy goes out in its own language, whatever was asked, and in none when not known", async () => {
      const id = await reservationWithContract(null);
      const copy = (locale: string | null) => ({
        fileName: "vertrag-2030-0001.pdf",
        fileUrl: `data:application/pdf;base64,${STORED_PDF.toString("base64")}`,
        locale,
      });
      try {
        // Signed in German, asked in English: the PDF signed, said German.
        Reflect.set(globalThis, GENERATED_KEY, copy("de"));
        const signed = await download(id);
        assert.equal(signed.status, 200);
        assert.equal(signed.headers.get("content-language"), "de");

        // Stored before Louez recorded a copy's language: nothing is claimed.
        Reflect.set(globalThis, GENERATED_KEY, copy(null));
        const unknown = await download(id);
        assert.equal(unknown.status, 200);
        assert.equal(unknown.headers.get("content-language"), null);
      } finally {
        Reflect.deleteProperty(globalThis, GENERATED_KEY);
      }
    });

    test("another store's reservation is not found", async () => {
      const id = await reservationWithContract(
        new Date("2030-07-01T10:00:00.000Z"),
        "store_someone_else",
      );
      const response = await download(id);
      assert.equal(response.status, 404);
    });
  },
);
