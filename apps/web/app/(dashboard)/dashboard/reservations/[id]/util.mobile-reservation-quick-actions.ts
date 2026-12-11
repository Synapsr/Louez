export type MobileReservationStatusAction = "confirm" | "pickup" | "return";

interface MobileReservationQuickActionsInput {
  status: string;
  rentalRemaining: number;
  /** The deposit still to collect before the pickup; 0 when a hold covers it. */
  depositRemaining?: number;
  hasOnlinePaymentPending: boolean;
  /** Something of the ongoing rental can come back in part. */
  canReturnInPart: boolean;
}

/** The money the bar offers to record next, its amount prefilled. */
export interface MobileReservationPaymentAction {
  kind: "rental" | "deposit";
  amount: number;
}

interface MobileReservationQuickActions {
  showPaymentAction: boolean;
  paymentAction: MobileReservationPaymentAction | null;
  /** The partial return, beside the return, when no payment takes the bar. */
  showPartialReturnAction: boolean;
  statusAction: MobileReservationStatusAction | null;
}

export const getMobileReservationQuickActions = ({
  status,
  rentalRemaining,
  depositRemaining = 0,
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
  // has not been accepted yet. The counter's next box first: the rental, then
  // (before the pickup) the deposit, then the status change alone.
  const canRecord = (statusAction === "pickup" || statusAction === "return") && !hasOnlinePaymentPending;
  const paymentAction: MobileReservationPaymentAction | null = !canRecord
    ? null
    : rentalRemaining > 0
      ? { kind: "rental", amount: rentalRemaining }
      : statusAction === "pickup" && depositRemaining > 0
        ? { kind: "deposit", amount: depositRemaining }
        : null;

  const showPaymentAction = paymentAction !== null;

  return {
    showPaymentAction,
    paymentAction,
    // Two actions at most share the bar: money owed comes first.
    showPartialReturnAction: statusAction === "return" && canReturnInPart && !showPaymentAction,
    statusAction,
  };
};

export const hasMobileReservationQuickActions = (input: MobileReservationQuickActionsInput) => {
  const actions = getMobileReservationQuickActions(input);
  return actions.showPaymentAction || actions.statusAction !== null;
};
