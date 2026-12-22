import {
  generateReservationInvoiceInput,
  generateReservationInvoiceOutput,
  recheckInvoiceTransmissionInput,
  recheckInvoiceTransmissionOutput,
} from "../../contracts/invoices";
import {
  checkAvailabilityInput,
  checkAvailabilityOutput,
  generateAccessUrlInput,
  generateAccessUrlOutput,
  reassignItemUnitInput,
  reassignItemUnitOutput,
  rejectReturnDateChangeInput,
  rejectReturnDateChangeOutput,
} from "../../contracts/reservation-actions";
import { getStorefrontAvailability } from "../../services/availability";
import { rejectDateChangeRequest } from "../../services/date-change-requests";
import { createReservationAccessLink } from "../../services/reservation-access-link";
import { reassignReservationItemUnit } from "../../services/reservation-unit-move";
import { toORPCError } from "../../utils/orpc-error";
import { requirePort, sessionStoreProcedure } from "./session-procedures";
import { settingsActor } from "./settings-context";

const READ = { domain: "reservations", level: "read" } as const;
const WRITE = { domain: "reservations", level: "write" } as const;

/** The stock the online store would offer over a period, for a reservation typed by hand. */
export const checkAvailability = sessionStoreProcedure("reservations.checkAvailability", READ)
  .input(checkAvailabilityInput)
  .output(checkAvailabilityOutput)
  .handler(async ({ context, input }) => {
    try {
      return await getStorefrontAvailability({ store: context.store, ...input });
    } catch (error) {
      throw toORPCError(error);
    }
  });

export const rejectReturnDateChange = sessionStoreProcedure(
  "reservations.rejectReturnDateChange",
  WRITE,
)
  .input(rejectReturnDateChangeInput)
  .output(rejectReturnDateChangeOutput)
  .handler(async ({ context, input }) => {
    await rejectDateChangeRequest({ storeId: context.actor.storeId, ...input });
    context.ports.afterCommit({
      type: "reservation.dateChangeRejected",
      store: settingsActor(context).store,
      reservationId: input.reservationId,
    });
    return { ok: true as const };
  });

export const reassignItemUnit = sessionStoreProcedure("reservations.reassignItemUnit", WRITE)
  .input(reassignItemUnitInput)
  .output(reassignItemUnitOutput)
  .handler(async ({ context, input }) => {
    const moved = await reassignReservationItemUnit(
      { store: context.store, actorUserId: context.actor.credential.userId },
      input,
    );
    context.ports.afterCommit({
      type: "reservation.unitReassigned",
      store: settingsActor(context).store,
      ...moved,
    });
    return { ok: true as const };
  });

/** The link signs the customer in: it is never kept with the call's record. */
export const generateAccessUrl = sessionStoreProcedure("reservations.generateAccessUrl", WRITE)
  .meta({ secretOutput: true })
  .input(generateAccessUrlInput)
  .output(generateAccessUrlOutput)
  .handler(({ context, input }) =>
    createReservationAccessLink({
      store: context.store,
      reservationId: input.reservationId,
      urls: context.ports.urls,
    }),
  );

export const generateInvoice = sessionStoreProcedure("reservations.generateInvoice", WRITE)
  .input(generateReservationInvoiceInput)
  .output(generateReservationInvoiceOutput)
  .handler(({ context, input }) =>
    requirePort(context.ports.invoices).generateForReservation({
      storeId: context.actor.storeId,
      reservationId: input.reservationId,
    }),
  );

export const recheckInvoiceTransmission = sessionStoreProcedure(
  "reservations.recheckInvoiceTransmission",
  WRITE,
)
  .input(recheckInvoiceTransmissionInput)
  .output(recheckInvoiceTransmissionOutput)
  .handler(({ context, input }) =>
    requirePort(context.ports.invoices).recheckTransmission({
      storeId: context.actor.storeId,
      invoiceId: input.invoiceId,
    }),
  );
