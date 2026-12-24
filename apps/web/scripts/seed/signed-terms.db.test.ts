import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// A seeded reservation signed at the counter reads signed, on the terms it was
// seeded with, as one a customer signed; another store's is left as it is.

const require = createRequire(import.meta.url);

describe("seeded signatures (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let seeded: typeof import("./signed-terms");
  let contracts: typeof import("@louez/api/services/signed-documents");

  before(async () => {
    database = await createTestDatabase("seeded_signed_terms");
    louezDb = await import("@louez/db");
    seeded = await import("./signed-terms");
    contracts = require("@louez/api/services/signed-documents");
    for (const storeId of ["store_seeded", "store_other"]) {
      await louezDb.db.insert(louezDb.customers).values({
        id: `cus_${storeId}`,
        storeId,
        email: `renter@${storeId}.test`,
        firstName: "Renter",
        lastName: "Test",
      });
    }
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  async function signedReservation(storeId: string) {
    const id = `res_${storeId}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId,
      customerId: `cus_${storeId}`,
      number: id,
      status: "completed",
      startDate: new Date("2030-06-01T09:00:00.000Z"),
      endDate: new Date("2030-06-03T09:00:00.000Z"),
      subtotalAmount: "70.00",
      depositAmount: "0.00",
      totalAmount: "70.00",
      signedAt: new Date("2030-05-30T09:00:00.000Z"),
      signatureMethod: "in_store",
    });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: `itm_${storeId}`,
      reservationId: id,
      productId: null,
      isCustomItem: true,
      quantity: 1,
      unitPrice: "70.00",
      depositPerUnit: "0.00",
      totalPrice: "70.00",
      productSnapshot: { name: "Kayak", description: null, images: [] },
    });
    return id;
  }

  test("a seeded signature reads signed on the terms it was seeded with", async () => {
    const id = await signedReservation("store_seeded");
    const other = await signedReservation("store_other");
    assert.equal((await contracts.readContractState(id))?.status, "outdated", "its terms unknown");

    await seeded.recordSeededSignedTerms(louezDb.db, "store_seeded");

    assert.equal((await contracts.readContractState(id))?.status, "signed");
    assert.equal((await contracts.readContractState(other))?.status, "outdated");
  });
});
