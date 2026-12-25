import type { customers, reservations } from "@louez/db";

export type CustomerDetail = Pick<
  typeof customers.$inferSelect,
  | "id"
  | "customerType"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "companyName"
  | "companyNumber"
  | "companyNumberScheme"
  | "vatNumber"
  | "address"
  | "city"
  | "postalCode"
  | "country"
  | "notes"
  | "createdAt"
> &
  // The profile blocks: the landing demos leave them out.
  Partial<
    Pick<
      typeof customers.$inferSelect,
      "birthDate" | "acquisitionSource" | "acquisitionSourceDetail" | "createdVia" | "socialLinks"
    >
  >;

export type CustomerHistoryReservation = Pick<
  typeof reservations.$inferSelect,
  "id" | "number" | "status" | "startDate" | "endDate" | "totalAmount" | "billingSnapshot"
> & {
  /** When the booking was made; the landing demos go by the rental start instead. */
  createdAt?: Date;
  /** What was paid and is owed; left out, nothing was received. */
  balance?: CustomerReservationBalance;
  items: {
    id: string;
    quantity: number;
    product: { name: string } | null;
    /** A one-off item typed into the reservation, not a catalog product. */
    isCustomItem?: boolean;
    /** The item as booked; holds the name of custom items. */
    productSnapshot?: { name: string } | null;
  }[];
};

/** One reservation's money, as its own page reads it (`getReservationBalance`). */
export type CustomerReservationBalance = {
  rentalAmount: number;
  /** What settles the rental (`getRentalPaid`): the customer's spending. */
  rentalPaid: number;
  rentalRemaining: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /**
   * A deposit hold the customer's card still carries (`hasLiveDepositAuthorization`):
   * it stands for the deposit. Left out (landing demos), no hold.
   */
  depositAuthorized?: boolean;
  /** The deposit held, less the damages declared (`getDepositStillToReturn`). */
  depositStillToReturn?: number;
  /** Still owed for late returns, apart from the rental. Left out (landing demos), none. */
  lateFeeDue?: number;
};

export type CustomerStats = {
  totalReservations: number;
  completedReservations: number;
  totalSpent: number;
  avgOrderValue: number;
};
