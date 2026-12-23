/**
 * The archive of closed reservations, as every caller reads it: the dashboard's
 * pages, the procedures and their errors. No database and no schema here, so a
 * page of the dashboard reads it as it is.
 *
 * The store archives a closed reservation to take it out of its daily list and
 * its planning; its status, amounts, payments, deposit, refunds, documents and
 * history stay as they were, and every other reader (the customer's page, the
 * exports, the invoices, the statistics, the API) still reads it.
 */

/**
 * The statuses nothing leaves (T2, docs/domain/reservation-invariants.md):
 * only a reservation in one of them can be archived. Its status stays as it
 * is, in the archive and after it.
 */
export const ARCHIVABLE_RESERVATION_STATUSES = [
  "completed",
  "cancelled",
  "rejected",
  "declined",
] as const;

export const isArchivableReservationStatus = (status: string): boolean =>
  (ARCHIVABLE_RESERVATION_STATUSES as readonly string[]).includes(status);

/**
 * What keeps a reservation out of the archive, each on its own: a status that
 * is not closed (`open_status`); a completed rental not fully paid, a late fee
 * still owed, or money the store asked for and has not received (`balance_due`); a deposit held,
 * as money or as a card authorization, or an authorization asked and not yet
 * settled (`deposit_held`); a refund on its way (`refund_pending`). The
 * archive never hides money still owed, held or moving.
 */
export const RESERVATION_ARCHIVE_BLOCKERS = [
  "open_status",
  "balance_due",
  "deposit_held",
  "refund_pending",
] as const;
export type ReservationArchiveBlocker = (typeof RESERVATION_ARCHIVE_BLOCKERS)[number];

/**
 * Each archive blocker: the dashboard's message (`i18nKey`, also what the
 * reservation's page says of a blocker) and the same said to an agent or a
 * developer.
 */
export const ARCHIVE_BLOCKER_TEXTS = {
  open_status: {
    i18nKey: "errors.reservationArchiveOpenStatus",
    said: (status: string) =>
      `a ${status} reservation is not closed; only a completed, cancelled, rejected or declined one is archived`,
  },
  balance_due: {
    i18nKey: "errors.reservationArchiveBalanceDue",
    said: () =>
      "money is still owed: the rental or its late fees are not fully paid, or a payment the store asked for has not come in",
  },
  deposit_held: {
    i18nKey: "errors.reservationArchiveDepositHeld",
    said: () =>
      "a deposit is still held, as money to return or as a card authorization, or an authorization is not settled yet",
  },
  refund_pending: {
    i18nKey: "errors.reservationArchiveRefundPending",
    said: () => "a refund is on its way and has not reached its outcome",
  },
} as const satisfies Record<
  ReservationArchiveBlocker,
  { i18nKey: string; said: (status: string) => string }
>;

/** Which reservations a list holds: all of them, those out of the archive, or the archive's. */
export const RESERVATION_ARCHIVED_FILTERS = ["include", "exclude", "only"] as const;
export type ReservationArchivedFilter = (typeof RESERVATION_ARCHIVED_FILTERS)[number];

/** The earliest and latest rental year the archive's year filter takes. */
export const RESERVATION_YEAR_MIN = 2000;
export const RESERVATION_YEAR_MAX = 2100;
