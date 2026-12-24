import type { PreviewLateFeeInput } from "@louez/api/contracts/late-fees";
import type { ListReservationsInput } from "@louez/api/contracts/reservations";
import type { StorefrontAvailabilityInput } from "@louez/validations";

import { orpc } from "@/lib/orpc/react";

export const reservationsQueries = {
  /** One page of the reservations list, with the dashboard's filters and sort. */
  list: (input: ListReservationsInput) => orpc.dashboard.reservations.list.queryOptions({ input }),
  /** Broad key for invalidating every filter combination after a mutation. */
  listKey: () => orpc.dashboard.reservations.list.key(),
  /** One reservation with everything its page shows. */
  detail: (id: string) => orpc.dashboard.reservations.get.queryOptions({ input: { id } }),
  detailKey: (id: string) => orpc.dashboard.reservations.get.key({ input: { id } }),
  /** The stock check Accept would run, read ahead without locks (requests and quotes). */
  confirmationStock: (reservationId: string) =>
    orpc.dashboard.reservations.previewConfirmationStock.queryOptions({
      input: { reservationId },
    }),
  confirmationStockKey: (reservationId: string) =>
    orpc.dashboard.reservations.previewConfirmationStock.key({ input: { reservationId } }),
  /** What recording a return now would charge for its lateness. */
  lateFeePreview: (input: PreviewLateFeeInput) =>
    orpc.dashboard.reservations.previewLateFee.queryOptions({ input }),
  /**
   * The same, for a return being filled in (`useReturnLateFee`). Under a key of its own:
   * the page's estimate, read again every minute, never moves the amount the store is
   * about to confirm. Forgotten once the dialog closes.
   */
  returnLateFee: (input: PreviewLateFeeInput) =>
    orpc.dashboard.reservations.previewLateFee.queryOptions({
      input,
      queryKey: ["return-late-fee", input],
      gcTime: 0,
      staleTime: 0,
    }),
  /** The stock of a period, for a reservation typed by hand. */
  availability: (input: StorefrontAvailabilityInput) =>
    orpc.dashboard.reservations.checkAvailability.queryOptions({ input }),
  /** The counters the dashboard polls: pending requests, the newest one. */
  poll: () => orpc.dashboard.reservations.poll.queryOptions({ input: {} }),
  pollKey: () => orpc.dashboard.reservations.poll.key(),
  /** A signing link the customer has not used yet, or what became of it. */
  signingLink: (id: string, linkId: string) =>
    orpc.dashboard.reservations.getSigningLink.queryOptions({ input: { id, linkId } }),
};

/** What the dashboard does on a reservation beside its status, dates and payments. */
export const reservationsMutations = {
  rejectReturnDateChange: () =>
    orpc.dashboard.reservations.rejectReturnDateChange.mutationOptions(),
  reassignItemUnit: () => orpc.dashboard.reservations.reassignItemUnit.mutationOptions(),
  generateAccessUrl: () => orpc.dashboard.reservations.generateAccessUrl.mutationOptions(),
  generateInvoice: () => orpc.dashboard.reservations.generateInvoice.mutationOptions(),
  recheckInvoiceTransmission: () =>
    orpc.dashboard.reservations.recheckInvoiceTransmission.mutationOptions(),
  createSigningLink: () => orpc.dashboard.reservations.createSigningLink.mutationOptions(),
  revokeSigningLink: () => orpc.dashboard.reservations.revokeSigningLink.mutationOptions(),
};
