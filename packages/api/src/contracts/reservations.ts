import { CONTRACT_SIGNATURE_METHODS, reservations } from "@louez/db/schema";
import { RENTAL_PAYMENT_STATUSES } from "@louez/utils";
import { z } from "zod";

import { answerPageInput } from "../platform/answer-pages";
import { apiError } from "../platform/errors";
import { depositReturnFollowUpSchema } from "./deposit-returns";
import { lateFeeChargeSchema, lateFeeRequestInput, lateFeeSchema } from "./late-fees";
import { resourceLinksSchema } from "./links";
import { contractStateSchema, signedDocumentSchema } from "./signing";
import {
  ARCHIVE_BLOCKER_TEXTS,
  RESERVATION_ARCHIVE_BLOCKERS,
  RESERVATION_ARCHIVED_FILTERS,
  RESERVATION_YEAR_MAX,
  RESERVATION_YEAR_MIN,
  type ReservationArchiveBlocker,
} from "./reservation-archive";
import { storeInstant, STORE_INSTANT_NOTE } from "./store-instant";
import { STRIPE_REFUND_STATUSES } from "./stripe-refunds";

/**
 * The reservations follow-up contract: lists, detail, counters, calendar,
 * status changes, cancellation and notes, on every transport, and the
 * domain's errors. No database here.
 *
 * A caller that may not read customers (the member's role cut down to the
 * connection's scopes) gets every reservation without its customer: the
 * customer, the billing identity, the delivery and return addresses, and
 * every free text that may name them (notes, activity descriptions and
 * details, payment notes) are null or empty. A caller that may not read
 * payments gets no payment rows nor Stripe ids: only what was paid toward
 * the rental (`rentalPaid`), as the dashboard's list shows it.
 *
 * Every reservation an output holds carries `links`, its dashboard page; a
 * customer shown with it carries the customer's. The base schemas below are
 * what the services build; the outputs add the links (the router fills them
 * from `ports.urls`).
 */

/** Longest search `reservations.list` takes, in characters. */
export const RESERVATION_SEARCH_MAX = 100;
/** Largest page `reservations.list` returns, and its default. */
export const RESERVATION_PAGE_MAX = 100;
export const RESERVATION_PAGE_DEFAULT = 25;
/**
 * A bound on numbered pages, only so the offset stays a sane number: no store
 * has that many pages. The dashboard's pagination offers every page there is.
 */
export const RESERVATION_PAGE_NUMBER_MAX = 1_000_000;
/** Deepest row an API or agent caller reaches with page numbers; past it, the cursor. */
export const RESERVATION_AGENT_OFFSET_MAX = 10_000;
/** Widest window the calendar and the planning read at once, in days. */
export const RESERVATION_WINDOW_MAX_DAYS = 400;
/** Most rows `reservations.listUpcoming` and `reservations.listOverdue` return per list. */
export const RESERVATION_AGENDA_MAX = 200;
export const RESERVATION_AGENDA_DEFAULT = 50;
/** Longest look-ahead of `reservations.listUpcoming`, in days. */
export const RESERVATION_UPCOMING_MAX_DAYS = 90;

const idSchema = z.string().min(1).max(64);
const moneySchema = z.string();

export const RESERVATION_STATUSES = [
  "pending",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "quote",
  "declined",
] as const;
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof reservationStatusSchema>;

const paymentTypeSchema = z.enum([
  "rental",
  "deposit",
  "deposit_return",
  "damage",
  "deposit_hold",
  "deposit_capture",
  "adjustment",
  "late_fee",
]);
export const RESERVATION_PAYMENT_METHODS = [
  "cash",
  "card",
  "transfer",
  "check",
  "other",
  "stripe",
] as const;
export type ReservationPaymentMethod = (typeof RESERVATION_PAYMENT_METHODS)[number];
const paymentMethodSchema = z.enum(RESERVATION_PAYMENT_METHODS);
const paymentStatusSchema = z.enum([
  "pending",
  "completed",
  "failed",
  "refunded",
  "authorized",
  "cancelled",
]);
/**
 * On a `deposit_hold` row, since when its release is owed: the reservation holds
 * another authorization, and Louez asked Stripe to cancel this one. A hold row's
 * `status` follows Stripe: `pending` is an authorization the store asked for and
 * Stripe has not confirmed, `failed` one it refused, `authorized` one it holds (the
 * reservation's, unless its release is owed), `completed` one that was captured,
 * `cancelled` one that holds nothing. None of them is money: a capture is its own
 * `deposit_capture` row. The reservation's hold is its `depositStatus` and
 * `depositPaymentIntentId`.
 */
const releaseOwedAtSchema = z.date().nullable();
// Replayed operations recorded before late fees lack this field.
const retainedFromPaymentIdSchema = z
  .string()
  .nullish()
  .describe(
    "On a late_fee kept from the deposit: the deposit payment, or the capture of the card hold, it is kept from. No new money came in. Null on every other payment.",
  );
/** Where the reservation's deposit hold stands; `authorized` holds until its expiry. */
const depositStatusSchema = z
  .enum(["none", "pending", "card_saved", "authorized", "captured", "released", "failed"])
  .nullable();
const attributesSchema = z.record(z.string(), z.string());
/** A JSON column kept as stored (pricing breakdowns, snapshots, activity details). */
const jsonObjectSchema = z.record(z.string(), z.unknown());

/** The customer of a reservation; null when the caller may not read customers. */
const customerSummarySchema = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
});

/** What every reservation, and every customer shown with one, gets in an output. */
const linksShape = {
  /** Its page in the dashboard: the URL to give the user. */
  links: resourceLinksSchema,
};
const customerSummaryOutput = customerSummarySchema.extend(linksShape);

// --- List --------------------------------------------------------------------

/** The list's `status` filter: `all`, or one status (`cancelled` covers the refusals too). */
export const RESERVATION_LIST_STATUSES = [
  "all",
  "pending",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "quote",
] as const;

/**
 * The list's sorts, the dashboard table's sortable columns. Each reads its
 * value in one column or expression, then the id, so the order is total.
 */
export const RESERVATION_SORTS = [
  "number",
  "customer",
  "status",
  "startDate",
  "endDate",
  "amount",
  "paymentStatus",
] as const;
export type ReservationSort = (typeof RESERVATION_SORTS)[number];
export const RESERVATION_SORT_DIRECTIONS = ["asc", "desc"] as const;
export const RESERVATION_LIST_PERIODS = ["today", "week", "month", "overdue"] as const;
export const RESERVATION_LIST_OPERATIONS = ["departure", "return"] as const;

/**
 * The characters of the longest key a cursor of the list holds: a customer's
 * name for the customer sort (first and last, 255 each in the schema, a space
 * between) and the last row's id (21).
 */
const RESERVATION_CURSOR_KEY_MAX = 255 + 1 + 255 + 21;
/**
 * The longest `nextCursor` the list gives: JSON writes a character in 6 bytes
 * at most (a control character, `\u001f`), the rest of the cursor (its field
 * names, sort and direction) in under 64, and base64url writes 3 bytes in 4
 * characters.
 */
export const RESERVATION_CURSOR_MAX = Math.ceil((6 * RESERVATION_CURSOR_KEY_MAX + 64) / 3) * 4;

export const listReservationsInput = z.object({
  status: z
    .enum(RESERVATION_LIST_STATUSES)
    .optional()
    .describe(
      "Only this status. cancelled also covers rejected and declined. Default all, which leaves out cancelled, rejected and declined reservations unless `search` is set or `archived` is only.",
    ),
  archived: z
    .enum(RESERVATION_ARCHIVED_FILTERS)
    .optional()
    .describe(
      "include (default): archived reservations with the others; exclude: without them, as the dashboard's daily list; only: the archived ones alone, as the dashboard's archive. The counts follow it.",
    ),
  year: z.coerce
    .number()
    .int()
    .min(RESERVATION_YEAR_MIN)
    .max(RESERVATION_YEAR_MAX)
    .optional()
    .describe(
      "Only reservations whose rental starts in this calendar year, in the store's time zone.",
    ),
  period: z
    .enum(RESERVATION_LIST_PERIODS)
    .optional()
    .describe(
      "today: on the store's clock, what starts or ends today and what was picked up or returned today; with an operation, only what starts (departure) or ends (return) today. week (Monday to Sunday) and month: what starts in it, or ends with operation return. overdue: left over from a previous day of the store, a hand-over never recorded (confirmed, its start before today) or a return never recorded (ongoing, its end before today), the figures get_dashboard_stats gives; operation keeps one of the two.",
    ),
  operation: z
    .enum(RESERVATION_LIST_OPERATIONS)
    .optional()
    .describe(
      "Narrows `period` to departures (the start) or returns (the end). Without it, today and overdue hold both, week and month read the start.",
    ),
  paymentMethod: paymentMethodSchema
    .optional()
    .describe(
      "Only reservations with a completed payment by this method. Needs read access to payments.",
    ),
  search: z
    .string()
    .trim()
    .max(RESERVATION_SEARCH_MAX)
    .optional()
    .describe(
      "Part of the reservation number, or of the customer's name (only when the connection may read customers).",
    ),
  sort: z
    .enum(RESERVATION_SORTS)
    .optional()
    .describe(
      "number; customer (first then last name, a reservation without one first ascending; needs read access to customers); status (in the order of the status list: pending, confirmed, ongoing, completed, cancelled, rejected, quote, declined); startDate (default); endDate; amount (the total); paymentStatus (the rental's, as each item's paymentStatus gives it: descending, unpaid, then partial, then paid, then the quotes and the cancelled, rejected or declined reservations, which have none). Ties are broken by id, so pages never skip nor repeat a reservation.",
    ),
  sortDirection: z.enum(RESERVATION_SORT_DIRECTIONS).optional().describe("Default desc."),
  cursor: z
    .string()
    .max(RESERVATION_CURSOR_MAX)
    .optional()
    .describe(
      "The nextCursor of the previous page, with the same filters and sort. Leave it out for the first page.",
    ),
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(RESERVATION_PAGE_NUMBER_MAX)
    .optional()
    .describe(
      `A page number, for numbered pages (1 is the first); ignored when cursor is set. Use cursor to read further: through the API, page × limit stops at ${RESERVATION_AGENT_OFFSET_MAX}.`,
    ),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(RESERVATION_PAGE_MAX)
    .optional()
    .describe(
      `Reservations per page, ${RESERVATION_PAGE_MAX} at most, ${RESERVATION_PAGE_DEFAULT} by default.`,
    ),
});
export type ListReservationsInput = z.infer<typeof listReservationsInput>;

