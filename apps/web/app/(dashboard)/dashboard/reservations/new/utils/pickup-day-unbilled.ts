/**
 * The pickup day billed or not, as the creation form shows it and sends it.
 * The switch is offered only where it changes a price (`offered`: a return on
 * a later day than the pickup, and a line priced per day or longer): it shows
 * the store's choice, else what its rule decides for these dates, and sends
 * what it shows. Not offered, it sends the store's choice if it made one,
 * else nothing, and the server applies the store's rule, as it does for any
 * reservation.
 */
export function creationPickupDayUnbilled({
  offered,
  chosen,
  byRule,
}: {
  offered: boolean;
  /** Set by hand on the switch; null while the store has not touched it. */
  chosen: boolean | null;
  byRule: boolean;
}): { shown: boolean; sent: boolean | undefined } {
  if (offered) {
    const shown = chosen ?? byRule;
    return { shown, sent: shown };
  }
  return { shown: false, sent: chosen ?? undefined };
}
