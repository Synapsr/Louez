import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The number a contract is given, and keeps. The page itself is a stub that
// hands over the number printed on it.

const PRINTED_KEY = "__louezContractNumberTestPrinted";
const STUBS: Record<string, string> = {
  "@react-pdf/renderer":
    'export async function renderToBuffer() { return Buffer.from("%PDF-1.4"); }\n',
  "./contract": `export function ContractDocument(props) {
    globalThis[${JSON.stringify(PRINTED_KEY)}] = props.document.number;
    return null;
  }\n`,
  "./image-utils": "export async function readStoreLogoForPdf() { return null; }\n",
};
const STUB_SCHEME = "louez-contract-number-test:";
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

const STORE = "store_contract_number";
const CUSTOMER = "cus_contract_number";

describe("a contract's number (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let generate: typeof import("./generate");
  let counter = 0;

  before(async () => {
    database = await createTestDatabase("contract_number");
    louezDb = await import("@louez/db");
    // Loaded before the module mocks below, past which "server-only" is no longer stubbed.
    await import("./contract-i18n");
    // packages/api is ES modules: its services need the CommonJS packages' names by hand.
    await import("@louez/mcp/testing/cjs-named-exports");
    generate = await import("./generate");
    await louezDb.db
      .insert(louezDb.stores)
      .values({ id: STORE, userId: "owner", name: "Contracts", slug: "contract-number" });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "renter@example.test",
      firstName: "Renter",
      lastName: "Test",
    });
  });

  after(async () => {
    Reflect.deleteProperty(globalThis, PRINTED_KEY);
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  const moveStoreTo = (timezone: string) =>
    louezDb.db
      .update(louezDb.stores)
      .set({ settings: { reservationMode: "request", advanceNoticeMinutes: 0, timezone } })
      .where(eq(louezDb.stores.id, STORE));

  async function reservation() {
    const id = `res_ctr_number_${++counter}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id,
      status: "confirmed",
      startDate: new Date("2031-02-01T09:00:00.000Z"),
      endDate: new Date("2031-02-03T09:00:00.000Z"),
      subtotalAmount: "70.00",
      depositAmount: "0.00",
      totalAmount: "70.00",
    });
    return id;
  }

  /** The contract's number as recorded, after checking that its page prints the same. */
  async function numberAt(instant: string, reservationId: string, regenerate = false) {
    mock.timers.enable({ apis: ["Date"], now: new Date(instant) });
    try {
      const contract = await generate.generateContract({ reservationId, regenerate, locale: "en" });
      assert.equal(Reflect.get(globalThis, PRINTED_KEY), contract?.number);
      return contract?.number;
    } finally {
      mock.timers.reset();
    }
  }

  test("no number is given twice when the store changes its time zone around New Year", async () => {
    await moveStoreTo("America/Los_Angeles");
    assert.equal(await numberAt("2030-12-31T20:00:00Z", await reservation()), "2030-0001");
    assert.equal(await numberAt("2030-12-31T21:00:00Z", await reservation()), "2030-0002");

    // 1 January in Tokyo, still 31 December in Los Angeles.
    await moveStoreTo("Asia/Tokyo");
    const first = await reservation();
    assert.equal(await numberAt("2031-01-01T01:00:00Z", first), "2031-0001");

    await moveStoreTo("America/Los_Angeles");
    assert.equal(await numberAt("2031-01-01T02:00:00Z", await reservation()), "2030-0003");
    assert.equal(await numberAt("2031-01-02T18:00:00Z", await reservation()), "2031-0002");

    // Rendered again, a contract keeps the number it was given.
    assert.equal(await numberAt("2031-01-03T18:00:00Z", first, true), "2031-0001");
  });
});