/** The customer's acceptance of the contract, apart from the store's validation of it. */
const contractSignatureShape = {
  /** When the customer accepted the contract; null while they have not. */
  signedAt: z.date().nullable(),
  /** Where they accepted it; null while they have not. */
  signatureMethod: z.enum(CONTRACT_SIGNATURE_METHODS).nullable(),
};

// --- Preparation ---------------------------------------------------------------

/** The statuses a reservation is marked, or unmarked, prepared in: confirmed, not yet picked up. */
export const RESERVATION_PREPARABLE_STATUSES = [
  "confirmed",
] as const satisfies readonly ReservationStatus[];

/**
 * Why a reservation stopped being marked prepared, as its history records it:
 * the team unmarked it, or its lines, assigned units, dates or required
 * details changed before pickup.
 */
export const PREPARATION_CLEARED_REASONS = [
  "unmarked",
  "items_changed",
  "units_changed",
  "dates_changed",
  "details_changed",
] as const;
export type PreparationClearedReason = (typeof PREPARATION_CLEARED_REASONS)[number];

const preparedAtSchema = z
  .date()
  .nullable()
  .describe(
    "When the team marked the reservation prepared, ready for pickup; null while it is not. Cleared when its lines, assigned units, dates or required details change before pickup.",
  );

const preparedBySchema = z
  .object({ id: z.string(), name: z.string().nullable() })
  .nullable()
  .describe("The team member who marked it prepared; null while it is not marked.");

const pickupDayUnbilledShape = {
  pickupDayUnbilled: z
    .boolean()
    .describe(
      "Unbilled evening pickup: true when the pickup day is not billed. Decided when the reservation was created (the store's rule, or the store's choice) and kept when the store's rule changes; only the store's edit changes it.",
    ),
  billedPeriod: z
    .object({
      start: z.date().describe("00:00, in `timezone`, on the day after pickup."),
      end: z.date().describe("00:00, in `timezone`, on the day after return."),
      days: z.number().int().describe("Calendar days billed, the return day included."),
      timezone: z
        .string()
        .describe(
          "The IANA time zone the days are counted in: the store's when the reservation was priced, kept when the store changes its own.",
        ),
    })
    .nullable()
    .describe(
      "The days billed when the pickup day is not: from the day after pickup through the return day. Lines priced per day or longer are billed over it; hourly, half-day and flat-rate ones, the stock and every rule keep startDate and endDate. Null when the reservation bills its real dates.",
    ),
};

const deliveryFeeShape = {
  deliveryFee: moneySchema
    .nullable()
    .describe('What the reservation pays for its delivery, both legs together; "0.00" when free.'),
  deliveryFeeManual: z
    .boolean()
    .describe(
      "true: the store set deliveryFee by hand, and no calculation replaces it while a leg goes to an address. false: the store's rates gave it.",
    ),
};

const reservationListItemSchema = z.object({
  id: z.string(),
  number: z.string(),
  status: reservationStatusSchema,
  source: z.string().nullable(),
  startDate: z.date(),
  endDate: z.date(),
  ...pickupDayUnbilledShape,
  createdAt: z.date(),
  subtotalAmount: moneySchema,
  depositAmount: moneySchema,
  totalAmount: moneySchema,
  ...deliveryFeeShape,
  /** The deposit hold, read with its expiry: a live one stands for the deposit. */
  depositStatus: depositStatusSchema,
  depositAuthorizationExpiresAt: z.date().nullable(),
  ...contractSignatureShape,
  /** When the store archived it; null while it is not archived. */
  archivedAt: z.date().nullable(),
  preparedAt: preparedAtSchema,
  customer: customerSummarySchema.nullable(),
  /** What was paid toward the rental, refunds taken off. */
  rentalPaid: moneySchema,
  paymentStatus: z
    .enum(RENTAL_PAYMENT_STATUSES)
    .nullable()
    .describe(
      "Where the rental's payment stands, deposits left out: paid when nothing more can be asked for it (rentalPaid against totalAmount), partial when part of it is paid, unpaid otherwise. Null for a quote and a cancelled, rejected or declined reservation, which ask for no payment.",
    ),
  /** Still owed for its late returns, apart from its total; null without read access to payments. */
  lateFeeDue: moneySchema.nullable(),
  /** The reservation's currency, its amounts'. */
  currency: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      quantity: z.number().int(),
      isCustomItem: z.boolean(),
      productSnapshot: z.object({ name: z.string() }),
      /** `images`: the product's photo URLs, the first shown on the list's row. */
      product: z
        .object({ id: z.string(), name: z.string(), images: z.array(z.string()).nullable() })
        .nullable(),
      selectedAttributes: attributesSchema.nullable(),
    }),
  ),
  /** The payment rows; empty when the caller may not read payments. */
  payments: z.array(
    z.object({
      id: z.string(),
      amount: moneySchema,
      type: paymentTypeSchema,
      method: paymentMethodSchema,
      status: paymentStatusSchema,
      releaseOwedAt: releaseOwedAtSchema,
      refundOfPaymentId: z.string().nullable(),
      retainedFromPaymentId: retainedFromPaymentIdSchema,
      // Together they tell a Stripe refund row from the charge it refunds.
      stripeRefundId: z.string().nullable(),
      stripePaymentIntentId: z.string().nullable(),
      stripeCheckoutSessionId: z.string().nullable(),
    }),
  ),
});
export type ReservationListItem = z.infer<typeof reservationListItemSchema>;

/** Reservations per dashboard tab, all filters left out. */
export const reservationCountsSchema = z.object({
  /** Every status but cancelled, rejected and declined. */
  all: z.number().int(),
  pending: z.number().int(),
  confirmed: z.number().int(),
  ongoing: z.number().int(),
  completed: z.number().int(),
  /** Cancelled, rejected and declined together. */
  cancelled: z.number().int(),
  quote: z.number().int(),
});
export type ReservationCounts = z.infer<typeof reservationCountsSchema>;

/** A page of the list, as the service builds it. */
export const reservationsPageSchema = z.object({
  items: z.array(reservationListItemSchema),
  /** Null on the last page. */
  nextCursor: z.string().nullable(),
  /** Reservations that match the filters, all pages together. */
  totalCount: z.number().int(),
  counts: reservationCountsSchema,
  /** Currency of every amount. */
  currency: z.string(),
});
export type ReservationsPage = z.infer<typeof reservationsPageSchema>;

export const listReservationsOutput = reservationsPageSchema.extend({
  items: z.array(
    reservationListItemSchema.extend({
      ...linksShape,
      customer: customerSummaryOutput.nullable(),
    }),
  ),
});

// --- Detail ------------------------------------------------------------------

export const getReservationInput = z.object({ id: idSchema });

