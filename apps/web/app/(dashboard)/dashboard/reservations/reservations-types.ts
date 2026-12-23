import type { ContractSignatureMethod } from "@louez/db";

export type { ReservationsPage } from "@louez/api/contracts/reservations";

export type ReservationStatus =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "quote"
  | "declined";

export interface ReservationItem {
  id: string;
  quantity: number;
  isCustomItem: boolean;
  productSnapshot: {
    name: string;
  };
  product: {
    id: string;
    name: string;
    /** Photo URLs; the first ones make the row's thumbnails. */
    images?: string[] | null;
  } | null;
  selectedAttributes?: Record<string, string> | null;
}

export interface Payment {
  id: string;
  amount: string;
  type:
    | "rental"
    | "deposit"
    | "deposit_return"
    | "damage"
    | "deposit_hold"
    | "deposit_capture"
    | "adjustment";
  method: "cash" | "card" | "transfer" | "check" | "other" | "stripe" | "online";
  status: "pending" | "completed" | "failed" | "refunded" | "authorized" | "cancelled";
  refundOfPaymentId?: string | null;
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  checkoutSessionId?: string | null;
}

export interface Reservation {
  id: string;
  number: string;
  source?: string | null;
  status: ReservationStatus | null;
  startDate: Date;
  endDate: Date;
  subtotalAmount: string;
  depositAmount: string;
  totalAmount: string;
  /** The deposit hold (`hasLiveDepositAuthorization`); absent on demo rows. */
  depositStatus?: string | null;
  depositAuthorizationExpiresAt?: Date | string | null;
  /** Null when the caller may not read customers. */
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  items: ReservationItem[];
  payments: Payment[];
  /** What settles the rental, read by the server in the reservation's currency (`getRentalPaid`). */
  rentalPaid: string;
  /** The reservation's currency, its amounts'. */
  currency: string;
  signedAt?: Date | string | null;
  signatureMethod?: ContractSignatureMethod | null;
}

export interface ReservationCounts {
  all: number;
  pending: number;
  confirmed: number;
  ongoing: number;
  completed: number;
  cancelled: number;
  quote: number;
}

export type PaymentStatusType = "paid" | "partial" | "unpaid";

export type SortField = "startDate" | "amount" | "status" | "number";
export type SortDirection = "asc" | "desc";
