/**
 * An action the reservation's page runs on arrival, asked for by a link from
 * a page that has not the payments card at hand (the list's pickup and return
 * dialogs): record the rental or the deposit, amount prefilled, or declare a
 * damage on the return.
 */
export type ReservationLinkAction = "rental" | "deposit" | "damage";

const PARAM = "action";
const ACTIONS: ReadonlySet<string> = new Set<ReservationLinkAction>([
  "rental",
  "deposit",
  "damage",
]);

export const reservationLinkActionHref = (reservationId: string, action: ReservationLinkAction) =>
  `/dashboard/reservations/${reservationId}?${PARAM}=${action}`;

/** The action a page's query string asks for, if it is one. */
export const readReservationLinkAction = (search: string): ReservationLinkAction | null => {
  const action = new URLSearchParams(search).get(PARAM);
  return action && ACTIONS.has(action) ? (action as ReservationLinkAction) : null;
};

/** The same query string without the action, so a reload does not run it again. */
export const withoutReservationLinkAction = (search: string): string => {
  const params = new URLSearchParams(search);
  params.delete(PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
};