export const locationSnapshotSchema = z.object({
  type: z.enum(["primary", "additional"]),
  name: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string().nullable(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
});

const billingSnapshotSchema = z.object({
  customerType: z.enum(["individual", "business"]),
  companyName: z.string().nullable(),
  companyNumber: z.string().nullable(),
  companyNumberScheme: z.enum(["fr_siren", "be_bce"]).nullable(),
  vatNumber: z.string().nullable(),
});

export const reservationReturnUnitSchema = z.object({
  productUnitId: z
    .string()
    .nullable()
    .describe("The product unit; null once the unit was deleted (its identifier stays)."),
  identifier: z.string().describe("The unit's identifier when it came back."),
  downtimeId: z
    .string()
    .nullable()
    .describe("The downtime the unit went into when it came back damaged; null for none."),
});

/** One partial return of a line: one per line and action. */
export const reservationReturnSchema = z.object({
  id: z.string(),
  reservationItemId: z.string(),
  actionKey: z
    .string()
    .describe("The action it came back with: the returns of one action share it."),
  quantity: z.number().int().describe("How many units came back, the tracked units included."),
  units: z.array(reservationReturnUnitSchema).describe("The tracked units that came back."),
  returnedAt: z
    .date()
    .describe("When it came back: its stock is free from then, plus the turnover buffer."),
  returnedByUserId: z.string().nullable(),
  cancelledAt: z
    .date()
    .nullable()
    .describe(
      "When the store undid it; null while it stands. An undone return holds no stock back.",
    ),
  cancelledByUserId: z.string().nullable(),
});
export type ReservationReturn = z.infer<typeof reservationReturnSchema>;

export const reservationSchema = z.object({
  id: z.string(),
  number: z.string(),
  status: reservationStatusSchema,
  source: z.string().nullable(),
  locale: z.string().nullable(),
  currency: z.string(),
  startDate: z.date(),
  endDate: z.date(),
  ...pickupDayUnbilledShape,
  createdAt: z.date(),
  updatedAt: z.date(),
  pickedUpAt: z.date().nullable(),
  returnedAt: z.date().nullable(),
  /**
   * When the store archived it: out of the daily list and the planning, its
   * status, amounts, payments and documents as they were. Null while it is not.
   */
  archivedAt: z.date().nullable(),
  /**
   * What keeps it from being archived now; empty when it can be
   * (`reservations.archive`). Without read access to payments, only
   * `open_status`: the others tell of its money.
   */
  archiveBlockers: z.array(z.enum(RESERVATION_ARCHIVE_BLOCKERS)),
  ...contractSignatureShape,
  /** Where its contract stands: signed, unsigned, or signed before its terms changed. */
  contract: contractStateSchema,
  /**
   * The versions of its contract and inspection reports the customer signed,
   * newest first per document: each kept as it was signed
   * (`GET /reservations/{id}/signed-documents/{documentId}`). Without
   * customers read, without the signer's name.
   */
  signedDocuments: z.array(signedDocumentSchema),
  preparedAt: preparedAtSchema,
  preparedBy: preparedBySchema,
  preparationToken: z
    .string()
    .describe(
      "What a preparation covers as it stands (the dates, each line and its assigned units, the required details of the customer and of the rented units). Send it back when marking the reservation prepared: a change made since is refused instead of being marked prepared unseen.",
    ),
  missingInspection: z
    .enum(["departure", "return"])
    .nullable()
    .describe(
      "The inspection the store requires before the next step (departure before the pickup of a confirmed reservation, return before the return of an ongoing one) and that was not finished yet: that step is refused with INSPECTION_REQUIRED until it is. Null when nothing is missing.",
    ),
  subtotalAmount: moneySchema,
  depositAmount: moneySchema,
  totalAmount: moneySchema,
  subtotalExclTax: moneySchema.nullable(),
  taxAmount: moneySchema.nullable(),
  taxRate: moneySchema.nullable(),
  /**
   * How its prices were given: with tax ("inclusive", the subtotal includes
   * it) or before tax ("exclusive", the tax comes on top); null when the
   * reservation did not record it.
   */
  taxDisplayMode: z.enum(["inclusive", "exclusive"]).nullable(),
  discountAmount: moneySchema.nullable(),
  ...deliveryFeeShape,
  promoCodeSnapshot: z
    .object({ code: z.string(), type: z.enum(["percentage", "fixed"]), value: z.number() })
    .nullable(),
  depositStatus: depositStatusSchema,
  depositAuthorizationExpiresAt: z.date().nullable(),
  /** The card saved for the deposit, by its Stripe id; null when none, or without payments read. */
  stripePaymentMethodId: z.string().nullable(),
  /** What was paid toward the rental, refunds taken off. */
  rentalPaid: moneySchema,
  depositReturn: depositReturnFollowUpSchema
    .nullable()
    .describe(
      "Once the rental is returned, the follow-up of its deposit against the store's deadline: what was held on a card, collected, kept, given back and is left to give back, and by when. Null when the store keeps no deposit return deadline, before the return, when the reservation holds no deposit, and without read access to payments.",
    ),
  // Replayed operations recorded before late fees lack this field.
  lateFee: lateFeeSchema
    .nullish()
    .describe(
      "Its late fees: the rule it was created with, what returning it now would charge, what its returns charged and what is still owed, apart from its total. Null when it was created without a rule: a late return then costs nothing.",
    ),
  customerNotes: z.string().nullable(),
  /** The team's notes; null without customers read, as they may name the customer. */
  internalNotes: z.string().nullable(),
  /** store or address, for each leg. */
  outboundMethod: z.string(),
  returnMethod: z.string(),
  deliveryOption: z.string().nullable(),
  deliveryAddress: z.string().nullable(),
  deliveryCity: z.string().nullable(),
  deliveryPostalCode: z.string().nullable(),
  deliveryCountry: z.string().nullable(),
  /** The unit both legs were priced in; null when neither has a distance. */
  distanceUnit: z.enum(reservations.deliveryDistanceUnit.enumValues).nullable(),
  /** From the store to the customer, in `distanceUnit`. */
  deliveryDistance: moneySchema.nullable(),
  /** Null when the leg was priced in miles. */
  deliveryDistanceKm: moneySchema.nullable(),
  returnAddress: z.string().nullable(),
  returnCity: z.string().nullable(),
  returnPostalCode: z.string().nullable(),
  returnCountry: z.string().nullable(),
  /** From the customer back to the store, in `distanceUnit`. */
  returnDistance: moneySchema.nullable(),
  /** Null when the leg was priced in miles. */
  returnDistanceKm: moneySchema.nullable(),
  pickupLocationSnapshot: locationSnapshotSchema.nullable(),
  returnLocationSnapshot: locationSnapshotSchema.nullable(),
  /** Who the reservation is billed to, frozen at booking; null on older rows. */
  billingSnapshot: billingSnapshotSchema.nullable(),
  tulipInsuranceOptIn: z.boolean().nullable(),
  tulipInsuranceAmount: moneySchema.nullable(),
  tulipContractId: z.string().nullable(),
  tulipContractStatus: z.string().nullable(),
  /** Products of the reservation that the store's insurance covers. */
  insuredProductIds: z.array(z.string()),
  customerId: z.string().nullable(),
  customer: z
    .object({
      id: z.string(),
      customerType: z.enum(["individual", "business"]),
      firstName: z.string(),
      lastName: z.string(),
      email: z.string(),
      phone: z.string().nullable(),
      companyName: z.string().nullable(),
      companyNumber: z.string().nullable(),
      companyNumberScheme: z.enum(["fr_siren", "be_bce"]).nullable(),
      vatNumber: z.string().nullable(),
      address: z.string().nullable(),
      city: z.string().nullable(),
      postalCode: z.string().nullable(),
      country: z.string().nullable(),
    })
    .nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      productId: z.string().nullable(),
      isCustomItem: z.boolean(),
      // Replayed operations recorded before per-line insurance lack this field.
      tulipInsured: z
        .boolean()
        .nullish()
        .describe(
          "Insurance choice for this line. Null follows the reservation. Coverage also requires the product in insuredProductIds.",
        ),
      quantity: z.number().int(),
      consumedQuantity: z.number().int(),
      unitPrice: moneySchema,
      depositPerUnit: moneySchema,
      totalPrice: moneySchema,
      taxRate: moneySchema.nullable(),
      taxAmount: moneySchema.nullable(),
      priceExclTax: moneySchema.nullable(),
      totalExclTax: moneySchema.nullable(),
      pricingBreakdown: jsonObjectSchema.nullable(),
      productSnapshot: z.object({
        name: z.string(),
        description: z.string().nullish(),
        images: z.array(z.string()).nullish(),
        combinationKey: z.string().nullish(),
        selectedAttributes: attributesSchema.nullish(),
      }),
      combinationKey: z.string().nullable(),
      selectedAttributes: attributesSchema.nullable(),
      product: z
        .object({
          id: z.string(),
          name: z.string(),
          images: z.array(z.string()).nullable(),
          price: moneySchema,
          deposit: moneySchema.nullable(),
          quantity: z.number().int(),
          stockKind: z.enum(["returnable", "consumable", "untracked"]),
          trackUnits: z.boolean(),
          pricingKind: z.enum(["duration", "fixed"]),
          pricingMode: z.enum(["hour", "day", "week"]).nullable(),
          basePeriodMinutes: z.number().int().nullable(),
          enforceStrictTiers: z.boolean(),
          bookingAttributeAxes: z
            .array(z.object({ key: z.string(), label: z.string(), position: z.number() }))
            .nullable(),
        })
        .nullable(),
      assignedUnits: z.array(
        z.object({
          id: z.string(),
          productUnitId: z.string().nullable(),
          identifierSnapshot: z.string(),
          assignedAt: z.date(),
        }),
      ),
      /** Its partial returns, the undone ones included, oldest first. */
      returns: z.array(reservationReturnSchema),
    }),
  ),
  /** The payment rows; empty when the caller may not read payments. Notes are null without customers read. */
  payments: z.array(
    z.object({
      id: z.string(),
      amount: moneySchema,
      currency: z.string().nullable(),
      type: paymentTypeSchema,
      method: paymentMethodSchema,
      status: paymentStatusSchema,
      notes: z.string().nullable(),
      paidAt: z.date().nullable(),
      createdAt: z.date(),
      refundOfPaymentId: z.string().nullable(),
      retainedFromPaymentId: retainedFromPaymentIdSchema,
      keptAmount: moneySchema
        .nullish()
        .describe(
          "On a `deposit_capture` that also took late fees: the rest of it, which the store keeps for damage or loss. Null on every other row.",
        ),
      // Replayed operations recorded before it lack this field.
      invoiced: z
        .boolean()
        .optional()
        .describe(
          "An invoice bills it, or a credit note its refund: it cannot be deleted (`PAYMENT_INVOICED`), only refunded, with a credit note.",
        ),
      capturedAmount: moneySchema.nullable(),
      authorizationExpiresAt: z.date().nullable(),
      releaseOwedAt: releaseOwedAtSchema,
      stripeRefundId: z.string().nullable(),
      stripePaymentIntentId: z.string().nullable(),
      stripeCheckoutSessionId: z.string().nullable(),
      stripeAccountId: z
        .string()
        .nullable()
        .describe(
          "The Stripe connected account the payment was taken, held or refunded on, which may be one the store has left since. Null for a payment recorded by hand.",
        ),
      sessionSettledAt: z
        .date()
        .nullable()
        .describe(
          "On a rental payment's Checkout Session: when Louez learnt from Stripe that it can no longer be paid. Null while that is not known, and on every other row.",
        ),
    }),
  ),
  /**
   * The refunds of its online payments asked through Louez (`refund_payment`), oldest
   * first; empty when the caller may not read payments. Each is read again by `get_refund`.
   */
  refunds: z.array(
    z.object({
      id: z.string().describe("The refund's ID, as `get_refund` reads it."),
      paymentId: z.string().describe("The payment it gives money back from."),
      refundPaymentId: z
        .string()
        .nullable()
        .describe("Its own row among `payments`, once Stripe made the refund; null before."),
      status: z
        .enum(STRIPE_REFUND_STATUSES)
        .describe(
          "`pending` until Stripe gives the final outcome (its row may already be among the payments: the customer has not received it yet, and it may still fail); `succeeded`; `failed`, its row then failed.",
        ),
      amount: z.string().describe("The amount given back, in the payment's currency."),
      currency: z.string(),
      createdAt: z.date().describe("When it was asked."),
      failure: z
        .object({ code: z.string(), message: z.string().nullable() })
        .nullable()
        .describe("Why Stripe made no refund, or why its refund failed; null unless failed."),
      requestedBy: z
        .object({ name: z.string().nullable(), email: z.string(), image: z.string().nullable() })
        .nullable()
        .describe(
          "The person who refunded it from the dashboard; null when an agent asked it (see `approvedBy`).",
        ),
      approvedBy: z
        .object({ name: z.string().nullable(), email: z.string(), image: z.string().nullable() })
        .nullable()
        .describe("The person who approved it, when one did."),
    }),
  ),
  /**
   * The disputes opened on its online payments, oldest first; empty when the caller may
   * not read payments. An open one stops any refund of its payment.
   */
  disputes: z.array(
    z.object({
      paymentId: z.string().describe("The payment disputed."),
      status: z
        .enum(["open", "won", "lost"])
        .describe(
          "`open` while the customer's bank holds the money: the payment cannot be refunded until it ends.",
        ),
    }),
  ),
  documents: z.array(
    z.object({
      id: z.string(),
      type: z.string(),
      number: z.string(),
      fileName: z.string(),
      generatedAt: z.date(),
    }),
  ),
  /**
   * Newest first. Without customers read, `description` and `metadata` are
   * null. Without payments read, payment and deposit entries have no
   * description, and `metadata` keeps only the keys each type lists as free
   * of payment data.
   */
  activity: z.array(
    z.object({
      id: z.string(),
      activityType: z.string(),
      description: z.string().nullable(),
      metadata: jsonObjectSchema.nullable(),
      createdAt: z.date(),
      user: z
        .object({ name: z.string().nullable(), email: z.string(), image: z.string().nullable() })
        .nullable(),
    }),
  ),
});
export type Reservation = z.infer<typeof reservationSchema>;

