import {
  cancelReservationReturnInput,
  cancelReservationReturnOutput,
  listReservationReturnsInput,
  listReservationReturnsOutput,
  recordReservationReturnInput,
  recordReservationReturnOutput,
} from "../../contracts/reservation-returns";
import { reservationErrors } from "../../contracts/reservations";
import { approvalAsked, restApprovalAsked } from "../../platform/approval-help";
import type { Consequences } from "../../platform/approval-rule";
import { reservationLinks } from "../../platform/links";
import { allows, type ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { hidesTestReservation } from "../../platform/test-reservation-visibility";
import {
  cancelReservationReturn,
  listReservationReturns,
  recordReservationReturn,
  type CancelReturnPreview,
  type RecordReturnPreview,
  type ReturnCaller,
} from "../../services/reservation-returns";
import { confirmUnderLock, mayRead, type ProductContext } from "./product-context";

/**
 * Partial returns, on every transport: the dashboard (RPC),
 * `/api/v1/reservations/{id}/returns` (OpenAPI) and the `reservations_*_return`
 * MCP tools. The logic is in services/reservation-returns.ts; this file holds
 * the contract, the rights and the confirmations.
 */

const RESERVATIONS_WRITE: ProcedureScope = { domain: "reservations", level: "write" };

const returnCaller = (context: ProductContext): ReturnCaller => ({
  storeId: context.actor.storeId,
  userId: context.actor.credential.userId,
  credential: { kind: context.actor.credential.kind, id: context.actor.credential.id },
  transport: context.actor.transport,
  customers: mayRead(context, "customers"),
  manageUnits: allows(context.actor.role, context.actor.credential.scopes, {
    domain: "products",
    level: "write",
  }),
  store: {
    id: context.store.id,
    name: context.store.name,
    slug: context.store.slug,
    ownerUserId: context.store.userId,
  },
  ports: context.ports,
});

/** A test reservation the caller may not see answers as an id the store does not have. */
async function refuseHiddenTestReservation(context: ProductContext, id: string) {
  if (await hidesTestReservation(context.actor, id)) throw reservationErrors.notFound(id);
}

const withLinks = <T extends { reservationId: string }>(context: ProductContext, answer: T) => ({
  ...answer,
  links: reservationLinks(context.ports.urls, context.store, { id: answer.reservationId }),
});

/**
 * The confirmation of a return, bound to what its preview shows (the lines
 * and units that come back, the maintenance, the message) and to where the
 * message goes. A return recorded or undone since voids the token.
 */
const recordConfirmation = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: RecordReturnPreview) => {
      const { summary: _summary, recipientsHash, returnsHash, ...details } = preview;
      return {
        state: { ...details, recipientsHash, returnsHash },
        details,
        consequences: recordConsequences(preview),
      };
    },
    RESERVATIONS_WRITE,
  );

/** A return the store can undo; a message to the customer when one goes. */
function recordConsequences(preview: RecordReturnPreview): Consequences {
  return preview.messages.length > 0 ? ["change", "customer_message"] : ["change"];
}

/**
 * The confirmation of a return undone, bound to what its preview shows (the
 * return, the shortfalls booked over or passed past the turnover buffer) and
 * to the reservation's returns as read. Sent with either flag, it is a stock
 * override, even when nothing is short (D2, docs/domain/reservation-changes.md).
 */
const cancelConfirmation = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: CancelReturnPreview) => {
      const { summary: _summary, returnsHash, ...details } = preview;
      return {
        state: { ...details, returnsHash },
        details,
        consequences: cancelConsequences(preview),
      };
    },
    RESERVATIONS_WRITE,
  );

/** A correction the store can make again; a stock override when either flag is sent. */
function cancelConsequences(preview: CancelReturnPreview): Consequences {
  return preview.overbooking !== null || preview.turnoverBuffer !== null
    ? ["change", "stock_override"]
    : ["change"];
}

const LINES_NOTE =
  "`lines` gives each line's quantity, what its standing returns gave back, what is still out, and its tracked units, each back or out; `returns` lists every return, the undone ones included.";

