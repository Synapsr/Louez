import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// tsx loads this package as CommonJS, whose `export *` names ESM cannot see.
const utils: Record<string, unknown> = createRequire(import.meta.url)("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

// The numbers a store gives year after year (`YYYY-NNNN`): the next one follows
// the highest given under the year, whenever and in whichever zone it was given.

const STORE = "store_yearly";
const OTHER = "store_yearly_other";

describe("yearly numbers (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orm: typeof import("drizzle-orm");
  let service: typeof import("./yearly-number");
  let counter = 0;

  before(async () => {
    database = await createTestDatabase("api_yearly_number");
    louezDb = await import("@louez/db");
    orm = await import("drizzle-orm");
    service = await import("./yearly-number");
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  const give = (number: string, createdAt: Date, storeId = STORE) =>
    louezDb.db.insert(louezDb.reservations).values({
      id: `res_yearly_${++counter}`,
      storeId,
      customerId: "cus_yearly",
      number,
      startDate: createdAt,
      endDate: createdAt,
      subtotalAmount: "0.00",
      depositAmount: "0.00",
      totalAmount: "0.00",
      createdAt,
    });

  const next = async (timezone: string, now: Date) => {
    const numbers = service.yearlyNumbers(louezDb.reservations.number, timezone, now);
    const [last] = await louezDb.db
      .select({ sequence: numbers.highest })
      .from(louezDb.reservations)
      .where(orm.and(orm.eq(louezDb.reservations.storeId, STORE), numbers.given));
    return numbers.after(last?.sequence);
  };

  test("no number is given twice when the store changes its time zone around New Year", async () => {
    // 1 January 2031 at 10:00 in Tokyo, still 31 December at 17:00 in Los Angeles.
    const newYear = new Date("2031-01-01T01:00:00.000Z");
    assert.equal(await next("Asia/Tokyo", newYear), "2031-0001");
    await give("2031-0001", newYear);
    assert.equal(await next("Asia/Tokyo", newYear), "2031-0002");

    // Moved to Los Angeles, the store is back in 2030, then enters 2031 again.
    assert.equal(await next("America/Los_Angeles", newYear), "2030-0001");
    assert.equal(
      await next("America/Los_Angeles", new Date("2031-01-02T18:00:00.000Z")),
      "2031-0002",
    );
  });

  test("follows the highest number, past gaps and past 9999", async () => {
    const now = new Date("2032-06-01T12:00:00.000Z");
    await give("2032-0002", now);
    await give("2032-9999", now);
    assert.equal(await next("UTC", now), "2032-10000");
    await give("2032-10000", now);
    assert.equal(await next("UTC", now), "2032-10001");
  });

  test("reads neither another store's numbers nor numbers of another form", async () => {
    const now = new Date("2033-06-01T12:00:00.000Z");
    await give("2033-0040", now, OTHER);
    await give("R3306-0050", now);
    await give("2033-0060-B", now);
    assert.equal(await next("UTC", now), "2033-0001");
  });
});