export const reservationOutput = reservationSchema.extend({
  ...linksShape,
  customer: reservationSchema.shape.customer.unwrap().extend(linksShape).nullable(),
});

// --- Counters ----------------------------------------------------------------

export const pollReservationsInput = z.object({});

/** The counters, as the service builds them. */
export const reservationPollSchema = z.object({
  /** Requests waiting for the store's answer. */
  pendingCount: z.number().int(),
  /** Supplier invoices received and not handled yet. */
  pendingSupplierInvoices: z.number().int(),
  totalCount: z.number().int(),
  counts: reservationCountsSchema,
  /** The five newest pending requests. */
  pendingReservations: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      status: reservationStatusSchema,
      createdAt: z.string().datetime(),
      startDate: z.string().datetime(),
      /** Null when the caller may not read customers. */
      customerName: z.string().nullable(),
      /** The first product photo of the request, as the home's row shows it. */
      photo: z.string().nullable(),
    }),
  ),
  /** The newest pending request made online, for the dashboard's new-request sound. */
  latestReservation: z
    .object({
      id: z.string(),
      number: z.string(),
      status: reservationStatusSchema,
      createdAt: z.string().datetime(),
    })
    .nullable(),
  timestamp: z.string().datetime(),
});
export type ReservationPoll = z.infer<typeof reservationPollSchema>;

export const pollReservationsOutput = reservationPollSchema.extend({
  pendingReservations: z.array(
    reservationPollSchema.shape.pendingReservations.element.extend(linksShape),
  ),
  latestReservation: reservationPollSchema.shape.latestReservation
    .unwrap()
    .extend(linksShape)
    .nullable(),
});

// --- Calendar and planning ---------------------------------------------------

export const reservationWindowInput = z.object({
  from: storeInstant.describe(
    `Start of the window: reservations that end on or after it. ${STORE_INSTANT_NOTE}`,
  ),
  to: storeInstant.describe(
    `End of the window, at most ${RESERVATION_WINDOW_MAX_DAYS} days after from, written the same way: reservations that start on or before it.`,
  ),
  ...answerPageInput,
});

const deliveryLegSchema = z.object({
  address: z.string().nullable(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string().nullable(),
});

export const calendarEntrySchema = z.object({
  id: z.string(),
  number: z.string(),
  status: reservationStatusSchema,
  startDate: z.date(),
  endDate: z.date(),
  subtotalAmount: moneySchema,
  depositAmount: moneySchema,
  totalAmount: moneySchema,
  outboundMethod: z.string(),
  returnMethod: z.string(),
  /** The legs' addresses; null without customers read. */
  deliveryAddress: z.string().nullable(),
  deliveryCity: z.string().nullable(),
  deliveryPostalCode: z.string().nullable(),
  deliveryCountry: z.string().nullable(),
  returnAddress: z.string().nullable(),
  returnCity: z.string().nullable(),
  returnPostalCode: z.string().nullable(),
  returnCountry: z.string().nullable(),
  /** The store's places each leg was booked at, as frozen at booking; null on a delivered leg. */
  pickupLocationSnapshot: locationSnapshotSchema.nullable(),
  returnLocationSnapshot: locationSnapshotSchema.nullable(),
  customer: z.object({ id: z.string(), firstName: z.string(), lastName: z.string() }).nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      quantity: z.number().int(),
      productSnapshot: z
        .object({ name: z.string(), images: z.array(z.string()).nullish() })
        .nullable(),
      product: z
        .object({
          id: z.string(),
          name: z.string(),
          images: z.array(z.string()).nullable(),
          displayOrder: z.number().nullable(),
        })
        .nullable(),
    }),
  ),
});
export type CalendarEntry = z.infer<typeof calendarEntrySchema>;

export const listCalendarPeriodOutput = z.object({
  items: z.array(
    calendarEntrySchema.extend({
      ...linksShape,
      customer: calendarEntrySchema.shape.customer.unwrap().extend(linksShape).nullable(),
    }),
  ),
  currency: z.string(),
  /** Null on the last page (`answerPage`). */
  nextCursor: z.string().nullable(),
});

/** One reservation's lines of one product, as the planning draws them. */
export const planningEntrySchema = z.object({
  id: z.string(),
  productId: z.string(),
  number: z.string(),
  status: reservationStatusSchema,
  startDate: z.date(),
  endDate: z.date(),
  /** Null without customers read. */
  customerId: z.string().nullable(),
  customerName: z.string().nullable(),
  subtotalAmount: moneySchema,
  depositAmount: moneySchema,
  totalAmount: moneySchema,
  quantity: z.number().int(),
  assignedUnitIds: z.array(z.string()),
  items: z.array(
    z.object({
      productId: z.string(),
      name: z.string(),
      quantity: z.number().int(),
      imageUrl: z.string().nullable(),
    }),
  ),
  /** The legs delivered to an address; null for the store, and without customers read. */
  outboundDelivery: deliveryLegSchema.nullable(),
  returnDelivery: deliveryLegSchema.nullable(),
});
export type PlanningEntry = z.infer<typeof planningEntrySchema>;

