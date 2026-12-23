import assert from "node:assert/strict";
import { test } from "node:test";

import { getRentalPaid } from "@louez/utils";

import type { Reservation } from "./reservations-types";
import { getDepositReading, getPaymentStatus, getTodayOperation } from "./reservations-utils";

const createReservation = (overrides: Partial<Reservation>): Reservation => ({
  id: "reservation-1",
  number: "R-1",
  status: "confirmed",
  startDate: new Date("2026-06-01T10:00:00Z"),
  endDate: new Date("2026-06-02T10:00:00Z"),
  subtotalAmount: "100.00",
  depositAmount: "0.00",
  totalAmount: "100.00",
  customer: {
    id: "customer-1",
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
  },
  items: [
    {
      id: "item-1",
      quantity: 1,
      isCustomItem: false,
      productSnapshot: { name: "Videoprojecteur" },
      product: {
        id: "product-1",
        name: "Videoprojecteur",
      },
    },
  ],
  payments: [],
  currency: "EUR",
  ...overrides,
  // As the server reads it for the list (`getRentalPaid`), in a euro reservation.
  rentalPaid: overrides.rentalPaid ?? getRentalPaid(overrides.payments ?? [], "EUR").toFixed(2),
});

test("reservation list payment status ignores uncollected deposit", () => {
  const status = getPaymentStatus(
    createReservation({
      subtotalAmount: "31.00",
      depositAmount: "200.00",
      totalAmount: "31.00",
      payments: [
        {
          id: "payment-1",
          amount: "31.00",
          type: "rental",
          method: "stripe",
          status: "completed",
        },
      ],
    }),
  );

  assert.equal(status.status, "paid");
  assert.equal(status.rentalPaid, 31);
  assert.equal(status.totalDue, 31);
});

test("reservation list payment status ignores deposit collections", () => {
  const status = getPaymentStatus(
    createReservation({
      subtotalAmount: "31.00",
      depositAmount: "200.00",
      totalAmount: "31.00",
      payments: [
        {
          id: "payment-1",
          amount: "200.00",
          type: "deposit",
          method: "card",
          status: "completed",
        },
      ],
    }),
  );

  assert.equal(status.status, "unpaid");
  assert.equal(status.rentalPaid, 0);
});

test("reservation list payment status keeps partial for rental payments only", () => {
  const status = getPaymentStatus(
    createReservation({
      subtotalAmount: "100.00",
      depositAmount: "200.00",
      totalAmount: "100.00",
      payments: [
        {
          id: "payment-1",
          amount: "40.00",
          type: "rental",
          method: "cash",
          status: "completed",
        },
        {
          id: "payment-2",
          amount: "200.00",
          type: "deposit",
          method: "card",
          status: "completed",
        },
      ],
    }),
  );

  assert.equal(status.status, "partial");
  assert.equal(status.rentalPaid, 40);
  assert.equal(status.totalDue, 100);
});

test("reservation list payment status reads the total as stored: its tax is never taken for the deposit", () => {
  // 100 before tax, 20 of tax on top, a deposit of 20; 100 of rental paid.
  const status = getPaymentStatus(
    createReservation({
      subtotalAmount: "100.00",
      depositAmount: "20.00",
      totalAmount: "120.00",
      payments: [
        {
          id: "payment-1",
          amount: "100.00",
          type: "rental",
          method: "stripe",
          status: "completed",
        },
      ],
    }),
  );

  assert.equal(status.status, "partial");
  assert.equal(status.totalDue, 120);
});

test("reservation list payment status: a total of zero is paid with nothing", () => {
  const status = getPaymentStatus(
    createReservation({ subtotalAmount: "20.00", depositAmount: "50.00", totalAmount: "0.00" }),
  );

  assert.equal(status.status, "paid");
  assert.equal(status.totalDue, 0);
});

test("reservation list payment status subtracts refunds and ignores Stripe refund rows", () => {
  const manualRefund = getPaymentStatus(
    createReservation({
      payments: [
        { id: "payment-1", amount: "100.00", type: "rental", method: "cash", status: "completed" },
        {
          id: "payment-2",
          amount: "30.00",
          type: "rental",
          method: "cash",
          status: "completed",
          refundOfPaymentId: "payment-1",
        },
      ],
    }),
  );
  assert.equal(manualRefund.rentalPaid, 70);
  assert.equal(manualRefund.status, "partial");

  // Stripe brings the charge down to its net amount and adds a positive refund row.
  const stripeRefund = getPaymentStatus(
    createReservation({
      payments: [
        {
          id: "payment-1",
          amount: "70.00",
          type: "rental",
          method: "stripe",
          status: "completed",
          stripePaymentIntentId: "pi_1",
          stripeCheckoutSessionId: null,
        },
        {
          id: "payment-2",
          amount: "30.00",
          type: "rental",
          method: "stripe",
          status: "completed",
          stripeRefundId: "re_1",
          stripePaymentIntentId: null,
          stripeCheckoutSessionId: null,
        },
      ],
    }),
  );
  assert.equal(stripeRefund.rentalPaid, 70);
  assert.equal(stripeRefund.status, "partial");
});

