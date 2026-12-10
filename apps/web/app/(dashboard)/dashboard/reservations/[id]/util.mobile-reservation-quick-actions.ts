export type MobileReservationStatusAction = "confirm" | "pickup" | "return";

interface MobileReservationQuickActionsInput {
  status: string;
  rentalRemaining: number;
  hasOnlinePaymentPending: boolean;
  /** Something of the ongoing rental can come back in part. */
  canReturnInPart: boolean;
}

interface MobileReservationQuickActions {
  showPaymentAction: boolean;
  /** The partial return, beside the return, when no payment takes the bar. */
  showPartialReturnAction: boolean;
  statusAction: MobileReservationStatusAction | null;
}

export const getMobileReservationQuickActions = ({
  status,
  rentalRemaining,
  hasOnlinePaymentPending,
  canReturnInPart,
}: MobileReservationQuickActionsInput): MobileReservationQuickActions => {
  // A pending request with an online payment underway confirms itself when the
  // payment lands — there is nothing to accept manually.
  const statusAction =
    status === "confirmed"
      ? "pickup"
      : status === "ongoing"
        ? "return"
        : status === "pending" && !hasOnlinePaymentPending
          ? "confirm"
          : null;

  // Recording money belongs to the rental lifecycle, not to a request that
  // has not been accepted yet.
  const showPaymentAction =
    (statusAction === "pickup" || statusAction === "return") &&
    rentalRemaining > 0 &&
    !hasOnlinePaymentPending;
  return {
    showPaymentAction,
    // Two actions at most share the bar: money owed comes first.
    showPartialReturnAction: statusAction === "return" && canReturnInPart && !showPaymentAction,
    statusAction,
  };
};

export const hasMobileReservationQuickActions = (input: MobileReservationQuickActionsInput) => {
  const actions = getMobileReservationQuickActions(input);
  return actions.showPaymentAction || actions.statusAction !== null;
};