export const getPlanningTimelineOutput = z.object({
  items: z.array(planningEntrySchema.extend(linksShape)),
  currency: z.string(),
  /** Null on the last page (`answerPage`). */
  nextCursor: z.string().nullable(),
});

// --- Agenda ------------------------------------------------------------------

const agendaLimit = z.coerce
  .number()
  .int()
  .min(1)
  .max(RESERVATION_AGENDA_MAX)
  .optional()
  .describe(
    `Rows per list, ${RESERVATION_AGENDA_MAX} at most, ${RESERVATION_AGENDA_DEFAULT} by default.`,
  );

const agendaEntrySchema = z.object({
  id: z.string(),
  number: z.string(),
  status: reservationStatusSchema,
  startDate: z.date(),
  endDate: z.date(),
  totalAmount: moneySchema,
  preparedAt: preparedAtSchema,
  customer: customerSummarySchema.nullable(),
});
const agendaEntryOutput = agendaEntrySchema.extend({
  ...linksShape,
  customer: customerSummaryOutput.nullable(),
});

export const listUpcomingInput = z.object({
  days: z.coerce
    .number()
    .int()
    .min(1)
    .max(RESERVATION_UPCOMING_MAX_DAYS)
    .optional()
    .describe(
      `Days to cover, counted from the start of today (1 = today only), 7 by default, ${RESERVATION_UPCOMING_MAX_DAYS} at most.`,
    ),
  limit: agendaLimit,
});

export const listUpcomingOutput = z.object({
  /** Confirmed reservations that start in the window, soonest first. */
  pickups: z.array(agendaEntryOutput),
  /** Ongoing reservations due back in the window, soonest first. */
  returns: z.array(agendaEntryOutput),
  /** True when a list was cut at `limit`. */
  hasMore: z.boolean(),
  from: z.date(),
  to: z.date(),
  currency: z.string(),
});

export const listOverdueInput = z.object({ limit: agendaLimit });

export const listOverdueOutput = z.object({
  /** Ongoing reservations past their end, the latest first. */
  items: z.array(agendaEntryOutput.extend({ daysLate: z.number().int() })),
  hasMore: z.boolean(),
  currency: z.string(),
});

// --- Writes ------------------------------------------------------------------

/** The statuses a store sets by hand. cancelled works as `reservations.cancel`. */
export const STORE_TARGET_STATUSES = [
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
] as const;
export type StoreTargetStatus = (typeof STORE_TARGET_STATUSES)[number];

export const updateReservationStatusInput = z.object({
  id: idSchema,
  status: z
    .enum(STORE_TARGET_STATUSES)
    .describe(
      "confirmed (accept a request or a quote), ongoing (picked up), completed (returned), rejected (refuse a request) or cancelled.",
    ),
  rejectionReason: z
    .string()
    .max(2000)
    .optional()
    .describe(
      "For a rejection: the customer reads it in the rejection email, and the reservation's history shows it.",
    ),
  allowOverbooking: z
    .boolean()
    .optional()
    .describe(
      "For a confirmation the stock cannot cover (RESERVATION_INSUFFICIENT_CAPACITY): true confirms it all the same, booking over the stock, and the reservation's history records the shortfalls. Send it only when the user chose to book over the stock. It covers only the units a line does not hold yet: a unit the reservation holds that another booking holds or needs refuses (RESERVATION_UNITS_UNAVAILABLE). It never passes consumable stock below zero, or a shortfall that comes from the turnover buffer alone (RESERVATION_TURNOVER_BUFFER_CONFLICT: that is overrideTurnoverBuffer); a line short on the stock itself is booked over whole, buffer included. Ignored for any other change.",
    ),
  overrideTurnoverBuffer: z
    .boolean()
    .optional()
    .describe(
      "For a confirmation refused with RESERVATION_TURNOVER_BUFFER_CONFLICT (lines that fit the stock, but not the turnover buffer the store keeps between rentals): true confirms those lines all the same, with less time between two rentals than the store set, and the reservation's history records them with the buffer. Send it only when the user chose to. It covers this confirmation only: nothing carries it to a later change. It never passes a line the stock itself cannot cover (RESERVATION_INSUFFICIENT_CAPACITY: that is allowOverbooking), a unit another booking holds or needs (RESERVATION_UNITS_UNAVAILABLE), or a consumable out of stock. A reservation short both ways needs both flags. Ignored for any other change.",
    ),
  lateFee: lateFeeRequestInput
    .optional()
    .describe(
      "For a late return (completed): the late fee to charge, or its cancellation. Left out, the reservation's own rule computes it; a reservation due seven days ago or more is then charged nothing. LATE_FEE_NOT_APPLICABLE when nothing is late or the reservation has no rule, LATE_FEE_ABOVE_CAP above the rule's cap.",
    ),
  catchUp: z
    .boolean()
    .optional()
    .describe(
      "For a pickup or a return of a reservation left open long after its end, in a store that requires an inspection or a signed contract: true goes past what is missing, and the reservation's history records it. Only a person signed in to the dashboard may: an API key or an agent that sends it is refused as without it.",
    ),
});

export const cancelReservationInput = z.object({ id: idSchema });

/** A status change, as the service returns it. */
export const statusChangeSchema = z.object({
  id: z.string(),
  number: z.string(),
  from: reservationStatusSchema,
  to: reservationStatusSchema,
  /**
   * What the dashboard shows after the change: booking rules the dates break
   * (business hours, advance notice, durations), a failed insurance contract.
   * `key` is the dashboard's translation key.
   */
  warnings: z.array(
    z.object({
      key: z.string(),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    }),
  ),
  /**
   * The messages owed to the customer that could not go out, and why: an
   * e-mail on an instance with no e-mail service (`email_not_configured`), an
   * SMS on one with no SMS provider (`sms_not_configured`). The store's inbox
   * lists each as not sent; the store tells the customer. Empty when every
   * message can go.
   */
  messagesNotSent: z.array(
    z.object({
      message: z.enum(["request_accepted", "request_rejected", "reservation_cancelled"]),
      channel: z.enum(["email", "sms"]),
      reason: z.enum(["email_not_configured", "sms_not_configured"]),
    }),
  ),
  // Replayed operations recorded before late fees lack this field.
  lateFee: lateFeeChargeSchema
    .nullish()
    .describe(
      "What a return charged for being late; null for any other change, and for a reservation without a late fee rule.",
    ),
});
export type StatusChangeOutput = z.infer<typeof statusChangeSchema>;

export const statusChangeOutput = statusChangeSchema.extend(linksShape);

export const updateReservationNotesInput = z.object({
  id: idSchema,
  notes: z.string().max(100_000).describe("The new internal notes; an empty string clears them."),
});

export const updateReservationNotesOutput = z.object({
  id: z.string(),
  number: z.string(),
  internalNotes: z.string(),
  updatedAt: z.date(),
  ...linksShape,
});

/** `reservations.listArchiveYears`: the archive's rental years, for its year filter. */
export const listArchiveYearsInput = z.object({});

export const listArchiveYearsOutput = z.object({
  /** The years archived rentals start in, newest first, in the store's time zone; each one `year` takes. */
  years: z.array(z.number().int().min(RESERVATION_YEAR_MIN).max(RESERVATION_YEAR_MAX)),
  /** The store's time zone, which sets where a year starts. */
  timezone: z.string(),
});

/** `reservations.archive` and `reservations.restore`. */
export const reservationArchiveInput = z.object({ id: idSchema });

export const reservationArchiveSchema = z.object({
  id: z.string(),
  number: z.string(),
  /** Its status, which the archive never changes. */
  status: reservationStatusSchema,
  /** When it was archived; null once restored. */
  archivedAt: z.date().nullable(),
  /** False when it already was where the call asked: nothing was written. */
  changed: z.boolean(),
});
export type ReservationArchiveChange = z.infer<typeof reservationArchiveSchema>;

export const reservationArchiveOutput = reservationArchiveSchema.extend(linksShape);

export const setReservationPreparedInput = z.object({
  id: idSchema,
  prepared: z.boolean().describe("true marks the reservation prepared; false clears the mark."),
  preparationToken: z
    .string()
    .max(64)
    .optional()
    .describe(
      "The reservation's preparationToken as last read. When marking it prepared, a reservation whose dates, lines, assigned units or required details changed since is refused with RESERVATION_PREPARATION_CHANGED.",
    ),
});

export const setReservationPreparedOutput = z.object({
  id: z.string(),
  number: z.string(),
  prepared: z.boolean(),
  preparedAt: preparedAtSchema,
  preparedBy: preparedBySchema,
  /** False when the reservation already was as asked: nothing was written. */
  changed: z.boolean(),
  ...linksShape,
});
export type SetReservationPreparedOutput = z.infer<typeof setReservationPreparedOutput>;

