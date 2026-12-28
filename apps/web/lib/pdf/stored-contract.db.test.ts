import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// An archived reservation's stored contract, whoever asks for it: the shared
// reader gives it as stored, and `generateContract`, which every download
// calls (the dashboard, the customer's account, the marketplace), returns it
// without validating or rendering it again. The rendering is a stub that
// throws: reaching it fails the test.

const STUBS: Record<string, string> = {
  "@react-pdf/renderer":
    'export async function renderToBuffer() { throw new Error("rendered again"); }\n',
  "./contract": "export function ContractDocument() { return null; }\n",
  "./image-utils": "export async function readStoreLogoForPdf() { return null; }\n",
};
const STUB_SCHEME = "louez-stored-contract-test:";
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
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    if (parent.endsWith("/lib/pdf/generate.ts") && specifier in STUBS) {
      return { url: `${STUB_SCHEME}${specifier}`, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(STUB_SCHEME)) return next(url, context);
    return { shortCircuit: true, format: "module", source: STUBS[url.slice(STUB_SCHEME.length)] };
  },
});

const STORE = "store_stored_contract";
const CUSTOMER = "cus_stored_contract";
const STORED_PDF = Buffer.from("%PDF-1.4\n% the contract as it was signed\n%%EOF\n");
const GENERATED_AT = new Date("2030-06-01T08:00:00.000Z");

describe(
  "an archived reservation's stored contract (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let stored: typeof import("./stored-contract");
    let generate: typeof import("./generate");

    before(async () => {
      database = await createTestDatabase("stored_contract");
      louezDb = await import("@louez/db");
      stored = await import("./stored-contract");
      // Loaded before the module mocks below, past which "server-only" is no longer stubbed.
      await import("./contract-i18n");
      // packages/api is ES modules: its services need the CommonJS packages' names by hand.
      await import("@louez/mcp/testing/cjs-named-exports");
      generate = await import("./generate");
      await louezDb.db
        .insert(louezDb.users)
        .values({ id: "user_stored_contract", email: "o@s.test" });
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "user_stored_contract",
        name: "Stored contract",
        slug: "stored-contract",
      });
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
    async function reservation(options: { archivedAt: Date | null; contract: boolean }) {
      const id = `res_stored_ctr_${++counter}`;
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
        // Signed after the contract was stored, and never validated: a reservation in
        // use would have it validated and rendered again.
        signedAt: new Date("2030-06-02T09:00:00.000Z"),
        archivedAt: options.archivedAt,
      });
      if (options.contract) {
        await louezDb.db.insert(louezDb.documents).values({
          id: `doc_stored_ctr_${counter}`,
          reservationId: id,
          type: "contract",
          number: `2030-${String(counter).padStart(4, "0")}`,
          fileName: `contract-${counter}.pdf`,
          fileUrl: `data:application/pdf;base64,${STORED_PDF.toString("base64")}`,
          generatedAt: GENERATED_AT,
        });
      }
      return id;
    }

    const rowsOf = async (id: string) => ({
      document: await louezDb.db.query.documents.findFirst({
        where: eq(louezDb.documents.reservationId, id),
      }),
      reservation: await louezDb.db.query.reservations.findFirst({
        where: eq(louezDb.reservations.id, id),
        columns: { contractValidatedAt: true, updatedAt: true },
      }),
    });

    test("the reader gives an archived reservation's stored contract, byte for byte", async () => {
      const archived = await reservation({ archivedAt: new Date(), contract: true });
      const read = await stored.readArchivedContract(archived);
      assert.ok(read);
      assert.equal(read.document.fileName, `contract-${counter}.pdf`);
      assert.deepEqual(read.pdf, STORED_PDF);

      assert.equal(
        await stored.readArchivedContract(await reservation({ archivedAt: null, contract: true })),
        null,
        "a reservation in use is rendered as usual",
      );
      assert.equal(
        await stored.readArchivedContract(
          await reservation({ archivedAt: new Date(), contract: false }),
        ),
        null,
        "an archived reservation without a stored contract gets one rendered once",
      );
    });

    test("generateContract returns the stored contract, unvalidated and unrendered, however it is asked", async () => {
      const archived = await reservation({ archivedAt: new Date(), contract: true });
      const before = await rowsOf(archived);
      for (const regenerate of [true, false]) {
        const contract = await generate.generateContract({
          reservationId: archived,
          regenerate,
          locale: "en",
        });
        assert.equal(contract?.id, before.document?.id);
      }
      assert.deepEqual(await rowsOf(archived), before, "nothing is written");
    });
  },
);
