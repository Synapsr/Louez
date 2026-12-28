import {
  previewLateFeeInput,
  previewLateFeeOutput,
  updateLateFeeInput,
  updateLateFeeOutput,
} from "../../contracts/late-fees";
import { reservationErrors } from "../../contracts/reservations";
import { reservationLinks } from "../../platform/links";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { hidesTestReservation } from "../../platform/test-reservation-visibility";
import {
  previewLateFee as readLateFeePreview,
  updateLateFee as changeLateFee,
  type UpdateLateFeePreview,
} from "../../services/late-fee-records";
import { confirmUnderLock, type ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsActor } from "./settings-context";

/**
 * Late fees after the return that caused them, on every transport: the
 * dashboard (RPC), `PATCH /api/v1/reservations/{id}/late-fee` (OpenAPI) and
 * the `reservations_update_late_fee` MCP tool. The return itself computes them
 * (reservation-returns.ts, reservation-follow-up.ts). The logic is in
 * services/late-fee-records.ts.
 */

const RESERVATIONS_WRITE: ProcedureScope = { domain: "reservations", level: "write" };

/** A test reservation the caller may not see answers as an id the store does not have. */
async function refuseHiddenTestReservation(context: ProductContext, id: string) {
  if (await hidesTestReservation(context.actor, id)) throw reservationErrors.notFound(id);
}

/**
 * The confirmation of a change, bound to what its preview shows and to the
 * fees as read. Nothing is collected and the store can set them again: a
 * change, whatever the amount.
 */
const changeConfirmation = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: UpdateLateFeePreview) => {
      const { summary: _summary, feesHash, ...details } = preview;
      return { state: { ...details, feesHash }, details, consequences: ["change"] };
    },
    RESERVATIONS_WRITE,
  );

const updateLateFee = storeProcedure
  .meta({
    capability: "reservations.updateLateFee",
    scope: RESERVATIONS_WRITE,
    sensitive: "money",
    mcp: {
      name: "reservations_update_late_fee",
      title: "Change Late Fee",
      description:
        "Change or cancel what a reservation owes for its late returns, once they were recorded (reservations_get lateFee gives the rule, the fees and what was paid). lateFee is { amount }, the new total tax included, or { waive: true, reason }. The fee is owed apart from the reservation's total; nothing is collected or refunded, the customer gets no message, and an open payment link for late fees is closed. Refused with LATE_FEE_NOT_APPLICABLE when none of its returns had a fee, LATE_FEE_REASON_REQUIRED for an amount of 0 (waive takes a reason), LATE_FEE_ABOVE_CAP above the rule's cap, LATE_FEE_BELOW_PAID under what the customer already paid (refund the payment first), RESERVATION_ARCHIVED on an archived reservation. To set the fee of a return not recorded yet, send lateFee to reservations_update_status or reservations_record_return instead. The first call answers CONFIRMATION_REQUIRED with a preview when the connection asks for confirmations. Returns the amounts before and after, and the reservation's `links`, its dashboard page to give the user.",
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/reservations/{id}/late-fee",
    description: [
      'Changes or cancels what a reservation owes for its late returns, once they were recorded. `lateFee` is `{ "amount": "25.00" }`, the new total, tax included, or `{ "waive": true, "reason": "…" }`. `GET /reservations/{id}` gives the rule the reservation was created with, its fees and what was paid (`lateFee`).',
      "",
      "A late fee is owed apart from the reservation's total. Nothing is collected or refunded, the customer gets no message, and an open payment link for late fees is closed.",
      "",
      "Refusals: `LATE_FEE_NOT_APPLICABLE` when none of its returns had a fee (`details.reason`), `LATE_FEE_REASON_REQUIRED` for an amount of 0 (`waive` takes a reason), `LATE_FEE_ABOVE_CAP` above the rule's cap, `LATE_FEE_BELOW_PAID` under what the customer already paid (refund the payment first), `RESERVATION_ARCHIVED` on an archived reservation. The fee of a return not recorded yet goes with it: `lateFee` on `POST /reservations/{id}/status` and `POST /reservations/{id}/returns`.",
      "",
      "On a key set to ask for confirmations (the default), it first answers 412 `CONFIRMATION_REQUIRED` with its preview. Returns the amounts before and after, `changed` and `links.dashboard`.",
    ].join("\n"),
  })
  .input(updateLateFeeInput)
  .output(updateLateFeeOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    const answer = await changeLateFee(
      {
        storeId: context.actor.storeId,
        userId: context.actor.credential.userId,
        transport: context.actor.transport,
        store: settingsActor(context).store,
        ports: context.ports,
      },
      input,
      { confirm: changeConfirmation(context, path, input) },
    );
    return { ...answer, links: reservationLinks(context.ports.urls, context.store, answer) };
  });

/** What the return being filled in would charge now, read as the dialog changes. */
const previewLateFee = sessionStoreProcedure("reservations.previewLateFee", {
  domain: "reservations",
  level: "read",
})
  .input(previewLateFeeInput)
  .output(previewLateFeeOutput)
  .handler(({ context, input }) => readLateFeePreview(context.actor.storeId, input));

export { previewLateFee, updateLateFee };