// --- Dates -------------------------------------------------------------------

/**
 * An instant written with its offset ("2030-06-01T09:00:00+02:00", or "…Z"),
 * in whole seconds: a reservation's dates are stored to the second, so a
 * fraction would be priced as one window and stored as another.
 */
const instantWithOffset = z
  .string()
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)), "Not a real instant.")
  .refine(
    // Read on the text, before parsing: `Date.parse` drops digits past the
    // millisecond, so ".0001" would pass as a whole second. ".000" is one.
    (value) => /^0*$/.test(/T\d{2}:\d{2}(?::\d{2})?(?:\.(\d+))?/.exec(value)?.[1] ?? ""),
    "Give the instant in whole seconds: a reservation's dates hold no fraction of a second.",
  );

/**
 * A date change of a reservation (`reservations.update`). The input is a strict
 * object: an unknown field is refused, never ignored, so a caller that sends
 * what a later version of this contract adds (its lines, its delivery) is
 * told now that this version does not take it.
 */
export const updateReservationInput = z
  .strictObject({
    id: idSchema,
    startDate: instantWithOffset
      .optional()
      .describe(
        "The new start, ISO 8601 with its offset (2030-06-01T09:00:00+02:00, or Z). Absent: the start stays as it is. The start of an ongoing reservation cannot move: its goods are out.",
      ),
    endDate: instantWithOffset
      .optional()
      .describe(
        "The new end, ISO 8601 with its offset. Absent: the end stays as it is. It must come after the start.",
      ),
    pickupDayUnbilled: z
      .boolean()
      .optional()
      .describe(
        "Unbilled evening pickup. true: the pickup day is not billed, and lines priced per day or longer are billed per day from the day after pickup through the return day; refused with INVALID_ARGUMENT for a marketplace booking, which always bills it. false: the real dates are billed. Absent: kept as stored, whatever the new dates and the store's rule today.",
      ),
    notifyCustomer: z
      .boolean()
      .describe(
        "true: the customer gets the “booking modified” e-mail, with the previous and the new dates, at the address the preview names. Refused with RESERVATION_CUSTOMER_UNREACHABLE when the customer has no e-mail address or this instance sends no e-mail. false: no message. Required: always say which.",
      ),
    allowOverbooking: z
      .boolean()
      .optional()
      .describe(
        "For new dates the stock cannot cover (RESERVATION_INSUFFICIENT_CAPACITY): true moves them all the same, booking over the stock, and the reservation's history records the shortfalls. Send it only when the user chose to. It never passes a shortfall that comes from the turnover buffer alone (that is overrideTurnoverBuffer), a unit the reservation holds that another booking holds or needs (RESERVATION_UNITS_UNAVAILABLE), or a consumable out of stock.",
      ),
    overrideTurnoverBuffer: z
      .boolean()
      .optional()
      .describe(
        "For new dates refused with RESERVATION_TURNOVER_BUFFER_CONFLICT (lines that fit the stock, not the turnover buffer the store keeps between rentals): true moves them all the same, for this change only. Send it only when the user chose to. It never passes a line the stock itself cannot cover (that is allowOverbooking).",
      ),
  })
  .refine(
    (input) =>
      input.startDate !== undefined ||
      input.endDate !== undefined ||
      input.pickupDayUnbilled !== undefined,
    {
      message: "Give startDate, endDate, pickupDayUnbilled, or several.",
      path: ["startDate"],
    },
  );

/** A line short in a stock check, as an answer states it (`CapacityShortfall`). */
export const capacityShortfallSchema = z.object({
  productId: z.string(),
  productName: z.string(),
  combinationKey: z.string().nullable(),
  requested: z.number().int(),
  available: z.number().int(),
  reservationItemId: z.string().optional(),
  selectedAttributes: z.record(z.string(), z.string()).nullable().optional(),
});

/** A date change's own facts, next to the reservation as `reservations.get` returns it. */
export const dateChangeSchema = z.object({
  /** False when the dates sent are the ones stored: nothing was written, nothing sent. */
  changed: z.boolean(),
  previousStartDate: z.date(),
  previousEndDate: z.date(),
  /** The total before the change, in the reservation's currency (`currency`). */
  previousTotal: moneySchema,
  /** New total less the previous one, in the reservation's currency: owed when positive. */
  difference: moneySchema,
  /**
   * What the dashboard would show next to the change: booking rules the new
   * dates break (`key` and `params`, the dashboard's translation key), an open
   * payment session, a deposit hold that lapses before the new end, a balance
   * now owed or over-paid. None of them refuses the change.
   */
  warnings: z.array(
    z.object({
      key: z.string(),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    }),
  ),
  /**
   * The stock verdict of the new dates, counted without the turnover buffer:
   * `overbooked` with the lines booked over the stock, or none.
   */
  capacity: z.object({
    overbooked: z.boolean(),
    shortfalls: z.array(capacityShortfallSchema),
  }),
  /**
   * The customer's “booking modified” e-mail, queued with the change and sent
   * once it committed; `to` is null for a caller who may not read customers.
   * Null when none was asked for, or nothing changed.
   */
  customerMessage: z.object({ channel: z.literal("email"), to: z.string().nullable() }).nullable(),
});
export type DateChange = z.infer<typeof dateChangeSchema>;

export const updateReservationOutput = reservationOutput.extend(dateChangeSchema.shape);

/**
 * Why a date change must be made in the dashboard: a stored fact this
 * change cannot derive again, so it refuses rather than guess a price.
 */
export const DATE_CHANGE_DASHBOARD_REASONS = [
  /** Insurance: its premium depends on the window and is quoted by the insurer. */
  "insured",
  /** A line typed by hand, a custom line, or a price set by hand. */
  "custom_or_manual_lines",
  /** A promo code or a discount: its amount is not derived from the dates. */
  "discount_or_promo_code",
  /** A marketplace booking: its price is the marketplace's. */
  "marketplace",
  /** The customer's extension checkout is open: it holds its own plan. */
  "extension_checkout_open",
  /** Today's catalogue and tax settings do not give the stored prices back to the cent. */
  "prices_not_reproducible",
  /** A line's product was deleted or is no longer active. */
  "product_unavailable",
  /** A line chose a combination of its product that no unit carries any more. */
  "variant_unavailable",
  /** A delivery to or from an address: its fee depends on the distance and on the subtotal. */
  "delivery",
  /** Taxes are on and a line holds no tax figures of its own, or the reservation no currency. */
  "booking_facts_missing",
] as const;
export type DateChangeDashboardReason = (typeof DATE_CHANGE_DASHBOARD_REASONS)[number];

const DASHBOARD_REASON_SAID: Record<DateChangeDashboardReason, string> = {
  insured: "it is insured, and the insurer quotes the premium for its dates",
  custom_or_manual_lines: "it holds a custom line or a price set by hand",
  discount_or_promo_code: "it holds a promo code or a discount",
  marketplace: "it was booked through the marketplace, which set its price",
  extension_checkout_open: "the customer has an extension checkout open on it",
  prices_not_reproducible:
    "its stored prices are not what today's catalogue and tax settings give for its dates (a promotion ended, a price or a tax setting changed since)",
  product_unavailable: "one of its lines is for a product that was deleted or is no longer active",
  variant_unavailable:
    "one of its lines chose a variant of its product that no unit carries any more",
  delivery: "it is delivered to or collected from an address, and the delivery fee depends on it",
  booking_facts_missing:
    "it was booked before Louez recorded every price fact this change needs (its currency, or a line's tax figures)",
};

// --- Global search -----------------------------------------------------------

/** Most rows the global search returns per kind. */
export const GLOBAL_SEARCH_LIMIT = 5;

export const globalSearchInput = z.object({
  query: z.string().trim().min(1).max(100).describe("Part of a name, number, email or phone."),
});

/** The search's hits, as the service builds them. */
export const globalSearchSchema = z.object({
  /** Empty when the connection may not read products. */
  products: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      price: moneySchema,
      image: z.string().nullable(),
    }),
  ),
  reservations: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      status: reservationStatusSchema,
      /** Null when the caller may not read customers. */
      customerName: z.string().nullable(),
      startDate: z.date(),
      endDate: z.date(),
    }),
  ),
  /** Empty when the connection may not read customers. */
  customers: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
});

export const globalSearchOutput = globalSearchSchema.extend({
  /** Each with its dashboard page. */
  products: z.array(globalSearchSchema.shape.products.element.extend(linksShape)),
  reservations: z.array(globalSearchSchema.shape.reservations.element.extend(linksShape)),
  customers: z.array(globalSearchSchema.shape.customers.element.extend(linksShape)),
});

// --- Errors ------------------------------------------------------------------

/**
 * A line the stock cannot cover whole: how many units it asks for, and how
 * many of them are left next to the other bookings and the lines before it.
 * A creation, an edit and the store's confirmation refuse with these, and
 * record the ones they book over.
 */