test("reservation list payment status: a request shows it, a quote or a closed reservation none", () => {
  const paid = { rentalPaid: "100.00" };
  assert.equal(getPaymentStatus(createReservation({ ...paid, status: "pending" })).status, "paid");
  assert.equal(getPaymentStatus(createReservation({ status: null })).status, "unpaid");
  for (const status of ["quote", "cancelled", "rejected", "declined"] as const) {
    const reading = getPaymentStatus(createReservation({ ...paid, status }));
    assert.equal(reading.status, null);
    // What was paid still reads, for the badge's detail.
    assert.equal(reading.rentalPaid, 100);
  }
});

test("a list row reads its deposit apart from its rental, a request as a booking", () => {
  const deposit = { depositAmount: "200.00" };
  assert.equal(getDepositReading(createReservation(deposit)).badge, "depositToCollect");
  assert.equal(
    getDepositReading(createReservation({ ...deposit, status: "pending" })).badge,
    "depositToCollect",
  );
  assert.equal(getDepositReading(createReservation({ ...deposit, status: "quote" })).badge, null);

  const held = getDepositReading(
    createReservation({
      ...deposit,
      status: "completed",
      payments: [
        { id: "payment-1", amount: "200.00", type: "deposit", method: "card", status: "completed" },
      ],
    }),
  );
  assert.equal(held.badge, "depositToReturn");
  assert.equal(held.depositCollected, 200);
  assert.equal(held.depositStillToReturn, 200);
  // The rental, unpaid, is the payment column's: the deposit reads on its own.
  assert.equal(getDepositReading(createReservation({})).badge, null);
});

test("today list: a departure and a return of the day, on the store clock", () => {
  const now = new Date("2026-11-20T10:00:00Z");
  const tz = "Europe/Paris";
  const leaves = {
    status: "confirmed" as const,
    startDate: new Date("2026-11-20T16:00:00Z"),
    endDate: new Date("2026-11-23T11:00:00Z"),
  };
  const comesBack = {
    status: "ongoing" as const,
    startDate: new Date("2026-11-17T09:00:00Z"),
    endDate: new Date("2026-11-20T17:00:00Z"),
  };
  assert.equal(getTodayOperation(leaves, now, tz), "departure");
  assert.equal(getTodayOperation(comesBack, now, tz), "return");
  // Done stays what it was: picked up, returned.
  assert.equal(getTodayOperation({ ...leaves, status: "ongoing" }, now, tz), "departure");
  assert.equal(getTodayOperation({ ...comesBack, status: "completed" }, now, tz), "return");
  // 23:30 UTC on the 19th is already the 20th in Paris.
  assert.equal(
    getTodayOperation({ ...leaves, startDate: new Date("2026-11-19T23:30:00Z") }, now, tz),
    "departure",
  );
});

test("today list: out and back the same day, the return once it is out", () => {
  const now = new Date("2026-11-20T10:00:00Z");
  const sameDay = {
    startDate: new Date("2026-11-20T08:00:00Z"),
    endDate: new Date("2026-11-20T17:00:00Z"),
  };
  assert.equal(getTodayOperation({ ...sameDay, status: "confirmed" }, now, "UTC"), "departure");
  assert.equal(getTodayOperation({ ...sameDay, status: "ongoing" }, now, "UTC"), "return");
});

test("today list: off its dates, the status tells what was done today", () => {
  const now = new Date("2026-11-20T10:00:00Z");
  const offDates = {
    startDate: new Date("2026-11-18T08:00:00Z"),
    endDate: new Date("2026-11-22T17:00:00Z"),
  };
  assert.equal(getTodayOperation({ ...offDates, status: "ongoing" }, now, "UTC"), "departure");
  assert.equal(getTodayOperation({ ...offDates, status: "completed" }, now, "UTC"), "return");
});

test("today list: no operation for a quote or a closed reservation", () => {
  const now = new Date("2026-11-20T10:00:00Z");
  const dates = {
    startDate: new Date("2026-11-20T08:00:00Z"),
    endDate: new Date("2026-11-21T17:00:00Z"),
  };
  assert.equal(getTodayOperation({ ...dates, status: "quote" }, now, "UTC"), null);
  assert.equal(getTodayOperation({ ...dates, status: "cancelled" }, now, "UTC"), null);
});

test("a leftover below the currency minor unit is settled: a ¥100.60 total with ¥100 paid shows paid", () => {
  const status = getPaymentStatus(
    createReservation({ currency: "JPY", totalAmount: "100.60", rentalPaid: "100.00" }),
  );
  assert.equal(status.status, "paid");
});
