import assert from "node:assert/strict";
import test from "node:test";

import { getPickupChecklist } from "./util.pickup-checklist";
import {
  readReservationLinkAction,
  reservationLinkActionHref,
  withoutReservationLinkAction,
} from "./util.reservation-link-action";

const base = {
  rentalAmount: 142.05,
  rentalPaid: 0,
  depositAmount: 950,
  depositCollected: 0,
  hasActiveAuthorization: false,
  contractSigned: false,
  contractSignatureMode: "recommended" as const,
};

test("lists the rental, the deposit and the contract still to settle", () => {
  const checklist = getPickupChecklist(base);
  assert.deepEqual(checklist.rental, { shown: true, done: false, remaining: 142.05 });
  assert.deepEqual(checklist.deposit, {
    shown: true,
    done: false,
    remaining: 950,
    authorized: false,
  });
  assert.deepEqual(checklist.contract, { shown: true, done: false, warned: true, blocking: false });
  assert.equal(checklist.hasWarnings, true);
  assert.equal(checklist.needsAcknowledgement, true);
});

test("ticks what was settled and needs no acknowledgement once all is done", () => {
  const checklist = getPickupChecklist({
    ...base,
    rentalPaid: 142.05,
    depositCollected: 950,
    contractSigned: true,
  });
  assert.equal(checklist.rental.done, true);
  assert.equal(checklist.deposit.done, true);
  assert.equal(checklist.contract.done, true);
  assert.equal(checklist.hasWarnings, false);
  assert.equal(checklist.needsAcknowledgement, false);
});

test("counts a live card hold as the deposit", () => {
  const { deposit } = getPickupChecklist({ ...base, hasActiveAuthorization: true });
  assert.equal(deposit.done, true);
  assert.equal(deposit.authorized, true);
});

test("a signature the store requires blocks the pickup, and only warns long after the end", () => {
  const required = { ...base, contractSignatureMode: "required" as const };
  assert.equal(getPickupChecklist(required).contract.blocking, true);
  const { contract, needsAcknowledgement } = getPickupChecklist({ ...required, catchUp: true });
  assert.equal(contract.blocking, false);
  assert.equal(contract.warned, true);
  assert.equal(needsAcknowledgement, true);
});

test("leaves out a deposit of zero and a contract the store does not ask for", () => {
  const checklist = getPickupChecklist({
    ...base,
    rentalPaid: 142.05,
    depositAmount: 0,
    contractSignatureMode: "optional",
  });
  assert.equal(checklist.deposit.shown, false);
  assert.equal(checklist.contract.shown, false);
  assert.equal(checklist.hasWarnings, false);
});

test("a required signature blocks: no acknowledgement can get past it", () => {
  const checklist = getPickupChecklist({
    ...base,
    rentalPaid: 142.05,
    depositCollected: 950,
    contractSignatureMode: "required",
  });
  assert.equal(checklist.contract.blocking, true);
  assert.equal(checklist.hasWarnings, true);
  assert.equal(checklist.needsAcknowledgement, false);
});

test("reads the remaining amount in whole cents", () => {
  const { rental } = getPickupChecklist({ ...base, rentalAmount: 0.3, rentalPaid: 0.1 });
  assert.equal(rental.remaining, 0.2);
});

test("a link action round-trips through the address and leaves it", () => {
  const href = reservationLinkActionHref("abc", "deposit");
  assert.equal(href, "/dashboard/reservations/abc?action=deposit");
  assert.equal(readReservationLinkAction("?action=deposit"), "deposit");
  assert.equal(readReservationLinkAction("?action=delete"), null);
  assert.equal(withoutReservationLinkAction("?action=damage&tab=1"), "?tab=1");
  assert.equal(withoutReservationLinkAction("?action=rental"), "");
});
