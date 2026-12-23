import assert from "node:assert/strict";
import test from "node:test";

import { hasLiveDepositAuthorization } from "@/lib/reservations/util.payment-status";

import type { CustomerReservationBalance } from "./customer-detail.types";
import {
  getCustomerStats,
  getLastRentalStart,
  getReservationBalance,
  isReservationOwing,
  splitCustomerHistory,
} from "./util.customer-stats";

const balance = (overrides: Partial<CustomerReservationBalance> = {}) => ({
  rentalAmount: 100,
  rentalPaid: 0,
  rentalRemaining: 100,
  depositAmount: 0,
  depositCollected: 0,
  depositReturned: 0,
  ...overrides,
});

test("a reservation's balance counts rental payments received, refunds and deposits apart", () => {
  const result = getReservationBalance(
    {
      status: "completed",
      totalAmount: "171.50",
      depositAmount: "200.00",
      currency: null,
      payments: [
        { id: "p1", type: "rental", status: "completed", amount: "80.00", method: "cash" },
        // A manual refund of part of it.
        {
          id: "p2",
          type: "rental",
          status: "completed",
          amount: "20.00",
          method: "cash",
          refundOfPaymentId: "p1",
        },
        // Still in progress, and in another currency: neither counts.
        { id: "p3", type: "rental", status: "pending", amount: "50.00", method: "stripe" },
        {
          id: "p4",
          type: "rental",
          status: "completed",
          amount: "10.00",
          method: "stripe",
          currency: "USD",
          stripePaymentIntentId: "pi_1",
          stripeCheckoutSessionId: null,
        },
        { id: "p5", type: "deposit", status: "completed", amount: "50.00", method: "cash" },
        // Paid for a late return: it settles that alone, never the rental.
        { id: "p6", type: "late_fee", status: "completed", amount: "15.00", method: "cash" },
      ],
      lateFees: [
        { amount: "45.00", cancelledAt: null },
        { amount: "30.00", cancelledAt: new Date("2030-06-02T10:00:00Z") },
      ],
    },
    "EUR",
  );
  assert.deepEqual(result, {
    rentalAmount: 171.5,
    rentalPaid: 60,
    rentalRemaining: 111.5,
    depositAmount: 200,
    depositCollected: 50,
    depositReturned: 0,
    lateFeeDue: 30,
  });
});

test("total spent is the payments received; the average divides it by the paid reservations", () => {
  assert.deepEqual(
    getCustomerStats([
      { status: "completed", balance: balance({ rentalPaid: 100, rentalRemaining: 0 }) },
      { status: "cancelled", balance: balance({ rentalPaid: 20, rentalRemaining: 80 }) },
      { status: "confirmed", balance: balance() },
      { status: "pending" },
    ]),
    { totalReservations: 4, completedReservations: 1, totalSpent: 120, avgOrderValue: 60 },
  );
  assert.deepEqual(getCustomerStats([]), {
    totalReservations: 0,
    completedReservations: 0,
    totalSpent: 0,
    avgOrderValue: 0,
  });
});

test("the last rental is the latest start of a rental that began", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  assert.deepEqual(
    getLastRentalStart(
      [
        { status: "completed", startDate: new Date("2026-03-01") },
        { status: "ongoing", startDate: new Date("2026-11-18") },
        { status: "cancelled", startDate: new Date("2026-11-19") },
        { status: "confirmed", startDate: new Date("2027-01-08") },
      ],
      now,
    ),
    new Date("2026-11-18"),
  );
  assert.equal(
    getLastRentalStart([{ status: "confirmed", startDate: new Date("2027-01-08") }], now),
    null,
  );
});

test("the history splits what is to come, soonest first, from what is over, latest first", () => {
  const at = (day: string) => new Date(`2026-${day}T10:00:00Z`);
  const { upcoming, past } = splitCustomerHistory([
    { id: "a", status: "completed", startDate: at("03-01") },
    { id: "b", status: "confirmed", startDate: at("12-22") },
    { id: "c", status: "quote", startDate: at("12-08") },
    { id: "d", status: "declined", startDate: at("06-01") },
    { id: "e", status: "ongoing", startDate: at("11-18") },
    { id: "f", status: "cancelled", startDate: at("09-01") },
    { id: "g", status: "pending", startDate: at("12-30") },
    { id: "h", status: "rejected", startDate: at("10-01") },
  ]);
  assert.deepEqual(
    upcoming.map((reservation) => reservation.id),
    ["e", "c", "b", "g"],
  );
  assert.deepEqual(
    past.map((reservation) => reservation.id),
    ["h", "f", "d", "a"],
  );
});

test("a reservation owes while its rental or deposit is short, never once closed or as a quote", () => {
  assert.equal(isReservationOwing({ status: "confirmed", balance: balance() }), true);
  assert.equal(
    isReservationOwing({
      status: "confirmed",
      balance: balance({ rentalPaid: 100, rentalRemaining: 0, depositAmount: 50 }),
    }),
    true,
  );
  assert.equal(
    isReservationOwing({
      status: "ongoing",
      balance: balance({ rentalPaid: 100, rentalRemaining: 0 }),
    }),
    false,
  );
  assert.equal(isReservationOwing({ status: "quote", balance: balance() }), false);
  assert.equal(isReservationOwing({ status: "completed", balance: balance() }), false);
  assert.equal(isReservationOwing({ status: "confirmed" }), false);
});

test("a live deposit hold stands for the deposit; an expired one leaves it owed", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  const depositShort = { rentalPaid: 100, rentalRemaining: 0, depositAmount: 50 };
  const live = hasLiveDepositAuthorization(
    { depositStatus: "authorized", depositAuthorizationExpiresAt: new Date("2026-11-25") },
    now,
  );
  const expired = hasLiveDepositAuthorization(
    { depositStatus: "authorized", depositAuthorizationExpiresAt: new Date("2026-11-19") },
    now,
  );
  assert.equal(
    isReservationOwing({
      status: "confirmed",
      balance: balance({ ...depositShort, depositAuthorized: live }),
    }),
    false,
  );
  assert.equal(
    isReservationOwing({
      status: "confirmed",
      balance: balance({ ...depositShort, depositAuthorized: expired }),
    }),
    true,
  );
  // The hold covers only the deposit: a rental still short is owed.
  assert.equal(
    isReservationOwing({
      status: "confirmed",
      balance: balance({ depositAmount: 50, depositAuthorized: true }),
    }),
    true,
  );
});
