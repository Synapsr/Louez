import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The archive takes a closed reservation out of the dashboard's daily list and
// its planning, never out of the store's records: the reservations and
// payments exports hold an archived reservation and its money as they hold any
// other.

const STORE = "store_export_archive";
const CUSTOMER = "cus_export_archive";
const CREATED_AT = new Date("2030-06-01T09:00:00.000Z");
const RANGE = {
  startDate: new Date("2030-01-01T00:00:00.000Z"),
  endDate: new Date("2030-12-31T23:59:59.000Z"),
};

describe("exports of archived reservations (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let exports: typeof import("./queries");

  before(async () => {
    database = await createTestDatabase("export_archive");
    louezDb = await import("@louez/db");
    exports = await import("./queries");
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "renter@example.test",
      firstName: "Renter",
      lastName: "Test",
    });
    for (const [id, archivedAt] of [
      ["res_exp_archived", new Date("2030-07-01T10:00:00.000Z")],
      ["res_exp_active", null],
    ] as const) {
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "completed",
        startDate: CREATED_AT,
        endDate: new Date("2030-06-03T09:00:00.000Z"),
        subtotalAmount: "70.00",
        depositAmount: "0.00",
        totalAmount: "70.00",
        archivedAt,
        createdAt: CREATED_AT,
      });
      await louezDb.db.insert(louezDb.payments).values({
        id: `pay_${id.slice(4)}`,
        reservationId: id,
        amount: "70.00",
        type: "rental",
        method: "cash",
        status: "completed",
        currency: "EUR",
        paidAt: CREATED_AT,
        createdAt: CREATED_AT,
      });
    }
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  test("the reservations export holds the archived reservation", async () => {
    const data = await exports.queryExportData(STORE, {
      type: "reservations",
      format: "json",
      ...RANGE,
    });
    assert.deepEqual(data.json.map((row) => row.id).sort(), ["res_exp_active", "res_exp_archived"]);
    assert.equal(data.rows.length, 2);
  });

  test("the reservations export ends with the late fees owed, apart from the total", async () => {
    const fee = {
      reservationId: "res_exp_active",
      storeId: STORE,
      dueAt: new Date("2030-06-03T09:00:00.000Z"),
      returnedAt: new Date("2030-06-04T09:00:00.000Z"),
      computedAmount: "45.00",
      currency: "EUR",
    };
    await louezDb.db.insert(louezDb.reservationLateFees).values([
      { ...fee, amount: "45.00" },
      { ...fee, amount: "15.00", cancelledAt: new Date("2030-06-05T09:00:00.000Z") },
    ]);
    const data = await exports.queryExportData(STORE, {
      type: "reservations",
      format: "csv",
      ...RANGE,
    });
    assert.equal(data.headers.at(-1), "Late Fees");
    const active = data.json.findIndex((row) => row.id === "res_exp_active");
    assert.equal(data.rows[active]?.at(-1), "45.00");
    assert.equal(data.rows[1 - active]?.at(-1), "0.00");
    assert.equal(data.json[active]?.totalAmount, "70.00");
  });

  test("the payments export holds its payment", async () => {
    const data = await exports.queryExportData(STORE, {
      type: "payments",
      format: "json",
      ...RANGE,
    });
    assert.deepEqual(data.json.map((row) => row.paymentId).sort(), [
      "pay_exp_active",
      "pay_exp_archived",
    ]);
  });
});