export interface CapacityShortfall {
  productId: string;
  productName: string;
  /** The combination the line chose; null for a counted product or a line served by any unit. */
  combinationKey: string | null;
  requested: number;
  available: number;
  /**
   * The reservation's line that is short: two lines of one product are told
   * apart by it. The store's confirmation fills it in; a creation's and an
   * edit's shortfalls do not carry it yet.
   */
  reservationItemId?: string;
  /**
   * What the line asks of the product's attributes (a size, a colour), as the
   * stock check read it: the line's choices on the attributes the product has
   * today. A choice on an attribute the product no longer has restricts
   * nothing and is left out. With no `combinationKey`, it is the line's only
   * choice: any unit that matches it may serve the line; null when the line
   * asks for none. The store's confirmation fills it in; a creation's and an
   * edit's shortfalls do not carry it yet.
   */
  selectedAttributes?: Record<string, string> | null;
}

/**
 * What a short line chose, in a few words: its combination, or else the
 * attributes it chose ("size: S"); null when it chose nothing.
 */
export const shortfallChoice = (shortfall: CapacityShortfall): string | null =>
  shortfall.combinationKey ??
  (Object.entries(shortfall.selectedAttributes ?? {})
    .map(([attribute, value]) => `${attribute}: ${value}`)
    .join(", ") ||
    null);

/** A short line in a few words, for a message or a preview: "Kayak (size: S)". */
export const describeShortfallLine = (shortfall: CapacityShortfall): string => {
  const choice = shortfallChoice(shortfall);
  return choice ? `${shortfall.productName} (${choice})` : shortfall.productName;
};

/**
 * A capacity verdict: what a stock check said of a reservation when it was
 * created, edited or confirmed, kept on that activity row. `overbooked: true`
 * with its shortfalls when the team booked over the stock, `overbooked: false`
 * when the check found that it fits. A reservation's latest verdict is the one
 * that counts: the inbox shows an overbooking until a later edit or
 * confirmation fits, and the reservation's history marks each row booked
 * over the stock. A confirmation's row is `confirmed`, or `quote_accepted`
 * for the customer's.
 */
export const CAPACITY_VERDICT_ACTIVITY_TYPES = [
  "created",
  "modified",
  "confirmed",
  "quote_accepted",
  "partial_return_cancelled",
] as const;

/** A unit held by a reservation's line that cannot serve it over its dates. */
export interface ReservationUnitConflict {
  reservationItemId: string;
  unitId: string;
  identifier: string;
  /**
   * `owed_to_other_bookings`: no other booking holds the unit, but the stock
   * needs it for the other bookings over these dates (ones that left a size
   * or a colour open, or were not given their units yet): next to them it
   * does not fit, and without them it would. Absent when another booking
   * holds it over these dates, or it is retired or in downtime.
   */
  reason?: "owed_to_other_bookings";
}

/** Why the units cannot serve, for an error's message. */
const unitConflictCauses = (conflicts: ReservationUnitConflict[]) =>
  [
    conflicts.some((conflict) => conflict.reason === undefined)
      ? "Another booking holds them over these dates, or they are retired or in downtime."
      : null,
    conflicts.some((conflict) => conflict.reason === "owed_to_other_bookings")
      ? "No other booking holds them, but the stock needs them for other bookings over these dates (ones that left a size or a colour open, or were not given their units yet)."
      : null,
  ]
    .filter(Boolean)
    .join(" ");

/** Each shortfall in a few words, for an error's message. */
const describeShortfalls = (shortfalls: CapacityShortfall[]) =>
  shortfalls
    .map(
      (shortfall) =>
        `${describeShortfallLine(shortfall)}: ${shortfall.requested} asked, ${shortfall.available} free`,
    )
    .join("; ");

