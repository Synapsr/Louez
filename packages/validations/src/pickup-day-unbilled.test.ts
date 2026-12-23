import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { pickupDayUnbilledRuleSchema } from "./pickup-day-unbilled";
import { createReservationInputSchema, storefrontPromoValidateInputSchema } from "./reservation";

describe("pickupDayUnbilledRuleSchema", () => {
  test("takes a 24-hour HH:MM time, 16:00 by default", () => {
    assert.deepEqual(pickupDayUnbilledRuleSchema.parse({ enabled: true }), {
      enabled: true,
      cutoffTime: "16:00",
    });
    for (const cutoffTime of ["00:00", "09:30", "16:00", "23:59"]) {
      assert.equal(
        pickupDayUnbilledRuleSchema.safeParse({ enabled: true, cutoffTime }).success,
        true,
      );
    }
  });

  test("refuses anything else", () => {
    for (const cutoffTime of ["24:00", "16:60", "9:00", "16h00", "16:00:00", " 16:00", ""]) {
      assert.equal(
        pickupDayUnbilledRuleSchema.safeParse({ enabled: true, cutoffTime }).success,
        false,
        cutoffTime,
      );
    }
  });
});

describe("a storefront payload", () => {
  const line = {
    productId: "prd_kayak",
    quantity: 1,
    // Friday 17:00 to Sunday 18:00, Paris.
    startDate: "2030-07-05T15:00:00.000Z",
    endDate: "2030-07-07T16:00:00.000Z",
  };
  const checkout = {
    storeId: "store_evening",
    customer: { email: "ada@example.test", firstName: "Ada", lastName: "Lovelace" },
    items: [{ ...line, unitPrice: 0, depositPerUnit: 0 }],
    subtotalAmount: 0,
    depositAmount: 0,
    totalAmount: 0,
  };
  const promo = { code: "SUMMER", lines: [line] };

  test("leaves the pickup day to the store's rule", () => {
    assert.equal(createReservationInputSchema.safeParse(checkout).success, true);
    assert.equal(storefrontPromoValidateInputSchema.safeParse(promo).success, true);
  });

  test("cannot force it, on the cart or on a line, whatever the value", () => {
    for (const value of [true, false]) {
      for (const payload of [
        { ...checkout, pickupDayUnbilled: value },
        { ...checkout, items: [{ ...checkout.items[0], pickupDayUnbilled: value }] },
      ]) {
        assert.equal(createReservationInputSchema.safeParse(payload).success, false);
      }
      for (const payload of [
        { ...promo, pickupDayUnbilled: value },
        { ...promo, lines: [{ ...line, pickupDayUnbilled: value }] },
      ]) {
        assert.equal(storefrontPromoValidateInputSchema.safeParse(payload).success, false);
      }
    }
  });
});
