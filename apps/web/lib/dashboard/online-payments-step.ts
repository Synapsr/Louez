import { canTakeOnlinePayments } from "@louez/payments/collector";

import { offersOnlinePayments } from "@/lib/payments/offered-services";
import { getIntendedReservationMode, type ReservationModeStore } from "@/lib/reservation-mode";

import type { OnlinePaymentsStep } from "./setup-progress";

interface OnlinePaymentsStore extends ReservationModeStore {
  settings?: (NonNullable<ReservationModeStore["settings"]> & { country?: string | null }) | null;
}

/**
 * Where the store stands with online payment, as the sidebar's setup list and the home both
 * say it. Hidden too when nothing serves its country: a step it could never finish.
 */
export const getOnlinePaymentsStep = (store: OnlinePaymentsStore): OnlinePaymentsStep => {
  if (getIntendedReservationMode(store) !== "payment") return "hidden";
  if (canTakeOnlinePayments(store)) return "done";
  return store.stripeAccountId || offersOnlinePayments(store) ? "todo" : "hidden";
};