const recordReturn = storeProcedure
  .meta({
    capability: "reservations.recordReturn",
    scope: RESERVATIONS_WRITE,
    sensitive: "send",
    requiresIdempotencyKey: true,
    mcp: {
      name: "reservations_record_return",
      title: "Record Partial Return",
      description: `Record that part of an ongoing reservation's items came back before the rest, as the dashboard's “Partial return” does: per line, a quantity of the units no tracked unit names, and the tracked units by unitIds (each counts as one). Several lines come back in one action. The stock they free is bookable from now plus the store's turnover buffer; what is still out stays held to the reservation's end. The rental price, the totals and the deposit stay as they are: the deposit stays held until everything is back, and marking the reservation returned (reservations_update_status to completed) closes it as before. What comes back after the due date is charged the late fee of the rule the reservation was created with, owed apart from its total: lateFee: { amount } charges another amount, lateFee: { waive: true, reason } none; the preview shows it. maintenanceUnitIds puts damaged units that come back into maintenance at once (an open downtime): it needs write access to products, as products_declare_downtime does, is refused on a test reservation, and the answer's maintenanceConflicts names the other bookings that hold such a unit from now, for the user to give them another unit. The customer gets one receipt by e-mail for the action (what came back, what is still out, the price unchanged and, when there is one, the deposit still held) when the store's “partial return” e-mail is on and notifyCustomer is not false. Refused with RESERVATION_NOT_ONGOING unless the reservation is ongoing, RESERVATION_ITEM_NOT_RETURNABLE for a consumable, untracked or custom line, RESERVATION_RETURN_EXCEEDS_RENTED when more would come back than is out, RESERVATION_RETURN_INVALID for a unit not assigned to its line or already back. The same actionKey sent again answers what it recorded (replayed: true), and sends nothing more. The first call answers CONFIRMATION_REQUIRED with a preview (what comes back, the maintenance, the message) when the connection asks for confirmations; the same arguments with its confirmationToken then record it. Returns what came back (recorded), every line's state, the customer's e-mail status and the reservation's \`links\`, its dashboard page to give the user. ${LINES_NOTE}`,
      bundle: "daily",
      effect: "additive",
      reach: "customer",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/returns",
    description: [
      "Records that part of an ongoing reservation's items came back before the rest. Each entry of `lines` names a line (`reservationItemId`), how many of its units that no tracked unit names come back (`quantity`) and its tracked units that come back (`unitIds`, product unit IDs, each counting as one). Several lines come back in one call: one return action.",
      "",
      "What comes back is free for other bookings from now plus the store's turnover buffer; what is still out stays held until the reservation's end. The rental price, the totals and the deposit do not change; the deposit stays held until everything is back. `POST /reservations/{id}/status` to `completed` closes the reservation as before.",
      "",
      'What comes back after the due date is charged the late fee of the rule the reservation was created with, owed apart from its total and never collected by itself. `lateFee` sets another amount (`{ "amount": "25.00" }`) or cancels it (`{ "waive": true, "reason": "…" }`); from seven days after the due date, the fee is only noted unless `lateFee` sets an amount. The preview shows it: one the rule computes can grow with the time, and then asks again.',
      "",
      "`maintenanceUnitIds` puts units that come back damaged into maintenance at once: each gets an open downtime from the return (`maintenanceReason`, `maintenanceNote`). It needs write access to products, as declaring a downtime does (`PERMISSION_DENIED` otherwise), and is refused on a test reservation. `maintenanceConflicts` names the other bookings that hold such a unit from now: they keep it until the store gives them another unit.",
      "",
      "The customer gets one receipt by e-mail per call (what came back, what is still out, that the price does not change and, when a deposit is held, that it stays held), when the store's “partial return” e-mail is on, the customer has an address and `notifyCustomer` is not `false`. `customerEmail.status` says what happened.",
      "",
      "Refusals: `RESERVATION_NOT_ONGOING` unless the reservation is ongoing; `RESERVATION_ITEM_NOT_FOUND`; `RESERVATION_ITEM_NOT_RETURNABLE` for a consumable, untracked or custom line; `RESERVATION_RETURN_EXCEEDS_RENTED` when more would come back than is out; `RESERVATION_RETURN_INVALID` for a line named twice or giving nothing back, or a unit not assigned to its line or already back.",
      "",
      `\`actionKey\` names the action: the same key sent again answers what it recorded with \`replayed: true\`, and sends nothing more; with other lines, or another \`lateFee\` (its amount, its cancellation or the reason), it is refused with \`RESERVATION_RETURN_ACTION_REUSED\`. An \`Idempotency-Key\` is required. On a key set to ask for confirmations (the default), the call first answers 412 \`CONFIRMATION_REQUIRED\` with its preview; the same request with its token in \`Louez-Confirmation\` records it.`,
      "",
      "Returns what this call recorded (`recorded`), what it charged for being late (`lateFee`), every line's state (`lines`: rented, back, still out, units), every return (`returns`), `customerEmail` and `links.dashboard`.",
    ].join("\n"),
  })
  .input(recordReservationReturnInput)
  .output(recordReservationReturnOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    return withLinks(
      context,
      await recordReservationReturn(returnCaller(context), input, {
        confirm: recordConfirmation(context, path, input),
      }),
    );
  });

