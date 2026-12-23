"use client";

import { createContext, useContext } from "react";

import type { ReservationShortcutLabels } from "./use-reservation-shortcuts";
import type {
  CounterActionId,
  CounterFormat,
  CounterModel,
  CounterMoney,
} from "./util.reservation-counter";
import type { ManualPaymentMethod } from "./util.payment-action";
import type { LateFeeStanding } from "./util.return-late-fee";
import type { PaymentLedgerFocus } from "./unified-payment-section";

/** A refund Louez asked Stripe for, not settled well: the money list says so. */
export interface CounterRefundState {
  state: "pending" | "failed";
  amount: number;
}

export interface ReservationPageContextValue {
  // `reservations.get`, as the page reads it live.
  reservation: any;
  readOnly: boolean;
  /** The member may change the reservation (`write`). */
  canWrite: boolean;
  currency: string;
  timezone: string | undefined;
  now: Date;
  format: CounterFormat;
  model: CounterModel;
  figures: CounterMoney & {
    refund: CounterRefundState | null;
    /** What its late returns cost; null when they cost nothing. */
    lateFee: LateFeeStanding | null;
  };
  /** The latest invoice's number, for the money list. */
  invoiceNumber: string | null;
  /** A status change is running: the transition waits. */
  primaryPending: boolean;
  shortcuts: ReservationShortcutLabels;
  stripeConfigured: boolean;
  /** Runs the counter's transition. */
  runPrimary: () => void;
  /** Runs the outline action under it ("Hand over now"). */
  runSecondary: () => void;
  /** Runs a counter action (an open point's, a chevron's). */
  run: (action: CounterActionId) => void;
  /** "Record a payment", preset to a method and an amount (null: empty). */
  recordPayment: (options?: {
    kind?: "rental" | "deposit";
    method?: ManualPaymentMethod;
    amount?: number | null;
  }) => void;
  /** The payment link, open on its own choice. */
  requestPaymentLink: () => void;
  openLedger: (focus: PaymentLedgerFocus) => void;
  scrollToSection: (id: string) => void;
}

const ReservationPageContext = createContext<ReservationPageContextValue | null>(null);

export const ReservationPageProvider = ReservationPageContext.Provider;

export const useReservationPage = () => {
  const value = useContext(ReservationPageContext);
  if (!value) throw new Error("useReservationPage outside of the reservation page");
  return value;
};
