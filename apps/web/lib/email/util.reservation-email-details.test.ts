import assert from "node:assert/strict";
import { test } from "node:test";

import {
  toReservationEmailDetails,
  toReservationEmailProps,
} from "./util.reservation-email-details";

// A stored reservation row, its other columns included: only what an e-mail
// states is passed on.
const row = {
  id: "res_1",
  internalNotes: "Call before delivering",
  subtotalAmount: "390.00",
  totalAmount: "641.09",
  depositAmount: "500.00",
  discountAmount: "10.00",
  deliveryFee: "154.24",
  taxRate: "20.00",
  subtotalExclTax: "534.24",
  taxAmount: "106.85",
  taxDisplayMode: "exclusive" as const,
  outboundMethod: "address",
  returnMethod: "store",
  deliveryOption: "delivery",
  deliveryAddress: "5 rue des Goélands",
  deliveryCity: "Quimper",
  deliveryPostalCode: "29000",
  returnAddress: null,
  returnCity: null,
  returnPostalCode: null,
  pickupLocationSnapshot: null,
  returnLocationSnapshot: null,
};

test("a stored row reads as the amounts and places its e-mails state, nothing else", () => {
  const details = toReservationEmailDetails(row);
  assert.deepEqual(details, {
    subtotalAmount: 390,
    totalAmount: 641.09,
    depositAmount: 500,
    discountAmount: 10,
    deliveryFee: 154.24,
    taxRate: 20,
    subtotalExclTax: 534.24,
    taxAmount: 106.85,
    taxDisplayMode: "exclusive",
    outboundMethod: "address",
    returnMethod: "store",
    deliveryOption: "delivery",
    deliveryAddress: "5 rue des Goélands",
    deliveryCity: "Quimper",
    deliveryPostalCode: "29000",
    returnAddress: null,
    returnCity: null,
    returnPostalCode: null,
    pickupLocationSnapshot: null,
    returnLocationSnapshot: null,
    placesRecorded: true,
  });
  assert.ok(!("internalNotes" in details));
});

test("the template props name the amounts as the templates do", () => {
  const props = toReservationEmailProps(toReservationEmailDetails(row));
  assert.equal(props.subtotal, 390);
  assert.equal(props.total, 641.09);
  assert.equal(props.deposit, 500);
  assert.equal(props.discountAmount, 10);
  assert.equal(props.deliveryFee, 154.24);
  assert.equal(props.deliveryAddress, "5 rue des Goélands");
  assert.ok(!("id" in props));
});

test("a row with no delivery, discount or tax reads as none", () => {
  const details = toReservationEmailDetails({
    subtotalAmount: "120.00",
    totalAmount: "120.00",
    depositAmount: "0.00",
  });
  assert.equal(details.deliveryFee, null);
  assert.equal(details.discountAmount, null);
  assert.equal(details.taxAmount, null);
  assert.equal(details.depositAmount, 0);
  assert.equal(details.outboundMethod, null);
});

test("a row without any fulfillment field did not record its places; one empty field did", () => {
  const amounts = { subtotalAmount: "120.00", totalAmount: "120.00", depositAmount: "0.00" };
  assert.equal(toReservationEmailDetails(amounts).placesRecorded, false);
  assert.equal(
    toReservationEmailDetails({ ...amounts, outboundMethod: null }).placesRecorded,
    true,
  );
  assert.equal(
    toReservationEmailDetails({ ...amounts, returnMethod: "store" }).placesRecorded,
    true,
  );
  assert.equal(
    toReservationEmailProps(toReservationEmailDetails(amounts)).placesRecorded,
    false,
    "handed to the template",
  );
});