const cancelReturn = storeProcedure
  .meta({
    capability: "reservations.cancelReturn",
    scope: RESERVATIONS_WRITE,
    sensitive: "destructive",
    personApproval: true,
    mcp: {
      name: "reservations_cancel_return",
      title: "Undo Partial Return",
      description: `Undo one partial return of an ongoing reservation (returnId, from returns[].id), when it was recorded by mistake: what it gave back is held again by the reservation until its end. The return stays listed with its cancelledAt, and the history records the correction; its late fee is no longer owed, and its next return computes it again; the customer gets no message. Refused with LATE_FEE_BELOW_PAID when the customer already paid more late fees than would be left: that payment is refunded first. The stock it freed may have been booked since: then it answers RESERVATION_INSUFFICIENT_CAPACITY with the line short (details.shortfalls), and the same input with allowOverbooking: true undoes it all the same, over the stock; a line short only with the turnover buffer answers RESERVATION_TURNOVER_BUFFER_CONFLICT, passed with overrideTurnoverBuffer: true. Neither passes RESERVATION_UNITS_UNAVAILABLE: a unit given to another booking since, or put into maintenance, is freed first. Sending either flag, even when nothing is short, is the user's to approve. Without either flag, the first call answers CONFIRMATION_REQUIRED with a preview when the connection asks for confirmations. ${approvalAsked("that preview")} Returns the return undone, every line's state, the stock verdict and the reservation's \`links\`, its dashboard page to give the user. ${LINES_NOTE}`,
      bundle: "daily",
      effect: "overwrite",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/returns/{returnId}/cancel",
    description: [
      "Undoes one partial return of an ongoing reservation, recorded by mistake: what it gave back is held again by the reservation until its end. The return stays listed with its `cancelledAt`; the history records the correction, its late fee is no longer owed, and its next return computes it again; the customer gets no message. `RESERVATION_NOT_ONGOING` unless the reservation is ongoing, `RESERVATION_RETURN_NOT_FOUND`, `RESERVATION_RETURN_ALREADY_CANCELLED`, `LATE_FEE_BELOW_PAID` when the customer already paid more late fees than would be left (refund that payment first).",
      "",
      "The stock the return freed may have been booked since. Its line short on the stock answers `RESERVATION_INSUFFICIENT_CAPACITY` with `details.shortfalls`; `allowOverbooking: true` undoes it all the same, over the stock. Its line short only with the turnover buffer answers `RESERVATION_TURNOVER_BUFFER_CONFLICT`; `overrideTurnoverBuffer: true` passes it. Neither passes `RESERVATION_UNITS_UNAVAILABLE`: one of its units given to another booking since, or put into maintenance, is freed first.",
      "",
      `On a key set to ask for confirmations (the default), it first answers 412 \`CONFIRMATION_REQUIRED\` with its preview. Sending either flag, even when nothing is short, is the key's owner's to approve. ${restApprovalAsked("the preview")}`,
      "",
      "Returns the return undone (`cancelled`), every line's state (`lines`), every return (`returns`), the stock verdict (`capacity`) and `links.dashboard`.",
    ].join("\n"),
  })
  .input(cancelReservationReturnInput)
  .output(cancelReservationReturnOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    return withLinks(
      context,
      await cancelReservationReturn(returnCaller(context), input, {
        confirm: cancelConfirmation(context, path, input),
      }),
    );
  });

const listReturns = storeProcedure
  .meta({
    capability: "reservations.listReturns",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list_returns",
      title: "List Partial Returns",
      description: `A reservation's partial returns: each return (what came back, when, its tracked units, and when it was undone) and each line's state. ${LINES_NOTE} Returns the reservation's \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/{id}/returns",
    description: `Lists a reservation's partial returns: each return (what came back, when, its tracked units, and when it was undone, if it was) and each line's state: rented, back, still out, and its tracked units. Returns \`links.dashboard\`, its page in the Louez dashboard.`,
  })
  .input(listReservationReturnsInput)
  .output(listReservationReturnsOutput)
  .handler(async ({ context, input }) => {
    await refuseHiddenTestReservation(context, input.id);
    return withLinks(context, await listReservationReturns(context.actor.storeId, input.id));
  });

export { cancelReturn, listReturns, recordReturn };
