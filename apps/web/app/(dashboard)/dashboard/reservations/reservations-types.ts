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
  pricePending?: boolean;
  isCustomItem: boolean;
  productSnapshot: {
    name: string;
  };
  product: {
    id: string;
    name: string;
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
  method: "cash" | "card" | "transfer" | "check" | "other" | "stripe";
  status: "pending" | "completed" | "failed" | "refunded" | "authorized" | "cancelled";
  refundOfPaymentId?: string | null;
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
}

export interface Reservation {
  id: string;
  number: string;
  internalTitle?: string | null;
  bookedByName?: string | null;
  source?: string | null;
  status: ReservationStatus | null;
  startDate: Date;
  /** Null for open-ended reservations (no return date yet). */
  endDate: Date | null;
  subtotalAmount: string;
  depositAmount: string;
  totalAmount: string;
  customer: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    companyName: string | null;
  };
  items: ReservationItem[];
  payments: Payment[];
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
