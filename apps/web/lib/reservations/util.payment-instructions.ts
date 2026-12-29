import type { PaymentInstructions, StoreSettings } from "@louez/types";
import { getRentalBalance, type SettledPaymentRow } from "@louez/utils";

import { getEffectiveReservationMode, type ReservationModeStore } from "@/lib/reservation-mode";

/** What a store tells its customers about paying it outside online payment, ready to show. */
export interface PaymentInstructionsText {
  /** Plain text, its line breaks kept. */
  text: string | null;
  /** The store's own payment page, with the site its button names. */
  link: { url: string; site: string } | null;
}

/** The same, for one reservation: what is left to pay, and whether it is paid now or later. */
export interface PaymentInstructionsView extends PaymentInstructionsText {
  due: number;
  currency: string;
  /** A request the store has not accepted yet: nothing is paid before it is. */
  onceAccepted: boolean;
}

/** What the store wrote, or null when it says nothing. */
export const getPaymentInstructionsText = (
  instructions: PaymentInstructions | null | undefined,
): PaymentInstructionsText | null => {
  const text = instructions?.text || null;
  const url = instructions?.link || null;
  if (!text && !url) return null;
  return {
    text,
    link: url ? { url, site: new URL(url).hostname.replace(/^www\./, "") } : null,
  };
};

interface PaymentInstructionsStore extends ReservationModeStore {
  settings?:
    | (NonNullable<ReservationModeStore["settings"]> & Pick<StoreSettings, "paymentInstructions">)
    | null;
}

const TOLD_ONCE_CONFIRMED: ReadonlySet<string> = new Set(["confirmed", "ongoing", "completed"]);

/**
 * The store's payment instructions for one reservation, while something is left to pay for
 * the rental. A pending one is told to pay later, and only as a request: a store paid
 * online at checkout waits for that payment, not for a transfer. Null for a quote, a
 * closed or settled reservation, and a store that wrote nothing.
 */
export const getPaymentInstructionsView = ({
  store,
  reservation,
  currency,
}: {
  store: PaymentInstructionsStore;
  reservation: {
    readonly status: string;
    readonly totalAmount: string | number | null;
    readonly payments: readonly SettledPaymentRow[];
  };
  currency: string;
}): PaymentInstructionsView | null => {
  const instructions = getPaymentInstructionsText(store.settings?.paymentInstructions);
  if (!instructions) return null;
  const onceAccepted =
    reservation.status === "pending" && getEffectiveReservationMode(store) === "request";
  if (!onceAccepted && !TOLD_ONCE_CONFIRMED.has(reservation.status)) return null;
  const { due } = getRentalBalance(reservation, currency);
  return due > 0 ? { ...instructions, due, currency, onceAccepted } : null;
};
