import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getPaymentInstructionsText,
  getPaymentInstructionsView,
} from "./util.payment-instructions";

const paymentInstructions = {
  text: "IBAN FR76 3000 4000",
  link: "https://www.paypal.com/paypalme/store",
};
const requests = {
  settings: { reservationMode: "request" as const, paymentInstructions },
  paymentProcessor: null,
};
const online = {
  settings: { reservationMode: "payment" as const, paymentInstructions },
  stripeAccountId: "acct_1",
  stripeChargesEnabled: true,
  paymentProcessor: null,
};
const paid = (amount: string) => ({
  type: "rental",
  status: "completed",
  method: "transfer",
  amount,
});
const view = (
  store: Parameters<typeof getPaymentInstructionsView>[0]["store"],
  status: string,
  payments: ReturnType<typeof paid>[] = [],
) =>
  getPaymentInstructionsView({
    store,
    reservation: { status, totalAmount: "120.00", payments },
    currency: "EUR",
  });

test("what the store wrote, the button naming its site", () => {
  assert.deepEqual(getPaymentInstructionsText(paymentInstructions), {
    text: "IBAN FR76 3000 4000",
    link: { url: "https://www.paypal.com/paypalme/store", site: "paypal.com" },
  });
  assert.deepEqual(getPaymentInstructionsText({ text: "Cash", link: null }), {
    text: "Cash",
    link: null,
  });
  for (const nothing of [null, undefined, { text: null, link: null }, { text: "", link: "" }]) {
    assert.equal(getPaymentInstructionsText(nothing), null);
  }
});

test("a letter that only looks like another shows in the site's name", () => {
  // A Cyrillic "а" in the host: its real name, never the one it imitates.
  const site = getPaymentInstructionsText({ text: null, link: "https://p\u0430ypal.com/x" })?.link
    ?.site;
  assert.match(site ?? "", /^xn--/);
});

test("shown while something is left to pay, for that amount", () => {
  assert.equal(view(requests, "confirmed")?.due, 120);
  assert.equal(view(requests, "ongoing", [paid("50.00")])?.due, 70);
  assert.equal(view(requests, "completed", [paid("50.00")])?.due, 70);
  assert.equal(view(requests, "confirmed", [paid("120.00")]), null);
  assert.equal(view({ ...requests, settings: { reservationMode: "request" } }, "confirmed"), null);
  // A balance left after a deposit paid online can be settled another way.
  assert.equal(view(online, "confirmed", [paid("36.00")])?.due, 84);
});

test("a request is told to wait for its answer; a checkout paid online is told nothing", () => {
  assert.equal(view(requests, "pending")?.onceAccepted, true);
  assert.equal(view(requests, "confirmed")?.onceAccepted, false);
  assert.equal(view(online, "pending"), null);
  // Payment mode without Stripe takes requests.
  assert.equal(view({ ...online, stripeAccountId: null }, "pending")?.onceAccepted, true);
});

test("nothing for a quote or a closed reservation", () => {
  for (const status of ["quote", "declined", "rejected", "cancelled"]) {
    assert.equal(view(requests, status), null, status);
  }
});
