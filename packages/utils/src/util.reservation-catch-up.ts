/**
 * How long after its end a reservation still open is no longer a late return
 * but a catch-up: the gear is back and nobody closed it in Louez.
 */
export const RESERVATION_CATCH_UP_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether the store may close this reservation without the inspection or the
 * signature it requires: its end is `RESERVATION_CATCH_UP_DAYS` days old or more.
 */
export const isReservationCatchUp = (endDate: Date, now: Date): boolean =>
  now.getTime() - endDate.getTime() >= RESERVATION_CATCH_UP_DAYS * DAY_MS;