export const reservationErrors = {
  notFound: (id: string) =>
    apiError("NOT_FOUND", "RESERVATION_NOT_FOUND", {
      message: `This store has no reservation ${id}.`,
      i18nKey: "errors.reservationNotFound",
      details: { id },
    }),
  transitionNotAllowed: (from: ReservationStatus, to: ReservationStatus, allowed: string[]) =>
    apiError("CONFLICT", "RESERVATION_TRANSITION_NOT_ALLOWED", {
      message: `A ${from} reservation cannot become ${to}. Allowed from ${from}: ${allowed.length > 0 ? allowed.join(", ") : "none"}.`,
      i18nKey: "errors.reservationStatusChanged",
      details: { from, to, allowed },
    }),
  notCancellable: (from: ReservationStatus) =>
    apiError("CONFLICT", "RESERVATION_NOT_CANCELLABLE", {
      message: `A ${from} reservation cannot be cancelled.`,
      i18nKey: "errors.cannotCancelReservation",
      details: { from },
    }),
  statusChangedMeanwhile: (expected: ReservationStatus, current: ReservationStatus) =>
    apiError("CONFLICT", "RESERVATION_STATUS_CHANGED", {
      message: `The reservation became ${current} meanwhile, so nothing was done. Read it again first.`,
      i18nKey: "errors.reservationStatusChanged",
      details: { expected, current },
    }),
  /** `i18nKey` is the stock error's own key, as the dashboard showed it. */
  itemsUnavailable: (i18nKey: string) =>
    apiError("CONFLICT", "RESERVATION_ITEMS_UNAVAILABLE", {
      message:
        "Not confirmed: some items of this reservation are no longer available for its dates.",
      i18nKey,
    }),
  /**
   * Units the reservation holds are held by another booking over its dates,
   * out of the stock, or needed by the other bookings (`reason`).
   * `allowOverbooking` does not pass it.
   */
  unitsUnavailable: (conflicts: ReservationUnitConflict[]) =>
    apiError("CONFLICT", "RESERVATION_UNITS_UNAVAILABLE", {
      message: `Not confirmed: units assigned to this reservation cannot serve it for its dates (${conflicts.map((conflict) => conflict.identifier).join(", ")}). ${unitConflictCauses(conflicts)} Remove them from the reservation or assign other units, then confirm; allowOverbooking does not pass it.`,
      i18nKey: "errors.assignedUnitsConflict",
      details: { conflicts },
    }),
  /**
   * The returnable stock cannot cover lines of the reservation over its
   * dates, counted without the turnover buffer. The store may confirm over
   * them on purpose: the same call with `allowOverbooking: true`.
   */
  insufficientCapacity: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_INSUFFICIENT_CAPACITY", {
      message: `Not confirmed: the stock cannot cover this reservation over its dates (${describeShortfalls(shortfalls)}). Other bookings hold the rest. To confirm it all the same, booking over the stock, call again with allowOverbooking: true; the reservation's history records it.`,
      i18nKey: "errors.insufficientCapacity",
      details: { shortfalls },
    }),
  /**
   * Lines fit the stock, and not with the turnover buffer the store keeps
   * between rentals. The store may confirm past it on purpose: the same call
   * with `overrideTurnoverBuffer: true`. `allowOverbooking` does not cover them.
   */
  turnoverBufferShortfall: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_TURNOVER_BUFFER_CONFLICT", {
      message: `Not confirmed: the turnover buffer the store keeps between rentals keeps lines of this reservation from being confirmed; they fit the stock without it (${describeShortfalls(shortfalls)}). Free the stock around these dates or move the dates, then confirm; or, to confirm it all the same with less time between rentals, call again with overrideTurnoverBuffer: true, and the reservation's history records it. allowOverbooking does not pass it.`,
      i18nKey: "errors.turnoverBufferShortfall",
      details: { shortfalls },
    }),
  storeNotAccepting: (i18nKey: string) =>
    apiError("CONFLICT", "STORE_NOT_ACCEPTING_RESERVATIONS", {
      message:
        "Not changed: this store is not taking new reservations right now. The dashboard shows the store owner why.",
      i18nKey,
    }),
  /**
   * The store requires an inventory inspection (`inspection.mode` required):
   * a departure one before pickup, a return one before the return, finished
   * (completed or signed): a draft does not count.
   */
  inspectionRequired: (id: string, type: "departure" | "return") =>
    apiError("CONFLICT", "INSPECTION_REQUIRED", {
      message:
        type === "departure"
          ? "Not changed: this store requires a departure inspection before pickup, and none was finished for this reservation (a draft does not count). The team records it from the reservation's page in the dashboard."
          : "Not changed: this store requires a return inspection before the return, and none was finished for this reservation (a draft does not count). The team records it from the reservation's page in the dashboard.",
      i18nKey: "errors.inspectionRequired",
      details: { id, type },
    }),
  /** The store does not mark reservations prepared (`reservationPreparationEnabled`). */
  preparationDisabled: (id: string) =>
    apiError("CONFLICT", "RESERVATION_PREPARATION_DISABLED", {
      message:
        "Not changed: this store does not mark reservations prepared. It is turned on with reservationPreparationEnabled in the store's reservation rules.",
      i18nKey: "errors.reservationPreparationDisabled",
      details: { id },
    }),
  /** Only a confirmed reservation, before pickup, is marked or unmarked prepared. */
  notPreparable: (id: string, status: ReservationStatus) =>
    apiError("CONFLICT", "RESERVATION_NOT_PREPARABLE", {
      message: `Not changed: a ${status} reservation is not marked prepared. Only a confirmed one, before pickup, is.`,
      i18nKey: "errors.reservationNotPreparable",
      details: { id, status, preparable: [...RESERVATION_PREPARABLE_STATUSES] },
    }),
  /** Marked with a token read before a change of its dates, lines or units. */
  preparationChanged: (id: string) =>
    apiError("CONFLICT", "RESERVATION_PREPARATION_CHANGED", {
      message:
        "Not marked prepared: its dates, lines, assigned units or required details changed since its preparationToken was read. Read the reservation again, check what it holds, then mark it with the new token.",
      i18nKey: "errors.reservationChangedMeanwhile",
      details: { id },
    }),
  /** The store requires the signed contract before pickup (`contractSignatureMode`). */
  contractUnsigned: (id: string) =>
    apiError("CONFLICT", "CONTRACT_UNSIGNED", {
      message:
        "Not changed: this store requires the customer to sign the contract before pickup, and they have not signed it yet.",
      i18nKey: "errors.contractSignatureRequired",
      details: { id },
    }),
  /** Temporary contention past the retries: nothing was done, the same call may succeed. */
  busy: (id: string) =>
    apiError("CONFLICT", "RESERVATION_BUSY", {
      message:
        "The reservation was being changed at the same time, so nothing was done. Call again with the same arguments in a moment.",
      i18nKey: "errors.reservationStatusChanged",
      retryable: true,
      details: { id },
    }),
  /**
   * The reservation cannot be archived now, for each reason in `blockers`
   * (`RESERVATION_ARCHIVE_BLOCKERS`): nothing was written. A closed status,
   * money settled, no deposit held and no refund on its way let it in.
   */
  notArchivable: (
    id: string,
    status: ReservationStatus,
    blockers: readonly ReservationArchiveBlocker[],
  ) =>
    apiError("CONFLICT", "RESERVATION_NOT_ARCHIVABLE", {
      message: `Not archived: ${blockers.map((blocker) => ARCHIVE_BLOCKER_TEXTS[blocker].said(status)).join("; ")}. Nothing was written.`,
      i18nKey: ARCHIVE_BLOCKER_TEXTS[blockers[0] ?? "open_status"].i18nKey,
      details: { id, status, blockers: [...blockers] },
    }),
  pageTooDeep: () =>
    apiError("BAD_REQUEST", "PAGE_TOO_DEEP", {
      message: `Page numbers reach the first ${RESERVATION_AGENT_OFFSET_MAX} reservations. Follow nextCursor to read further.`,
      i18nKey: "errors.invalidData",
      details: { maxOffset: RESERVATION_AGENT_OFFSET_MAX },
    }),
  invalidCursor: () =>
    apiError("BAD_REQUEST", "INVALID_CURSOR", {
      message:
        "This cursor is not one reservations_list returned for these filters and sort. Start again without a cursor.",
      i18nKey: "errors.invalidData",
    }),
  windowInvalid: () =>
    apiError("BAD_REQUEST", "RESERVATION_WINDOW_INVALID", {
      message: `The window must end after it starts, and span at most ${RESERVATION_WINDOW_MAX_DAYS} days.`,
      i18nKey: "errors.invalidData",
      details: { maxDays: RESERVATION_WINDOW_MAX_DAYS },
    }),

  // --- Date changes (`reservations.update`) ---------------------------------

  /** A pending, quote, confirmed or ongoing reservation is edited; any other is what was rented or refused. */
  notEditable: (id: string, status: ReservationStatus) =>
    apiError("CONFLICT", "RESERVATION_NOT_EDITABLE", {
      message: `A ${status} reservation cannot be changed: only a pending, quote, confirmed or ongoing one can.`,
      i18nKey: "errors.reservationStatusChanged",
      details: { id, status, editable: ["pending", "quote", "confirmed", "ongoing"] },
    }),
  /**
   * The new dates are no real rental window: the end is not after the start
   * (`end_not_after_start`), or the start of an ongoing reservation moved
   * (`ongoing_start_moved`: its goods are out, only its end may move).
   */
  datesInvalid: (reason: "end_not_after_start" | "ongoing_start_moved", start: Date, end: Date) =>
    apiError("BAD_REQUEST", "RESERVATION_WINDOW_INVALID", {
      message:
        reason === "end_not_after_start"
          ? `Not changed: the end (${end.toISOString()}) must come after the start (${start.toISOString()}).`
          : "Not changed: this reservation is ongoing, its goods are out, so its start cannot move. Only its end can.",
      i18nKey:
        reason === "end_not_after_start" ? "errors.endDateBeforeStart" : "errors.invalidData",
      details: { reason, startDate: start.toISOString(), endDate: end.toISOString() },
    }),
  /**
   * An instant with a fraction of a second: a reservation's dates are stored
   * to the second. The contract refuses it first; this is the service's own
   * check, for a caller that skips the contract.
   */
  dateNotWholeSeconds: (field: "startDate" | "endDate", at: Date) =>
    apiError("BAD_REQUEST", "RESERVATION_WINDOW_INVALID", {
      message: `Not changed: ${field} (${at.toISOString()}) must be a whole second: a reservation's dates hold no fraction of a second.`,
      i18nKey: "errors.invalidData",
      details: { reason: "not_whole_seconds", field, at: at.toISOString() },
    }),
  /**
   * The store asked not to bill the pickup day of a marketplace booking
   * (`isMarketplaceBooking`), which always bills it.
   */
  pickupDayBilledOnMarketplace: (id: string) =>
    apiError("BAD_REQUEST", "INVALID_ARGUMENT", {
      message:
        "Not changed: this reservation was booked through the marketplace, which always bills the pickup day, so pickupDayUnbilled cannot be true. Nothing was written. Call again without pickupDayUnbilled.",
      i18nKey: "errors.pickupDayUnbilledMarketplace",
      details: { id, path: "pickupDayUnbilled" },
    }),
  /**
   * The change needs a fact it cannot derive again, so it is not made here:
   * the store makes it from the reservation's page in the dashboard.
   */
  editInDashboard: (id: string, reason: DateChangeDashboardReason) =>
    apiError("CONFLICT", "RESERVATION_EDIT_IN_DASHBOARD", {
      message: `Not changed: this reservation's dates can only be changed from its page in the dashboard, because ${DASHBOARD_REASON_SAID[reason]}. Nothing was written. The reservation's links.dashboard is that page.`,
      i18nKey: "errors.invalidData",
      details: { id, reason },
    }),
  /**
   * The caller asked to tell the customer, and no message can reach them:
   * the customer has no e-mail address (`no_email`), or this instance sends
   * no e-mail (`email_not_configured`). Nothing was asked or written: the
   * same call with `notifyCustomer: false` makes the change without a message.
   */
  customerUnreachable: (id: string, reason: "no_email" | "email_not_configured") =>
    apiError("CONFLICT", "RESERVATION_CUSTOMER_UNREACHABLE", {
      message:
        reason === "no_email"
          ? "Not changed: the customer has no e-mail address, so the “booking modified” message cannot reach them. Call again with notifyCustomer: false to make the change without a message."
          : "Not changed: this Louez instance sends no e-mail, so the “booking modified” message cannot go out. Call again with notifyCustomer: false to make the change without a message.",
      i18nKey: "errors.invalidData",
      details: { id, reason },
    }),
  /** As `unitsUnavailable`, said of new dates. */
  datesUnitsUnavailable: (conflicts: ReservationUnitConflict[]) =>
    apiError("CONFLICT", "RESERVATION_UNITS_UNAVAILABLE", {
      message: `Not changed: units assigned to this reservation cannot serve it over the new dates (${conflicts.map((conflict) => conflict.identifier).join(", ")}). ${unitConflictCauses(conflicts)} No flag passes it: choose other dates, or have the store assign other units.`,
      i18nKey: "errors.assignedUnitsConflict",
      details: { conflicts },
    }),
  /** As `insufficientCapacity`, said of new dates. */
  datesInsufficientCapacity: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_INSUFFICIENT_CAPACITY", {
      message: `Not changed: the stock cannot cover this reservation over the new dates (${describeShortfalls(shortfalls)}). Other bookings hold the rest. To move it all the same, booking over the stock, call again with allowOverbooking: true; the reservation's history records it.`,
      i18nKey: "errors.insufficientCapacity",
      details: { shortfalls },
    }),
  /** As `turnoverBufferShortfall`, said of new dates. */
  datesTurnoverBufferShortfall: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_TURNOVER_BUFFER_CONFLICT", {
      message: `Not changed: lines of this reservation fit the stock over the new dates, but not the turnover buffer the store keeps between rentals (${describeShortfalls(shortfalls)}). To move them all the same, with less time between rentals, call again with overrideTurnoverBuffer: true; the reservation's history records it. allowOverbooking does not pass it.`,
      i18nKey: "errors.turnoverBufferShortfall",
      details: { shortfalls },
    }),
} as const;
