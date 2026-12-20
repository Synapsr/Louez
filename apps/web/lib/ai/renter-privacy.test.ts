import assert from "node:assert/strict";
import { test } from "node:test";

import { renterForAssistant, reservationForAssistant } from "./renter-privacy";

const customer = {
  id: "c1",
  customerType: "individual" as const,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  phone: "+33600000000",
  companyName: null,
  companyNumber: null,
  vatNumber: null,
  address: "1 rue de Brest",
  city: "Brest",
  postalCode: "29200",
  country: "FR",
};

test("a renter reaches the assistant by name only", () => {
  assert.deepEqual(renterForAssistant(customer), {
    id: "c1",
    customerType: "individual",
    firstName: "Ada",
    lastName: "Lovelace",
    companyName: null,
  });
});

test("a reservation keeps its details, not its renter's contact details or saved card", () => {
  const shared = reservationForAssistant({
    id: "r1",
    number: "2030-0002",
    deliveryAddress: "1 rue de Brest",
    stripePaymentMethodId: "pm_123",
    customer,
  });
  assert.deepEqual(shared, {
    id: "r1",
    number: "2030-0002",
    deliveryAddress: "1 rue de Brest",
    customer: renterForAssistant(customer),
  });
  assert.equal(JSON.stringify(shared).includes("ada@example.com"), false);
});

test("a reservation read without customers access stays without a customer", () => {
  assert.equal(
    reservationForAssistant({ id: "r1", stripePaymentMethodId: null, customer: null }).customer,
    null,
  );
});
