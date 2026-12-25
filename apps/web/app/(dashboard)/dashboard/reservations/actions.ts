/**
 * The dashboard's writes and reads of a reservation. They run behind the
 * procedures of the `reservations` router, which `/api/rpc` hands them to
 * (`dashboardReservationActions`): nothing else in the browser reaches them.
 */

import {
  capacityVerdictMetadata,
  nextCapacityVerdictDate,
  turnoverBufferVerdictMetadata,
} from "@louez/api/services/capacity-verdict";
import type { CapacityShortfall } from "@louez/api/contracts/reservations";
import {
  lockReservationProducts,
  reserveInventory,
  splitShortfallsByTurnoverBuffer,
} from "@louez/api/services/reservation-inventory";

import {
  ACTIVE_RETURNS,
  isPromoCodeDiscount,
  isReservationEditable,
  linePricingKind,
  outstandingOf,
  NOT_RECORDED,
  pricingBasisOf,
  recordedTaxDisplayMode,
  validateReservationContract,
  type ActiveReturn,
} from "@louez/api/services";
import {
  cataloguePriceWithRecordedPromotion,
  editedLineBilledAs,
  editedLineWindowChanged,
  priceEditedProductLine,
  priceProductGoneLine,
  promotionOf,
  storedProductLineOf,
  TAX_OF_TODAY,
  type EditedLineTax,
} from "@louez/api/services/edit-line-pricing";
import {
  catalogueLineValues,
  priceCartLine,
  type PricedCartLine,
} from "@louez/api/services/price-cart";
import type { PricingCatalogProduct } from "@louez/api/services/catalogue-line-pricing";
import { loadPricingCatalog } from "@louez/api/services/pricing-catalog";
import {
  priceReservationEdit,
  type EditedLine,
} from "@louez/api/services/reservation-edit-pricing";
import {
  changeReservationDeliveryFee,
  storedDistancesOf,
  unpricedLegOf,
  deliveryFeeHistoryOf,
  type DeliveryFeeExpectation,
} from "@louez/api/services/reservation-delivery-fee";
import {
  freeDeliverySubtotal,
  getReservationItemTaxFields,
  INSURANCE_TAX_LINE_ID,
  reservationItemTaxValues,
  type ReservationItemTaxValues,
  type TaxedLine,
} from "@louez/api/services/reservation-totals";

import { resolveDateChangeRequests } from "@louez/api/services/date-change-requests";
import { enqueueRentalSessionsExpiry } from "@louez/api/services/rental-sessions";
import {
  clearChangedPreparation,
  clearReservationPreparation,
  readMarkedPreparation,
} from "@louez/api/services/reservation-preparation";
import { revalidatePath } from "next/cache";

import { and, eq, gte, inArray, not, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import { getRouteDistance } from "@louez/api/services";
import {
  ConsumableStockError,
  consumeReservationStock,
  db,
  insertReservation,
  isStoreNotAcceptingReservationsError,
  lockCustomerRow,
  lockReservationInTransaction,
  lockStoreRow,
  markReservation,
  reconcileReservationStock,
  reservationStatusConsumesStock,
  type ReservationTransaction,
  type ReservationStatus,
  retryTransactionOnDeadlock,
  runReservationOnlyChange,
  runReservationTransaction,
  shareStoreRow,
} from "@louez/db";
import { isEmailConfigured } from "@louez/email";
import {
  buildUnitRentableDuringPredicate,
  customers,
  findBusyUnitIds,
  getBlockingReservationStatuses,
  invoicePayments,
  paymentRequests,
  payments,
  productSeasonalPricing,
  productSeasonalPricingTiers,
  productUnitEvents,
  productUnits,
  products,
  productsTulip,
  type Transaction,
  reservationActivity,
  reservationItemDetails,
  reservationItemUnits,
  reservationItems,
  reservations,
  stores,
  verificationCodes,
} from "@louez/db";
import { STORE_NOT_ACCEPTING_RESERVATIONS_ERROR, type Rate } from "@louez/types";
import type {
  AppliedProductPromotion,
  BookingAttributeAxis,
  DeliverySettings,
  PricingBreakdown,
  PricingKind,
  PricingMode,
  TulipPublicMode,
  UnitAttributes,
} from "@louez/types";
import {
  billingFromCustomer,
  buildCombinationKey,
  automaticDeliveryFee,
  canonicalizeAttributes,
  DEFAULT_COMBINATION_KEY,
  getDeliveryAvailability,
  getReservationInsuranceItems,
  getReservationInsuranceSelection,
  hasCompleteAttributes,
  matchesSelectedAttributes,
  resolveDeliveryFee,
  resolveReservationBilling,
} from "@louez/utils";
import {
  type PricingTier,
  type SeasonalPricingConfig,
  type SeasonalPriceResult,
  billedPeriodCount,
  billedWindowMinutes,
  calculateDurationMinutes,
  calculateFixedPrice,
  calculateSeasonalAwarePrice,
  isMarketplaceBooking,
  resolveBilledWindow,
  shouldApplyPickupDayUnbilled,
  storePromotionTimezone,
  storeTimezone,
  type BilledWindowProduct,
} from "@louez/utils";
import { dashboardReservationAssignUnitsInputSchema } from "@louez/validations";

import { auth } from "@/lib/auth";
import { getEmailItemImageUrl } from "@/lib/email/util.email-item-image";
import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { checkReservationGate, logReservationGateRefusal } from "@/lib/billing/reservation-gate";
import { notifyNewReservation, notifyPaymentReceived } from "@/lib/discord/platform-notifications";
import { sendEmail } from "@/lib/email/client";
import { getLocaleFromCountry, resolveReservationEmailLocale } from "@/lib/email/i18n";
import {
  buildManualReservationEmail,
  toManualEmailRenderContext,
} from "@/lib/email/manual-reservation-email";
import type { ManualEmailRenderContext } from "@/lib/email/manual-reservation-email-core";
import {
  logEmail,
  sendDepositAuthorizationRequestEmail,
  sendPaymentRequestEmail,
  sendReservationConfirmationEmail,
} from "@/lib/email/send";
import {
  createTulipContractForReservation,
  getTulipCoverageSummary,
  previewTulipQuoteForCheckout,
  syncTulipContractForReservation,
} from "@/lib/integrations/tulip/contracts";
import { getDashboardTulipInsuranceModeFromSettings } from "@/lib/integrations/tulip/settings";
import { resolveTulipIntegrationForStore } from "@/lib/integrations/tulip/state";
import { dispatchCustomerNotification } from "@/lib/notifications/customer-dispatcher";
import { toReservationEmailDetails } from "@/lib/email/util.reservation-email-details";
import {
  captureProductServerEvent,
  captureReservationActionFailed,
  captureReservationActionSucceeded,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import {
  productAnalyticsEvents,
  reservationAnalyticsActions,
} from "@/lib/product-analytics/analytics-events";
import { dispatchApiEffects } from "@/lib/api/effects";
import { apiErrorKey } from "@/lib/orpc/errors";
import { paymentRecordsPort } from "@/lib/api/payment-records-port";
import { paymentRefundsPort } from "@/lib/api/payment-refunds-port";
import {
  checkDeliveryPolicy,
  deliveryRefusalKey,
  toLegMethod,
} from "@/lib/reservations/util.delivery-policy";
import { paymentErrorKey } from "@/lib/reservations/util.payment-error-key";
import { typedAmount } from "@/lib/reservations/util.typed-amount";
import {
  deleteRecordedPayment,
  insertRecordedPayment,
  insertRecordedPaymentWithFacts,
} from "@/lib/reservations/dashboard-payment-writes";
import {
  authorizeDepositHold,
  captureDepositHold as captureReferencedDepositHold,
  releaseDepositHold as releaseReferencedDepositHold,
  resolveSavedCardAccount,
  type DepositHoldStripeCause,
} from "@/lib/reservations/deposit-hold";
import {
  type DepositAuthorizationMessage,
  createDepositAuthorizationLink,
  requestDepositAuthorizationAfterLeftAccountFailure,
} from "@/lib/reservations/deposit-authorization-request";
import {
  captureProcessorHold,
  readProcessorHold,
  releaseProcessorHold,
} from "@/lib/payments/deposit-hold";
import { giveDepositBack } from "@/lib/payments/deposit-refund";
import { getEmailTranslations } from "@/lib/email/i18n";
import { depositHoldDeps } from "@/lib/reservations/deposit-hold-live";
import { resolveReservationLocationSnapshot } from "@louez/api/services/location-snapshots";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { paymentRequestTerms } from "@/lib/reservations/util.payment-request";
import { getRentalRemaining } from "@louez/utils";
import {
  compareReservationDemand,
  fingerprintReservationEdit,
  reservationEditToken,
} from "@louez/api/services/util.reservation-edit";
import { getRentalPaid } from "@/lib/reservations/util.payment-status";
import {
  isSmsConfigured,
  sendAccessLinkSms,
  sendDepositAuthorizationRequestSms,
  sendPaymentRequestSms,
} from "@/lib/sms";
import { getCurrentStore, type StoreWithFullData } from "@/lib/store-context";
import { createReservationInstantAccessUrl } from "@/lib/reservations/instant-access";
import { sendReservationModificationEmailForStore } from "@/lib/reservations/modification-email";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { creationTotals } from "./new/utils/creation-totals";
import { typedLineSubtotal } from "./new/utils/product-line-pricing";
import { refuseDeliveryDistances } from "./util.delivery-beyond-range";
import { chosenPlaceOf, lacksChosenPlace, type DeliveryLegPlace } from "./util.delivery-leg-choice";
import {
  isStoredLineInsured,
  resolveEditLineInsurance,
  resolveManualLineInsurance,
} from "./util.tulip-line-insurance";
import { buildTulipEstimateRenter } from "./util.tulip-estimate-renter";
import { tryGenerateInvoiceForPayment } from "@/lib/invoicing/service";
import { trySendInitialInvoicePaymentConfirmation } from "@/lib/invoicing/delivery";
import { sendForReservation } from "@/lib/test-reservations/message-policy";
import { TEST_RESERVATION_REFUSED_ERROR } from "@/lib/test-reservations/refusal";
// ============================================================================
// Deposit Authorization Hold (Empreinte Bancaire)
// ============================================================================

import { getPaymentMethodDetails } from "@/lib/stripe";
import {
  evaluateReservationRules,
  getDistanceUnit,
  hasUsableStoreCoordinates,
  isOnlinePaymentMethod,
  minorUnitsPerUnit,
  roundToMinorUnit,
} from "@louez/utils";
import {
  paymentAmount,
  recordedPaymentAmount,
  type RecordedAmountVerdict,
} from "@louez/api/services/payment-amount";
import { recordDepositReturn, recordPaymentRefund } from "@louez/api/services/payment-records";
import { buildUnitEvent } from "@louez/api/services/unit-mutations";
import {
  resolveUnitAssignmentScope,
  unitMatchesAssignmentScope,
} from "@louez/api/services/unit-availability";
import { yearlyNumbers } from "@louez/api/services/yearly-number";
import {
  canTakeOnlinePayments,
  isDepositHeld,
  depositCollectorOf,
  onlineDepositOf,
  paymentCollectorOf,
} from "@louez/payments/collector";
import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";

function getActionErrorKey(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.startsWith("errors.")) {
    return error.message;
  }

  return fallback;
}

async function getStoreForUser() {
  return getCurrentStore();
}

function toPricingMode(value: unknown): PricingMode {
  if (value === "hour" || value === "day" || value === "week") {
    return value;
  }
  return "day";
}

function toPricingKind(value: unknown): PricingKind {
  return value === "fixed" ? "fixed" : "duration";
}

function buildReservationPricingBreakdown(params: {
  pricingKind: PricingKind;
  basePrice: number;
  deposit: number;
  pricingMode: PricingMode;
  quantity: number;
  durationMinutes: number;
  result: SeasonalPriceResult;
}): PricingBreakdown {
  if (params.pricingKind === "fixed") {
    return calculateFixedPrice(
      {
        basePrice: params.basePrice,
        deposit: params.deposit,
        pricingMode: params.pricingMode,
      },
      params.quantity,
    ).breakdown;
  }

  return {
    basePrice: params.basePrice,
    effectivePrice: params.result.subtotal / Math.max(1, params.quantity),
    duration: params.durationMinutes,
    pricingMode: params.pricingMode,
    pricingKind: params.pricingKind,
    discountPercent:
      params.result.savings > 0 && params.result.originalSubtotal > 0
        ? Math.round((params.result.savings / params.result.originalSubtotal) * 100)
        : null,
    discountAmount: params.result.savings,
    tierApplied: null,
    durationMinutes: params.durationMinutes,
    appliedPeriods: undefined,
    optimizerVersion: "v2",
    taxRate: null,
    taxAmount: null,
    subtotalExclTax: null,
    subtotalInclTax: null,
    ...(params.result.isSeasonal
      ? {
          seasonalSegments: params.result.segments.map((segment) => ({
            seasonalPricingId: segment.seasonalPricingId,
            seasonalPricingName: segment.seasonalPricingName,
            startDate: segment.startDate.toISOString(),
            endDate: segment.endDate.toISOString(),
            subtotal: segment.subtotal,
          })),
        }
      : {}),
  };
}

async function fetchSeasonalPricingConfigs(productId: string): Promise<SeasonalPricingConfig[]> {
  const seasonalPricingsRaw = await db
    .select()
    .from(productSeasonalPricing)
    .where(eq(productSeasonalPricing.productId, productId));

  if (seasonalPricingsRaw.length === 0) return [];

  const spIds = seasonalPricingsRaw.map((sp) => sp.id);
  const spTiersRaw = await db
    .select()
    .from(productSeasonalPricingTiers)
    .where(inArray(productSeasonalPricingTiers.seasonalPricingId, spIds));

  const spTiersByPricingId = new Map<string, typeof spTiersRaw>();
  for (const tier of spTiersRaw) {
    const tiers = spTiersByPricingId.get(tier.seasonalPricingId) || [];
    tiers.push(tier);
    spTiersByPricingId.set(tier.seasonalPricingId, tiers);
  }

  return seasonalPricingsRaw.map((sp) => {
    const spTiers = spTiersByPricingId.get(sp.id) || [];
    return {
      id: sp.id,
      name: sp.name,
      startDate: sp.startDate,
      endDate: sp.endDate,
      basePrice: parseFloat(sp.price),
      tiers: spTiers
        .filter((t) => t.minDuration !== null && t.discountPercent !== null)
        .map((t) => ({
          id: t.id,
          minDuration: t.minDuration!,
          discountPercent: parseFloat(t.discountPercent!),
          displayOrder: t.displayOrder ?? 0,
        })),
      rates: spTiers
        .filter((t) => t.period !== null && t.price !== null)
        .map((t) => ({
          id: t.id,
          period: t.period!,
          price: parseFloat(t.price!),
          displayOrder: t.displayOrder ?? 0,
        })),
    };
  });
}

type ActivityType =
  | "created"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "picked_up"
  | "returned"
  | "note_updated"
  | "payment_added"
  | "payment_updated"
  | "access_link_sent"
  | "modified"
  | "inspection_departure_started"
  | "inspection_departure_completed"
  | "inspection_return_started"
  | "inspection_return_completed"
  | "inspection_damage_detected"
  | "inspection_signed"
  | "quote_accepted"
  | "quote_declined";

function getErrorKey(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.startsWith("errors.")) {
    return error.message;
  }

  return fallback;
}

function resolveTulipInsuranceOptIn(params: {
  mode: TulipPublicMode;
  requested?: boolean;
  current?: boolean | null;
  defaultOptional?: boolean;
}): boolean {
  if (params.mode === "required") {
    return true;
  }

  if (params.mode === "no_public") {
    return false;
  }

  if (typeof params.requested === "boolean") {
    return params.requested;
  }

  if (typeof params.current === "boolean") {
    return params.current;
  }

  return params.defaultOptional ?? true;
}

async function getDashboardTulipInsuranceMode(storeId: string): Promise<TulipPublicMode> {
  const tulipSettings = (await resolveTulipIntegrationForStore(storeId)).settings;
  return getDashboardTulipInsuranceModeFromSettings(tulipSettings);
}

/** The signed-in user, for the activity rows they cause. */
async function getActorUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id || null;
}

/**
 * The standing partial returns of these lines (S7, docs/domain/reservation-invariants.md),
 * by line; a line with none is left out. Read under the reservation's lock,
 * which every writer of a return takes first.
 */
async function readStandingReturns(
  tx: Transaction,
  itemIds: readonly string[],
): Promise<Map<string, ActiveReturn[]>> {
  if (itemIds.length === 0) return new Map();
  const lines = await tx.query.reservationItems.findMany({
    where: inArray(reservationItems.id, [...itemIds]),
    columns: { id: true },
    with: { returns: ACTIVE_RETURNS },
  });
  return new Map(
    lines.flatMap((line) => (line.returns.length > 0 ? [[line.id, line.returns] as const] : [])),
  );
}

/** The tracked units standing returns gave back. */
const returnedUnitIdsOf = (returns: readonly ActiveReturn[]) =>
  new Set(
    returns.flatMap((entry) =>
      entry.units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])),
    ),
  );

/** What standing returns gave back that no tracked unit names. */
const returnedInBulkOf = (returns: readonly ActiveReturn[]) =>
  returns.reduce((sum, entry) => sum + entry.quantity, 0) - returnedUnitIdsOf(returns).size;

async function logReservationActivity(
  reservationId: string,
  activityType: ActivityType,
  metadata?: Record<string, unknown>,
) {
  await db.insert(reservationActivity).values({
    id: nanoid(),
    reservationId,
    userId: await getActorUserId(),
    activityType,
    metadata,
  });
}

async function generateReservationNumber(
  storeId: string,
  timezone: string | null | undefined,
): Promise<string> {
  const numbers = yearlyNumbers(reservations.number, timezone);
  const [last] = await db
    .select({ sequence: numbers.highest })
    .from(reservations)
    .where(and(eq(reservations.storeId, storeId), numbers.given));
  return numbers.after(last?.sequence);
}

/**
 * The answer to a booking its transaction refused: consumable stock that no
 * override takes below zero, or the card gate.
 */
function refuseCreation(error: unknown) {
  if (error instanceof ConsumableStockError) {
    return { ok: false as const, error: error.message, shortfalls: [] };
  }
  if (!isStoreNotAcceptingReservationsError(error)) throw error;
  logReservationGateRefusal(error, "dashboard");
  return { ok: false as const, error: STORE_NOT_ACCEPTING_RESERVATIONS_ERROR, shortfalls: [] };
}

interface CreateReservationData {
  customerId?: string;
  newCustomer?: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
  };
  startDate: Date;
  endDate: Date;
  items: Array<{
    productId: string;
    quantity: number;
    selectedAttributes?: UnitAttributes;
    priceOverride?: {
      unitPrice: number;
    };
    /** Covered by the Tulip contract, chosen line by line; absent: the reservation's choice. */
    tulipInsured?: boolean;
  }>;
  customItems?: Array<{
    name: string;
    description: string;
    unitPrice: number;
    deposit: number;
    quantity: number;
    pricingMode: PricingMode;
    /** One amount per unit whatever the length ("fixed"), or per period. */
    pricingKind?: PricingKind;
  }>;
  delivery?: {
    outbound: {
      method: "store" | "address";
      locationId?: string | null;
      address?: string;
      city?: string;
      postalCode?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
    };
    return: {
      method: "store" | "address";
      locationId?: string | null;
      address?: string;
      city?: string;
      postalCode?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
    };
    /** The owner delivers past the store's maximum distance all the same. */
    beyondRangeAccepted?: boolean;
  };
  /** The delivery fee for both legs, set by hand; absent: the store's rates give it. */
  manualDeliveryFee?: number;
  internalNotes?: string;
  /** Flat commercial discount in currency units; clamped to the subtotal. */
  discountAmount?: number;
  /** Replaces the computed deposit total when provided. */
  depositOverride?: number;
  tulipInsuranceOptIn?: boolean;
  sendConfirmationEmail?: boolean;
  sendAsQuote?: boolean;
  allowOverbooking?: boolean;
  /** The pickup day is not billed; absent: the store's rule decides. Frozen on the reservation. */
  pickupDayUnbilled?: boolean;
  /**
   * The total the form showed. Compared under the locks with the total about
   * to be written; a difference refuses the creation as changed meanwhile.
   */
  expectedTotal?: number;
}

/**
 * What a line typed in the dashboard chose, read against the product as it is
 * under its lock: its exact combination when every axis has a value, none when
 * it left a choice open (any unit that matches what it did choose serves it).
 */
function resolveManualLineChoice(
  product: { trackUnits: boolean; bookingAttributeAxes: BookingAttributeAxis[] | null },
  requestedAttributes: UnitAttributes | undefined,
): { combinationKey: string | null; selectedAttributes: UnitAttributes | null } {
  const axes = product.bookingAttributeAxes ?? [];
  const chosen = canonicalizeAttributes(axes, requestedAttributes);
  const combinationKey =
    axes.length > 0
      ? hasCompleteAttributes(axes, chosen)
        ? buildCombinationKey(axes, chosen)
        : null
      : product.trackUnits
        ? DEFAULT_COMBINATION_KEY
        : null;
  return { combinationKey, selectedAttributes: Object.keys(chosen).length > 0 ? chosen : null };
}

/**
 * The verdicts a creation or an edit records with its write
 * (services/capacity-verdict.ts). Its capacity verdict, which the inbox
 * reads, is built from what the stock itself lacks, counted without the
 * turnover buffer: a line short only with the buffer is never an
 * overbooking. Such lines that a flag of the write let through are recorded
 * apart, with the buffer they were checked with and the session's
 * credential, as the store's confirmation records them.
 */
function stockVerdictMetadata(
  bookedOver: readonly CapacityShortfall[],
  pastBuffer: readonly CapacityShortfall[],
  turnoverBufferMinutes: number,
) {
  return {
    ...capacityVerdictMetadata(bookedOver),
    ...(pastBuffer.length > 0
      ? {
          ...turnoverBufferVerdictMetadata(pastBuffer, turnoverBufferMinutes),
          // The dashboard's writes come with the user's session.
          credential: { kind: "session" as const, id: null },
        }
      : {}),
  };
}

export async function createManualReservation(data: CreateReservationData) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  // Frozen at creation: the store can change its currency later (billing contract Q4).
  // Every line's amount is rounded in its minor unit, as the form rounds it.
  const currency = reservationCurrency(null, store.settings);

  // A booking created as confirmed asks the card gate (README §8.4) before it writes a
  // new customer or calls the routing API. insertReservation asks again under the
  // transaction, and that answer is the one that counts.
  if (!data.sendAsQuote && !(await checkReservationGate(store.id, "dashboard")).accepts) {
    return { error: STORE_NOT_ACCEPTING_RESERVATIONS_ERROR };
  }

  let customerId = data.customerId;
  // A new customer is written in the creation's transaction, after the
  // product locks (store, products, customer, reservation rows): a refused
  // creation leaves nothing behind. Until then it is the row it will be.
  let pendingCustomer: typeof customers.$inferInsert | null = null;
  let customer: CreationCustomer | undefined;

  if (!customerId && data.newCustomer) {
    const existingCustomer = await db.query.customers.findFirst({
      where: and(eq(customers.storeId, store.id), eq(customers.email, data.newCustomer.email)),
    });

    if (existingCustomer) {
      customerId = existingCustomer.id;
    } else {
      customerId = nanoid();
      pendingCustomer = {
        id: customerId,
        storeId: store.id,
        email: data.newCustomer.email,
        firstName: data.newCustomer.firstName,
        lastName: data.newCustomer.lastName,
        phone: data.newCustomer.phone || null,
        createdVia: "dashboard",
      };
      // The columns' own defaults, as the row will hold them.
      customer = {
        id: customerId,
        email: pendingCustomer.email,
        firstName: pendingCustomer.firstName,
        lastName: pendingCustomer.lastName,
        phone: pendingCustomer.phone ?? null,
        customerType: "individual",
        companyName: null,
        companyNumber: null,
        companyNumberScheme: null,
        vatNumber: null,
        address: null,
        city: null,
        postalCode: null,
        country: "FR",
      };
    }
  }

  if (!customerId) {
    return { error: "errors.customerRequired" };
  }

  customer ??= await db.query.customers.findFirst({
    where: and(eq(customers.id, customerId), eq(customers.storeId, store.id)),
  });

  if (!customer) {
    return { error: "errors.customerNotFound" };
  }
  // The customer booked: a new one's id, or the one with its email written meanwhile.
  let bookedCustomerId: string = customerId;

  const tulipMode = await getDashboardTulipInsuranceMode(store.id);
  // The whole reservation's choice, for a client that does not choose line by line.
  const requestedTulipInsuranceOptIn = resolveTulipInsuranceOptIn({
    mode: tulipMode,
    requested: data.tulipInsuranceOptIn,
    defaultOptional: true,
  });

  // The pickup day is billed or not as the form chose, the store's rule
  // otherwise; frozen on the reservation, a later change of the rule leaves it.
  const timezone = store.settings?.timezone;
  const pickupDayUnbilled =
    data.pickupDayUnbilled ??
    shouldApplyPickupDayUnbilled({
      start: data.startDate,
      end: data.endDate,
      timezone,
      rule: store.settings?.pickupDayUnbilled,
    });

  // Calculate totals
  let subtotalAmount = 0;
  let depositAmount = 0;

  // Process catalog products with pricing tiers
  const productDetails = await Promise.all(
    data.items.map(async (item) => {
      const product = await db.query.products.findFirst({
        where: and(eq(products.id, item.productId), eq(products.storeId, store.id)),
        with: {
          pricingTiers: true,
          tulipMapping: { columns: { tulipProductId: true } },
        },
      });

      if (!product) {
        throw new Error(`errors.productNotFound`);
      }

      // Get effective pricing mode for this product
      const effectivePricingMode = toPricingMode(product.pricingMode);
      const billedWindow = resolveBilledWindow({
        start: data.startDate,
        end: data.endDate,
        timezone,
        pickupDayUnbilled,
        product: {
          pricingKind: product.pricingKind,
          pricingMode: effectivePricingMode,
          basePeriodMinutes: product.basePeriodMinutes,
        },
      });
      const durationMinutes = billedWindow
        ? billedWindowMinutes(billedWindow)
        : calculateDurationMinutes(data.startDate, data.endDate);

      // Convert pricing tiers to the expected format
      const tiers: PricingTier[] = (product.pricingTiers || []).map((tier) => ({
        id: tier.id,
        minDuration: tier.minDuration ?? 1,
        discountPercent: parseFloat(tier.discountPercent ?? "0"),
        displayOrder: tier.displayOrder || 0,
      }));
      const rates: Rate[] = (product.pricingTiers || [])
        .filter(
          (tier): tier is typeof tier & { period: number; price: string } =>
            typeof tier.period === "number" && tier.period > 0 && typeof tier.price === "string",
        )
        .map((tier, index) => ({
          id: tier.id,
          period: tier.period,
          price: parseFloat(tier.price),
          displayOrder: tier.displayOrder ?? index,
        }));

      // Fetch seasonal pricings for this product
      const seasonalPricingConfigs = await fetchSeasonalPricingConfigs(product.id);

      const seasonalResult = calculateSeasonalAwarePrice(
        {
          timezone,
          basePrice: parseFloat(product.price),
          basePeriodMinutes: product.basePeriodMinutes ?? null,
          deposit: parseFloat(product.deposit || "0"),
          pricingKind: product.pricingKind,
          pricingMode: effectivePricingMode,
          enforceStrictTiers: product.enforceStrictTiers ?? false,
          durationRounding: store.settings?.durationRounding,
          tiers,
          rates,
        },
        seasonalPricingConfigs,
        data.startDate,
        data.endDate,
        item.quantity,
        billedWindow,
      );

      // Build a compatible result for existing code paths
      const priceResult = {
        subtotal: seasonalResult.subtotal,
        originalSubtotal: seasonalResult.originalSubtotal,
        savings: seasonalResult.savings,
        deposit: seasonalResult.deposit,
        total: seasonalResult.total,
      };

      let pricingBreakdown = buildReservationPricingBreakdown({
        pricingKind: product.pricingKind,
        basePrice: parseFloat(product.price),
        deposit: parseFloat(product.deposit || "0"),
        pricingMode: effectivePricingMode,
        quantity: item.quantity,
        durationMinutes,
        result: seasonalResult,
      });

      // Check for price override
      const hasPriceOverride = !!item.priceOverride;
      let effectiveUnitPrice = priceResult.subtotal / Math.max(1, item.quantity);
      let effectiveSubtotal = priceResult.subtotal;

      if (hasPriceOverride) {
        effectiveUnitPrice = item.priceOverride!.unitPrice;
        // As the form totals it (`typedLineSubtotal`), rounded once below.
        effectiveSubtotal = typedLineSubtotal({
          unitPrice: effectiveUnitPrice,
          quantity: item.quantity,
          pricingKind: product.pricingKind,
          pricingMode: effectivePricingMode,
          basePeriodMinutes: product.basePeriodMinutes,
          startDate: data.startDate,
          endDate: data.endDate,
          timezone,
          pickupDayUnbilled,
        });

        // Update pricing breakdown to reflect the override
        pricingBreakdown = {
          ...pricingBreakdown,
          effectivePrice: effectiveUnitPrice,
          isManualOverride: true,
          originalPrice: priceResult.subtotal / Math.max(1, item.quantity),
        };
      }

      subtotalAmount += effectiveSubtotal;
      depositAmount += priceResult.deposit;

      return {
        product,
        quantity: item.quantity,
        unitPrice: roundToMinorUnit(effectiveUnitPrice, currency).toFixed(2),
        depositPerUnit: product.deposit || "0",
        totalPrice: roundToMinorUnit(effectiveSubtotal, currency).toFixed(2),
        pricingBreakdown,
        // What the line chose, as submitted: read against the product under its lock.
        requestedAttributes: item.selectedAttributes,
        isCustomItem: false,
      };
    }),
  );

  // Process custom items (no tiered pricing for custom items). A flat one
  // counts once whatever the length, as a fixed product does.
  const customItemDetails = (data.customItems || []).map((item) => {
    const pricingKind = toPricingKind(item.pricingKind);
    const duration = billedPeriodCount({
      start: data.startDate,
      end: data.endDate,
      timezone,
      pickupDayUnbilled,
      pricingKind,
      pricingMode: item.pricingMode,
    });
    const totalPrice = item.unitPrice * duration * item.quantity;
    const totalDeposit = item.deposit * item.quantity;

    subtotalAmount += totalPrice;
    depositAmount += totalDeposit;

    return {
      name: item.name,
      description: item.description,
      quantity: item.quantity,
      unitPrice: roundToMinorUnit(item.unitPrice, currency).toFixed(2),
      depositPerUnit: item.deposit.toFixed(2),
      totalPrice: roundToMinorUnit(totalPrice, currency).toFixed(2),
      pricingBreakdown: {
        basePrice: item.unitPrice,
        effectivePrice: item.unitPrice,
        duration,
        pricingMode: item.pricingMode,
        pricingKind,
        discountPercent: null,
        discountAmount: 0,
        tierApplied: null,
        taxRate: null,
        taxAmount: null,
        subtotalExclTax: null,
        subtotalInclTax: null,
        isManualOverride: true,
      } satisfies PricingBreakdown,
      isCustomItem: true,
    };
  });

  // The lines the Tulip contract covers: chosen one by one in the form
  // (util.tulip-line-insurance.ts), all insurable ones in required mode.
  const lineInsurance = resolveManualLineInsurance({
    mode: tulipMode,
    lines: productDetails.map((detail, index) => ({
      insurable: Boolean(detail.product.tulipMapping?.tulipProductId),
      requested: data.items[index]?.tulipInsured,
    })),
    reservationOptIn: requestedTulipInsuranceOptIn,
  });
  if (lineInsurance.error) {
    return { error: lineInsurance.error };
  }
  const tulipInsuranceOptIn = lineInsurance.optIn;
  const tulipInsuredByDetail = new Map(
    productDetails.map((detail, index) => [detail, lineInsurance.flags[index] ?? null]),
  );
  const tulipQuoteItems = productDetails
    .filter((detail) => tulipInsuredByDetail.get(detail) === true)
    .map((detail) => ({
      productId: detail.product.id,
      quantity: detail.quantity,
    }));
  let appliedTulipInsuranceOptIn = tulipInsuranceOptIn;
  let tulipInsuranceAmount = 0;
  let tulipQuoteError: string | null = null;

  if (tulipInsuranceOptIn && tulipQuoteItems.length > 0) {
    const quote = await resolveReservationTulipQuotePreview({
      storeId: store.id,
      mode: tulipMode,
      fallbackCountry: store.settings?.country || "FR",
      customer,
      data: {
        startDate: data.startDate,
        endDate: data.endDate,
        tulipInsuranceOptIn: true,
        items: tulipQuoteItems,
      },
      logMessage: "[tulip] Failed to preview manual reservation quote before creation:",
    });

    tulipQuoteError = quote.quoteUnavailable ? quote.quoteError : null;
    appliedTulipInsuranceOptIn =
      quote.quoteUnavailable && tulipMode === "required" ? tulipInsuranceOptIn : quote.appliedOptIn;
    tulipInsuranceAmount = quote.amount;
  } else {
    // Nothing chosen, or nothing insurable: no cover, so no Tulip contract to try.
    appliedTulipInsuranceOptIn = false;
  }

  if (tulipInsuranceAmount > 0) {
    subtotalAmount += tulipInsuranceAmount;
  }

  // The delivery legs' places and routes. The store's maximum distance and the
  // fee are read under the locks.
  let deliveryDistanceKm: number | null = null;
  let returnDistanceKm: number | null = null;
  const storeDeliverySettings = store.settings?.delivery;

  const outboundLeg = data.delivery?.outbound;
  const returnLeg = data.delivery?.return;
  const hasOutboundDelivery = outboundLeg?.method === "address";
  const hasReturnDelivery = returnLeg?.method === "address";
  const hasAnyDelivery = hasOutboundDelivery || hasReturnDelivery;
  const hasOutboundStore = !outboundLeg || outboundLeg.method === "store";
  const hasReturnStore = !returnLeg || returnLeg.method === "store";
  const isMultiLocationEnabled = Boolean(storeDeliverySettings?.multiLocationEnabled);
  let pickupLocation: Awaited<ReturnType<typeof resolveReservationLocationSnapshot>> | null = null;
  let returnLocation: Awaited<ReturnType<typeof resolveReservationLocationSnapshot>> | null = null;

  try {
    pickupLocation = hasOutboundStore
      ? await resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (outboundLeg?.locationId ?? null) : null,
        })
      : null;
    returnLocation = hasReturnStore
      ? await resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (returnLeg?.locationId ?? null) : null,
        })
      : null;
  } catch (error) {
    return { error: getActionErrorKey(error, "errors.locationInvalid") };
  }

  if (hasAnyDelivery) {
    if (!storeDeliverySettings?.enabled) {
      return { error: "errors.deliveryNotEnabled" };
    }

    if (!hasUsableStoreCoordinates(store.latitude, store.longitude)) {
      return { error: "errors.storeCoordinatesNotConfigured" };
    }

    if (hasOutboundDelivery) {
      if (lacksChosenPlace(outboundLeg)) {
        return { error: "errors.deliveryAddressRequired" };
      }
      deliveryDistanceKm = await measureLegKm(store, outboundLeg);
    }

    if (hasReturnDelivery) {
      if (lacksChosenPlace(returnLeg)) {
        return { error: "errors.returnAddressRequired" };
      }
      returnDistanceKm = await measureLegKm(store, returnLeg);
    }
  }

  // Generate reservation number
  const reservationNumber = await generateReservationNumber(store.id, store.settings?.timezone);

  if (
    data.depositOverride != null &&
    Number.isFinite(data.depositOverride) &&
    data.depositOverride >= 0
  ) {
    depositAmount = data.depositOverride;
  }

  // Create reservation. Created as confirmed, insertReservation asks the card gate.
  const reservationId = nanoid();
  const reservationStatus = data.sendAsQuote ? "quote" : "confirmed";
  const actorUserId = await getActorUserId();
  const reservationWriteResult = await db
    .transaction(async (tx) => {
      // The repository's lock order (DL-12), as the API's creation takes it:
      // the store row first, so two creations of one store run one after the
      // other; then the products by id; then the customer; then the
      // reservation's rows. Everything the stock decision reads comes
      // after them: the products, the store's availability rules, the other
      // bookings, and which combination each line chose.
      if (!(await lockStoreRow(tx, store.id))) {
        return { ok: false as const, error: "errors.storeNotFound", shortfalls: [] };
      }
      const lockedProductsById = await lockReservationProducts(
        tx,
        store.id,
        productDetails.map((detail) => detail.product.id),
      );
      // The products' delivery modes, as their locks read them, allow these legs.
      const deliveryPolicy = checkDeliveryPolicy({
        availability: getDeliveryAvailability(storeDeliverySettings, store),
        products: [...lockedProductsById.values()],
        delivery: data.delivery,
      });
      if (!deliveryPolicy.ok) {
        return {
          ok: false as const,
          error: deliveryRefusalKey(deliveryPolicy),
          shortfalls: [],
        };
      }
      // A customer the store has is locked by its id, through the primary key
      // (`lockCustomerRow`), and read again: one deleted meanwhile books nothing.
      if (!pendingCustomer) {
        await lockCustomerRow(tx, bookedCustomerId);
        const [stillThere] = await tx
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.id, bookedCustomerId), eq(customers.storeId, store.id)));
        if (!stillThere) {
          return { ok: false as const, error: "errors.customerNotFound", shortfalls: [] };
        }
      }
      const [availabilityRules] = await tx
        .select({
          latitude: stores.latitude,
          longitude: stores.longitude,
          settings: stores.settings,
        })
        .from(stores)
        .where(eq(stores.id, store.id));
      // The routes were measured from the store's position before the locks: it
      // must still hold, and the maximum distance is the one the store has now.
      const lockedDelivery = availabilityRules?.settings?.delivery;
      if (
        hasAnyDelivery &&
        (availabilityRules?.latitude !== store.latitude ||
          availabilityRules?.longitude !== store.longitude)
      ) {
        return {
          ok: false as const,
          error: "errors.reservationChangedMeanwhile",
          shortfalls: [],
        };
      }
      const refusedDistance = refuseDeliveryDistances({
        outboundLeg: hasOutboundDelivery ? { distanceKm: deliveryDistanceKm, moved: true } : null,
        returnLeg: hasReturnDelivery ? { distanceKm: returnDistanceKm, moved: true } : null,
        settings: lockedDelivery,
        beyondRangeAccepted: data.delivery?.beyondRangeAccepted,
      });
      if (refusedDistance) {
        return { ok: false as const, ...refusedDistance, shortfalls: [] };
      }

      const lines: Array<{
        detail: (typeof productDetails)[number];
        choice: ReturnType<typeof resolveManualLineChoice>;
      }> = [];
      for (const detail of productDetails) {
        const product = lockedProductsById.get(detail.product.id);
        if (!product) {
          return { ok: false as const, error: "errors.productNotFound", shortfalls: [] };
        }
        lines.push({
          detail,
          choice: resolveManualLineChoice(product, detail.requestedAttributes),
        });
      }

      // Priced under the locks (slice 10): a line priced from its product is
      // priced from the catalogue the locks hold, as the checkout prices it,
      // the product's promotion in force now included, and stored as the
      // checkout stores it (`catalogueLineValues`): its amounts to the cent,
      // never rounded to the currency's minor unit, its breakdown and its tax
      // figures. A price typed by hand stands as typed, never discounted, its
      // total rounded once in the minor unit.
      const lockedCatalog = await loadPricingCatalog(tx, {
        storeId: store.id,
        productIds: lines.map(({ detail }) => detail.product.id),
        timezone: availabilityRules?.settings?.timezone,
        durationRounding: availabilityRules?.settings?.durationRounding,
        includeInactive: true,
      });
      const pricedAt = new Date();
      const lockedLines: Array<
        | { typed: true; taxed: TaxedLine; detail: (typeof productDetails)[number] }
        | { typed: false; taxed: PricedCartLine; product: PricingCatalogProduct }
      > = [];
      for (const { detail } of lines) {
        if (detail.pricingBreakdown.isManualOverride) {
          lockedLines.push({
            typed: true,
            detail,
            taxed: {
              subtotal: Number(detail.totalPrice),
              unitPrice: Number(detail.unitPrice),
              taxSettings: lockedProductsById.get(detail.product.id)?.taxSettings ?? null,
            },
          });
          continue;
        }
        const lockedProduct = lockedCatalog.get(detail.product.id);
        if (!lockedProduct) {
          return { ok: false as const, error: "errors.productNotFound", shortfalls: [] };
        }
        lockedLines.push({
          typed: false,
          product: lockedProduct,
          taxed: priceCartLine(
            lockedProduct,
            {
              productId: lockedProduct.id,
              quantity: detail.quantity,
              startDate: data.startDate.toISOString(),
              endDate: data.endDate.toISOString(),
              pickupDayUnbilled,
            },
            pricedAt,
          ),
        });
      }
      const customLines = customItemDetails.map((customItem) => ({
        subtotal: Number(customItem.totalPrice),
        unitPrice: Number(customItem.unitPrice),
      }));
      const rentalSubtotal = freeDeliverySubtotal([
        ...lockedLines.map((line) => line.taxed),
        ...customLines,
      ]);
      const lockedSubtotal = rentalSubtotal + tulipInsuranceAmount;
      const discountUnderLocks = Math.min(Math.max(data.discountAmount ?? 0, 0), lockedSubtotal);
      // The delivery fee: the store's own amount, or else what its delivery
      // settings, as they are now, ask for the routes measured above.
      const deliveryUnderLocks = resolveDeliveryFee({
        hasAddressLeg: hasAnyDelivery,
        manualFee:
          data.manualDeliveryFee === undefined
            ? null
            : roundToMinorUnit(data.manualDeliveryFee, currency),
        automaticFee: () =>
          automaticDeliveryFee(
            { outboundKm: deliveryDistanceKm, returnKm: returnDistanceKm },
            lockedDelivery,
            rentalSubtotal,
          ),
      });

      // The totals: the tax engine over the lines as priced here, the
      // insurance (exempt), the delivery fee and the discount, as the checkout
      // computes them, with the store's tax settings read here (slice 10, M1),
      // by the function the form totals with.
      const { taxedLines, ...totals } = creationTotals({
        productLines: lockedLines.map((line) => ({ ...line.taxed, typed: line.typed })),
        customLines,
        insuranceAmount: tulipInsuranceAmount,
        discountAmount: discountUnderLocks,
        deliveryFee: deliveryUnderLocks.fee,
        deposit: depositAmount,
        taxSettings: availabilityRules?.settings?.tax,
        currency,
      });
      // What the person confirmed is what is written: the total the form
      // showed, compared to the minor unit with the total about to be
      // inserted, its delivery fee and insurance included. A difference
      // refuses the creation, and the form reads what it prices from again.
      if (data.expectedTotal !== undefined) {
        const perUnit = minorUnitsPerUnit(currency);
        if (Math.round(totals.total * perUnit) !== Math.round(data.expectedTotal * perUnit)) {
          return {
            ok: false as const,
            error: "errors.reservationChangedMeanwhile",
            shortfalls: [],
          };
        }
      }

      // The stock rule every booking is checked against. Each shortfall is
      // listed, for the store to book over on purpose. Consumables are checked
      // here against what other bookings hold, and again when they are taken.
      const turnoverBufferMinutes = availabilityRules?.settings?.turnoverBufferMinutes ?? 0;
      const checkStock = (bufferMinutes: number) =>
        reserveInventory({
          tx,
          storeId: store.id,
          lockedProductsById,
          lines: lines.map(({ detail, choice }) => ({
            productId: detail.product.id,
            quantity: detail.quantity,
            selectedAttributes: choice.selectedAttributes ?? undefined,
            combinationKey: choice.combinationKey,
            // A line with no exact combination is served by any unit that
            // matches what it chose (resolveUnitAssignmentScope).
            pooled: choice.combinationKey === null,
          })),
          window: { start: data.startDate, end: data.endDate },
          blockingStatuses: getBlockingReservationStatuses(
            availabilityRules?.settings?.pendingBlocksAvailability ?? true,
          ),
          turnoverBufferMinutes: bufferMinutes,
          // A booking the team types does not ask for the required accessories.
          skipRequiredAccessoryCheck: true,
          onShortfall: "collect",
        });
      const inventory = await checkStock(turnoverBufferMinutes);
      if (!inventory.ok) {
        return { ok: false as const, error: inventory.error, shortfalls: [] };
      }
      if (inventory.shortfalls.length > 0 && !data.allowOverbooking) {
        return {
          ok: false as const,
          error: "errors.insufficientCapacity",
          shortfalls: inventory.shortfalls,
        };
      }
      // What the override let through, told apart: only what the stock itself
      // lacks is an overbooking; a line short only with the buffer is recorded
      // as passed past it. The check without the buffer runs only when the
      // buffered one was short.
      const split = await splitShortfallsByTurnoverBuffer(checkStock, turnoverBufferMinutes, {
        withBuffer: true,
        check: inventory,
      });
      if (!split.ok) {
        return { ok: false as const, error: split.error, shortfalls: [] };
      }

      const lineTaxValues = (index: number) =>
        reservationItemTaxValues({
          ...getReservationItemTaxFields(totals, taxedLines[index]!, index),
          taxExempt: false,
        });
      const insuranceTax = totals.taxEnabled
        ? totals.taxByLineId.get(INSURANCE_TAX_LINE_ID)
        : undefined;

      // The new customer, once nothing refuses the creation any more, after the
      // products and before the reservation's rows: a refused creation writes
      // nothing. It is added against the store's unique (store, e-mail), as the
      // API's creation adds one: a customer with this e-mail added meanwhile
      // makes the insert write nothing, and is the one booked, as it is. The
      // checkout and the customer form add customers without the store's lock:
      // the read back is a locking read, which sees a row committed after this
      // transaction's first read.
      if (pendingCustomer) {
        await tx
          .insert(customers)
          .values(pendingCustomer)
          .onDuplicateKeyUpdate({ set: { id: sql`id` } });
        const [booked] = await tx
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.storeId, store.id), eq(customers.email, pendingCustomer.email)))
          .for("update");
        if (!booked)
          throw new Error("The customer written in this transaction could not be read back.");
        bookedCustomerId = booked.id;
      }

      const reservationValues = {
        id: reservationId,
        storeId: store.id,
        customerId: bookedCustomerId,
        number: reservationNumber,
        status: reservationStatus,
        // Frozen at creation: the store can change its currency later (billing contract Q4).
        currency,
        startDate: data.startDate,
        endDate: data.endDate,
        pickupDayUnbilled,
        // The zone its days were priced in: a store that changes its own changes no price.
        pricingTimezone: storeTimezone(timezone),
        subtotalAmount: totals.subtotal.toFixed(2),
        depositAmount: depositAmount.toFixed(2),
        totalAmount: totals.total.toFixed(2),
        subtotalExclTax: totals.subtotalExclTax?.toFixed(2) ?? null,
        taxAmount: totals.taxAmount?.toFixed(2) ?? null,
        taxRate: totals.taxRate?.toFixed(2) ?? null,
        discountAmount: discountUnderLocks.toFixed(2),
        // The mode its totals were computed in (slice 9).
        taxDisplayMode: totals.displayMode,
        internalNotes: data.internalNotes || null,
        source: "manual",
        // Staff books on the customer's behalf: the profile's default identity
        // is the one this reservation is billed under.
        billingSnapshot: billingFromCustomer(customer),
        tulipInsuranceOptIn: appliedTulipInsuranceOptIn,
        tulipInsuranceAmount: tulipInsuranceAmount > 0 ? tulipInsuranceAmount.toFixed(2) : null,
        // Delivery fields — leg-based model
        outboundMethod: outboundLeg?.method || "store",
        returnMethod: returnLeg?.method || "store",
        deliveryOption: hasAnyDelivery ? "delivery" : "pickup",
        deliveryAddress: hasOutboundDelivery ? (outboundLeg.address ?? null) : null,
        deliveryCity: hasOutboundDelivery ? (outboundLeg.city ?? null) : null,
        deliveryPostalCode: hasOutboundDelivery ? (outboundLeg.postalCode ?? null) : null,
        deliveryCountry: hasOutboundDelivery ? (outboundLeg.country ?? null) : null,
        deliveryLatitude:
          hasOutboundDelivery && outboundLeg.latitude != null
            ? outboundLeg.latitude.toString()
            : null,
        deliveryLongitude:
          hasOutboundDelivery && outboundLeg.longitude != null
            ? outboundLeg.longitude.toString()
            : null,
        deliveryDistanceKm: deliveryDistanceKm?.toFixed(3) ?? null,
        deliveryFee: deliveryUnderLocks.fee.toFixed(2),
        deliveryFeeManual: deliveryUnderLocks.isManual,
        returnAddress: hasReturnDelivery ? (returnLeg.address ?? null) : null,
        returnCity: hasReturnDelivery ? (returnLeg.city ?? null) : null,
        returnPostalCode: hasReturnDelivery ? (returnLeg.postalCode ?? null) : null,
        returnCountry: hasReturnDelivery ? (returnLeg.country ?? null) : null,
        returnLatitude:
          hasReturnDelivery && returnLeg.latitude != null ? returnLeg.latitude.toString() : null,
        returnLongitude:
          hasReturnDelivery && returnLeg.longitude != null ? returnLeg.longitude.toString() : null,
        returnDistanceKm: returnDistanceKm?.toFixed(3) ?? null,
        deliveryDistanceUnit: getDistanceUnit(lockedDelivery),
        pickupLocationId: pickupLocation?.locationId ?? null,
        returnLocationId: returnLocation?.locationId ?? null,
        pickupLocationSnapshot: pickupLocation?.snapshot ?? null,
        returnLocationSnapshot: returnLocation?.snapshot ?? null,
      } satisfies Parameters<typeof insertReservation>[1];
      const { effects, lock } = await insertReservation(tx, reservationValues);

      // Create reservation items for catalog products. A line keeps the
      // combination it chose, also when it was booked over the stock.
      for (const [lineIndex, { detail, choice }] of lines.entries()) {
        const locked = lockedLines[lineIndex]!;
        await tx.insert(reservationItems).values({
          reservationId,
          productId: detail.product.id,
          isCustomItem: false,
          quantity: detail.quantity,
          ...(locked.typed
            ? {
                unitPrice: detail.unitPrice,
                depositPerUnit: detail.depositPerUnit,
                totalPrice: detail.totalPrice,
                pricingBreakdown: detail.pricingBreakdown,
                ...lineTaxValues(lineIndex),
              }
            : catalogueLineValues(
                locked.product,
                locked.taxed,
                getReservationItemTaxFields(totals, locked.taxed, lineIndex),
              )),
          combinationKey: choice.combinationKey,
          selectedAttributes: choice.selectedAttributes,
          tulipInsured: tulipInsuredByDetail.get(detail) ?? null,
          productSnapshot: {
            name: detail.product.name,
            description: detail.product.description,
            // The locked product's: a photo it dropped since the form was read
            // may be deleted already.
            images: lockedProductsById.get(detail.product.id)?.images ?? [],
            combinationKey: choice.combinationKey,
            selectedAttributes: choice.selectedAttributes,
          },
        });
      }

      // Create reservation items for custom items
      for (const [customIndex, customItem] of customItemDetails.entries()) {
        await tx.insert(reservationItems).values({
          reservationId,
          productId: null,
          isCustomItem: true,
          quantity: customItem.quantity,
          unitPrice: customItem.unitPrice,
          depositPerUnit: customItem.depositPerUnit,
          totalPrice: customItem.totalPrice,
          pricingBreakdown: customItem.pricingBreakdown,
          ...lineTaxValues(lines.length + customIndex),
          productSnapshot: {
            name: customItem.name,
            description: customItem.description,
            images: [],
          },
        });
      }

      if (tulipInsuranceAmount > 0) {
        await tx.insert(reservationItems).values({
          reservationId,
          productId: null,
          isCustomItem: true,
          quantity: 1,
          unitPrice: tulipInsuranceAmount.toFixed(2),
          depositPerUnit: "0.00",
          totalPrice: tulipInsuranceAmount.toFixed(2),
          // Insurance carries no VAT, whatever the store's settings.
          ...reservationItemTaxValues({
            taxRate: null,
            taxAmount: insuranceTax?.taxAmount ?? null,
            priceExclTax: insuranceTax?.amountExclTax ?? null,
            totalExclTax: insuranceTax?.amountExclTax ?? null,
            taxExempt: true,
          }),
          productSnapshot: {
            name: "Garantie casse/vol",
            description: "Garantie casse/vol",
            images: [],
          },
        });
      }

      // Written with the booking: its history, and its capacity verdict for the inbox.
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId,
        userId: actorUserId,
        activityType: "created",
        metadata: {
          source: "manual",
          status: reservationStatus,
          tulipInsuranceOptIn: appliedTulipInsuranceOptIn,
          tulipInsuranceAmount,
          // Every line short only with the buffer was let through by the override.
          ...stockVerdictMetadata(
            split.capacity.map((line) => line.shortfall),
            split.bufferOnly.map((line) => line.shortfall),
            turnoverBufferMinutes,
          ),
          ...(tulipQuoteError && { tulipQuoteError }),
        },
      });

      if (!data.sendAsQuote) {
        // Consumable stock is physical: the override never takes it below zero.
        await consumeReservationStock(tx, lock);
        await validateReservationContract(tx, reservationId, store.id, "confirmation");
      }

      return {
        ok: true as const,
        effects,
        totalAmount: totals.total,
        subtotalAmount: totals.subtotal,
        discountAmount: discountUnderLocks,
        deliveryFee: deliveryUnderLocks.fee,
        // The amounts and places as written, for the customer's e-mail.
        emailDetails: toReservationEmailDetails(reservationValues),
        // The product lines as written, for what states them to the customer.
        productLines: lines.map(({ detail }, lineIndex) => ({
          name: detail.product.name,
          quantity: detail.quantity,
          unitPrice: lockedLines[lineIndex]!.taxed.unitPrice,
          totalPrice: lockedLines[lineIndex]!.taxed.subtotal,
          imageUrl: getEmailItemImageUrl(lockedProductsById.get(detail.product.id)?.images?.[0]),
        })),
      };
    })
    .catch(refuseCreation);

  if (!reservationWriteResult.ok) {
    return {
      error: reservationWriteResult.error,
      ...("errorParams" in reservationWriteResult
        ? { errorParams: reservationWriteResult.errorParams }
        : {}),
      shortfalls: reservationWriteResult.shortfalls,
    };
  }
  // The total the tax engine gave, as written.
  const { totalAmount } = reservationWriteResult;

  // Right after commit: a reservation created as confirmed records its
  // pay-as-you-go fee. A quote records it when it is accepted.
  await runReservationEffects(reservationWriteResult.effects);

  const catalogQuantity = productDetails.reduce((total, detail) => total + detail.quantity, 0);
  const customQuantity = customItemDetails.reduce((total, detail) => total + detail.quantity, 0);
  const shouldSendEmail = data.sendConfirmationEmail !== false;

  await captureProductServerEvent({
    distinctId: store.userId,
    event: productAnalyticsEvents.dashboardReservationCreated,
    properties: {
      feature: "reservation_management",
      surface: "dashboard",
      store_id: store.id,
      reservation_id: reservationId,
      customer_id: bookedCustomerId,
      source: "dashboard_manual",
      reservation_status: reservationStatus,
      catalog_line_count: productDetails.length,
      custom_line_count: customItemDetails.length,
      total_line_count:
        productDetails.length + customItemDetails.length + (tulipInsuranceAmount > 0 ? 1 : 0),
      total_quantity: catalogQuantity + customQuantity,
      has_delivery: hasAnyDelivery,
      has_outbound_delivery: hasOutboundDelivery,
      has_return_delivery: hasReturnDelivery,
      has_tulip_insurance: tulipInsuranceAmount > 0,
      tulip_insurance_opt_in: appliedTulipInsuranceOptIn,
      sent_as_quote: Boolean(data.sendAsQuote),
      send_confirmation_email: shouldSendEmail,
      subtotal_amount_cents: toAnalyticsAmountCents(reservationWriteResult.subtotalAmount),
      discount_amount_cents: toAnalyticsAmountCents(reservationWriteResult.discountAmount),
      delivery_fee_cents: toAnalyticsAmountCents(reservationWriteResult.deliveryFee),
      deposit_amount_cents: toAnalyticsAmountCents(depositAmount),
      total_amount_cents: toAnalyticsAmountCents(totalAmount),
      currency: store.settings?.currency ?? "EUR",
    },
  });

  try {
    await createTulipContractForReservation({
      reservationId,
      source: "dashboard_manual_reservation_creation",
    });
  } catch (error) {
    console.error("[tulip] Failed to create contract for manual reservation:", {
      reservationId,
      error,
    });
  }

  // Send email for manual reservations (if enabled)
  if (customer && shouldSendEmail) {
    const storeData = {
      id: store.id,
      name: store.name,
      logoUrl: store.logoUrl,
      darkLogoUrl: store.darkLogoUrl,
      email: store.email,
      phone: store.phone,
      address: store.address,
      theme: store.theme,
      settings: store.settings,
      emailSettings: store.emailSettings,
      customerNotificationSettings: store.customerNotificationSettings,
    };

    const customerData = {
      id: customer.id,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
    };

    // Combine catalog products and custom items for email
    // The product lines as the creation wrote them (a promotion applied under
    // the locks included), not as the form sent them.
    const emailItems = [
      ...reservationWriteResult.productLines,
      ...customItemDetails.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: parseFloat(item.unitPrice),
        totalPrice: parseFloat(item.totalPrice),
      })),
      ...(tulipInsuranceAmount > 0
        ? [
            {
              name: "Garantie casse/vol",
              quantity: 1,
              unitPrice: tulipInsuranceAmount,
              totalPrice: tulipInsuranceAmount,
            },
          ]
        : []),
    ];

    if (data.sendAsQuote) {
      // Generate authenticated access token for the quote URL
      const token = nanoid(64);
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
      await db.insert(verificationCodes).values({
        id: nanoid(),
        email: customer.email,
        storeId: store.id,
        code: "",
        type: "instant_access",
        token,
        reservationId,
        expiresAt,
        createdAt: new Date(),
      });
      const quoteAccessUrl = getStorefrontUrl(store.slug, `/r/${reservationId}?token=${token}`);

      // Send quote email via dispatcher
      dispatchCustomerNotification("customer_quote_sent", {
        store: storeData,
        customer: customerData,
        reservation: {
          id: reservationId,
          number: reservationNumber,
          startDate: data.startDate,
          endDate: data.endDate,
          ...reservationWriteResult.emailDetails,
        },
        items: emailItems,
        reservationUrl: quoteAccessUrl,
      }).catch((error) => {
        console.error("Failed to send quote email:", error);
      });
    } else {
      // Send confirmation email. A reservation made in the dashboard is never signed yet,
      // so the email carries a link that signs the customer in to sign it.
      const reservationUrl = getStorefrontUrl(store.slug, `/account/reservations/${reservationId}`);
      const customerEmail = customer.email;
      createReservationInstantAccessUrl({
        storeId: store.id,
        storeSlug: store.slug,
        customerEmail,
        reservationId,
      })
        .then((contractSignatureUrl) =>
          sendReservationConfirmationEmail({
            to: customerEmail,
            store: storeData,
            customer: customerData,
            reservation: {
              id: reservationId,
              number: reservationNumber,
              startDate: data.startDate,
              endDate: data.endDate,
              ...reservationWriteResult.emailDetails,
            },
            items: emailItems,
            reservationUrl,
            contractSignatureUrl,
            locale: getLocaleFromCountry(store.settings?.country),
          }),
        )
        .catch((error) => {
          console.error("Failed to send reservation confirmation email:", error);
        });
    }
  }

  // Platform admin notification
  notifyNewReservation(
    { id: store.id, name: store.name, slug: store.slug },
    {
      id: reservationId,
      number: reservationNumber,
      totalAmount,
      currency: store.settings?.currency,
    },
  ).catch(() => {});

  revalidatePath("/dashboard/reservations");
  revalidatePath("/dashboard");
  return { success: true, reservationId };
}

// ============================================================================
// Reservation Edit Actions
// ============================================================================

interface UpdateReservationItem {
  id?: string; // Existing item ID (for update) or undefined (for new)
  productId?: string | null; // null for custom items
  quantity: number;
  unitPrice: number;
  depositPerUnit: number;
  isManualPrice?: boolean;
  pricingMode?: PricingMode;
  /** A custom line's kind (one amount, or a price per period); its stored kind when unset. */
  pricingKind?: PricingKind;
  /** Covered by the Tulip contract, chosen line by line; absent: the line keeps its choice. */
  tulipInsured?: boolean;
  productSnapshot: {
    name: string;
    description?: string | null;
    images?: string[];
  };
}

interface UpdateDeliveryLeg {
  method: "store" | "address";
  locationId?: string | null;
  address?: string;
  city?: string;
  postalCode?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
}

interface UpdateReservationData {
  startDate?: Date;
  endDate?: Date;
  /** The pickup day is not billed; absent: the reservation keeps its own. */
  pickupDayUnbilled?: boolean;
  notifyCustomerByEmail?: boolean;
  tulipInsuranceOptIn?: boolean;
  overrideTurnoverBuffer?: boolean;
  /** Write the edit although it asks more stock than is free; the history keeps the shortfalls. */
  allowOverbooking?: boolean;
  /**
   * The total the form showed. When the edit prices the reservation, it is
   * compared under the locks with the total about to be written; a
   * difference refuses the edit as changed meanwhile.
   */
  expectedTotal?: number;
  /**
   * The reservation as the form loaded it (`reservationEditToken`, from the
   * edit context). Compared under the locks, before any write, with the
   * reservation stored now: a difference refuses the edit as changed
   * meanwhile, and nothing is written. A caller that sends none is not
   * compared.
   */
  loadedEditToken?: string;
  delivery?: {
    outbound: UpdateDeliveryLeg;
    return: UpdateDeliveryLeg;
  };
  /**
   * The delivery fee for both legs, set by hand; null leaves it to the store's
   * rates; absent: set by hand or not, as the reservation keeps it.
   */
  manualDeliveryFee?: number | null;
  items?: UpdateReservationItem[];
}

type UpdateReservationConflict = {
  reservationItemId: string;
  unitId: string;
  identifier: string;
};

type UpdateReservationResult = {
  success?: boolean;
  error?: string;
  bufferConflict?: boolean;
  failedUnitIds?: string[];
  conflicts?: UpdateReservationConflict[];
  /** With `errors.insufficientCapacity`: every line the stock would not cover after the edit. */
  shortfalls?: CapacityShortfall[];
  reservationItemId?: string;
  assignedCount?: number;
  warnings?: Array<{
    key: string;
    params?: Record<string, string | number>;
  }>;
  emailNotification?:
    | { status: "sent"; to: string }
    | { status: "failed"; error: string; to: string };
} & Record<string, unknown>;

type ReservationItemInsertValues = typeof reservationItems.$inferInsert;
type ReservationItemUpdateValues = Pick<
  ReservationItemInsertValues,
  | "productId"
  | "isCustomItem"
  | "quantity"
  | "unitPrice"
  | "depositPerUnit"
  | "totalPrice"
  | "pricingBreakdown"
  | "tulipInsured"
>;

type ReservationItemWrite =
  | { type: "insert"; values: ReservationItemInsertValues }
  | { type: "update"; id: string; values: ReservationItemUpdateValues };

// Delivery columns only: the reservation update spreads these, and a status
// written there would skip changeReservationStatus (DL-12).
type ReservationDeliveryUpdateValues = Partial<
  Pick<
    typeof reservations.$inferInsert,
    | "outboundMethod"
    | "pickupLocationId"
    | "pickupLocationSnapshot"
    | "deliveryAddress"
    | "deliveryCity"
    | "deliveryPostalCode"
    | "deliveryCountry"
    | "deliveryLatitude"
    | "deliveryLongitude"
    | "deliveryDistanceKm"
    | "returnMethod"
    | "returnLocationId"
    | "returnLocationSnapshot"
    | "returnAddress"
    | "returnCity"
    | "returnPostalCode"
    | "returnCountry"
    | "returnLatitude"
    | "returnLongitude"
    | "returnDistanceKm"
    | "deliveryDistanceUnit"
    | "deliveryFee"
    | "deliveryFeeManual"
    | "deliveryOption"
  >
>;

function normalizeMoney(value: string | number) {
  const parsed = typeof value === "number" ? value : parseFloat(value);
  return Number.isFinite(parsed) ? parsed.toFixed(2) : "0.00";
}

function hasReservationItemChanges(
  current: {
    productId: string | null;
    isCustomItem: boolean;
    quantity: number;
    unitPrice: string;
    depositPerUnit: string;
    totalPrice: string;
    pricingBreakdown: PricingBreakdown | null;
    tulipInsured?: boolean | null;
  },
  next: ReservationItemUpdateValues,
) {
  return (
    // Unset: the edit leaves the line's insurance choice as it is.
    (next.tulipInsured !== undefined && (current.tulipInsured ?? null) !== next.tulipInsured) ||
    current.productId !== next.productId ||
    current.isCustomItem !== next.isCustomItem ||
    current.quantity !== next.quantity ||
    normalizeMoney(current.unitPrice) !== normalizeMoney(next.unitPrice) ||
    normalizeMoney(current.depositPerUnit) !== normalizeMoney(next.depositPerUnit) ||
    normalizeMoney(current.totalPrice) !== normalizeMoney(next.totalPrice) ||
    JSON.stringify(current.pricingBreakdown) !== JSON.stringify(next.pricingBreakdown)
  );
}

interface PreviewReservationTulipQuoteData {
  startDate: Date | string;
  endDate: Date | string;
  tulipInsuranceOptIn?: boolean;
  items: Array<{
    productId?: string | null;
    quantity: number;
  }>;
}

type ReservationTulipQuotePreview = {
  mode: TulipPublicMode;
  connected: boolean;
  inclusionEnabled: boolean;
  quoteUnavailable: boolean;
  quoteError: string | null;
  requestedOptIn: boolean;
  appliedOptIn: boolean;
  amount: number;
  insuredProductCount: number;
  uninsuredProductCount: number;
  insuredProductIds: string[];
};

function createEmptyReservationTulipQuotePreview(
  mode: TulipPublicMode,
  overrides: Partial<ReservationTulipQuotePreview> = {},
): ReservationTulipQuotePreview {
  return {
    mode,
    connected: mode !== "no_public",
    inclusionEnabled: false,
    quoteUnavailable: false,
    quoteError: null,
    requestedOptIn: false,
    appliedOptIn: false,
    amount: 0,
    insuredProductCount: 0,
    uninsuredProductCount: 0,
    insuredProductIds: [],
    ...overrides,
  };
}

type ReservationTulipQuotePreviewCustomer = {
  customerType?: "individual" | "business" | null;
  companyName?: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  postalCode?: string | null;
  country?: string | null;
};

interface PreviewManualReservationTulipQuoteData extends PreviewReservationTulipQuoteData {
  customerId?: string;
  newCustomer?: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
  };
}

function normalizeReservationTulipQuoteItems(items: PreviewReservationTulipQuoteData["items"]) {
  return items
    .filter(
      (item): item is { productId: string; quantity: number } =>
        typeof item.productId === "string" && item.productId.length > 0 && item.quantity > 0,
    )
    .map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
}

async function resolveReservationTulipQuotePreview(params: {
  storeId: string;
  mode: TulipPublicMode;
  fallbackCountry: string;
  customer: ReservationTulipQuotePreviewCustomer;
  data: PreviewReservationTulipQuoteData;
  logMessage: string;
  logContext?: Record<string, unknown>;
}): Promise<ReservationTulipQuotePreview> {
  const requestedOptIn = resolveTulipInsuranceOptIn({
    mode: params.mode,
    requested: params.data.tulipInsuranceOptIn,
    defaultOptional: true,
  });

  if (params.mode === "no_public" || !requestedOptIn) {
    return createEmptyReservationTulipQuotePreview(params.mode, {
      requestedOptIn,
    });
  }

  const startDate =
    params.data.startDate instanceof Date ? params.data.startDate : new Date(params.data.startDate);
  const endDate =
    params.data.endDate instanceof Date ? params.data.endDate : new Date(params.data.endDate);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
    return createEmptyReservationTulipQuotePreview(params.mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: "errors.invalidData",
    });
  }

  if (startDate.getTime() < Date.now()) {
    return createEmptyReservationTulipQuotePreview(params.mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: "errors.tulipContractPastDate",
    });
  }

  const quoteItems = normalizeReservationTulipQuoteItems(params.data.items);

  if (quoteItems.length === 0) {
    return createEmptyReservationTulipQuotePreview(params.mode, {
      requestedOptIn,
    });
  }

  const customer = {
    customerType: params.customer.customerType,
    companyName: params.customer.companyName,
    firstName: params.customer.firstName,
    lastName: params.customer.lastName,
    email: params.customer.email,
    phone: params.customer.phone || "",
    address: params.customer.address || "",
    city: params.customer.city || "",
    postalCode: params.customer.postalCode || "",
    country: params.customer.country || params.fallbackCountry,
  };

  try {
    const quote = await previewTulipQuoteForCheckout({
      storeId: params.storeId,
      modeOverride: params.mode,
      customer,
      items: quoteItems,
      startDate,
      endDate,
      optIn: true,
    });

    const inclusionEnabled = quote.inclusionEnabled === true;
    const amount =
      !inclusionEnabled && quote.shouldApply && Number.isFinite(quote.amount) && quote.amount > 0
        ? Math.round(quote.amount * 100) / 100
        : 0;

    return {
      mode: params.mode,
      connected: true,
      inclusionEnabled,
      quoteUnavailable: false,
      quoteError: null,
      requestedOptIn,
      appliedOptIn: requestedOptIn && quote.shouldApply,
      amount,
      insuredProductCount: quote.insuredProductCount,
      uninsuredProductCount: quote.uninsuredProductCount,
      insuredProductIds: quote.insuredProductIds,
    };
  } catch (error) {
    const coverageSummary = await getTulipCoverageSummary(quoteItems);
    const errorKey = getErrorKey(error, "errors.tulipQuoteFailed");

    console.warn(params.logMessage, {
      ...params.logContext,
      error,
    });

    return createEmptyReservationTulipQuotePreview(params.mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: errorKey,
      insuredProductCount: coverageSummary.insuredProductCount,
      uninsuredProductCount: coverageSummary.uninsuredProductCount,
      insuredProductIds: coverageSummary.insuredProductIds,
    });
  }
}

export async function previewManualReservationTulipQuote(
  data: PreviewManualReservationTulipQuoteData,
): Promise<ReservationTulipQuotePreview> {
  const store = await getStoreForUser();
  if (!store) {
    return createEmptyReservationTulipQuotePreview("no_public", {
      connected: false,
      quoteUnavailable: true,
      quoteError: "errors.unauthorized",
    });
  }

  const mode = await getDashboardTulipInsuranceMode(store.id);
  const requestedOptIn = resolveTulipInsuranceOptIn({
    mode,
    requested: data.tulipInsuranceOptIn,
    defaultOptional: true,
  });

  let customer: ReservationTulipQuotePreviewCustomer | null = null;

  if (data.customerId) {
    customer =
      (await db.query.customers.findFirst({
        where: and(eq(customers.id, data.customerId), eq(customers.storeId, store.id)),
      })) ?? null;
  } else if (data.newCustomer) {
    customer = {
      customerType: "individual",
      companyName: null,
      firstName: data.newCustomer.firstName,
      lastName: data.newCustomer.lastName,
      email: data.newCustomer.email,
      phone: data.newCustomer.phone || "",
      address: "",
      city: "",
      postalCode: "",
      country: store.settings?.country || "FR",
    };
  }

  // No customer chosen yet: the cover's price, estimated with the store as
  // the renter (the premium follows the products and the dates). The
  // creation quotes again with the real customer.
  if (!customer) {
    customer = buildTulipEstimateRenter({
      name: store.name,
      email: store.email,
      phone: store.phone,
      address: store.address,
      country: store.settings?.country || "FR",
    });
  }

  if (!customer) {
    return createEmptyReservationTulipQuotePreview(mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: "errors.customerRequired",
    });
  }

  return resolveReservationTulipQuotePreview({
    storeId: store.id,
    mode,
    fallbackCountry: store.settings?.country || "FR",
    customer,
    data,
    logMessage: "[tulip] Failed to preview manual reservation quote:",
  });
}

export async function previewReservationTulipQuote(
  reservationId: string,
  data: PreviewReservationTulipQuoteData,
): Promise<ReservationTulipQuotePreview> {
  const store = await getStoreForUser();
  if (!store) {
    return createEmptyReservationTulipQuotePreview("no_public", {
      connected: false,
      quoteUnavailable: true,
      quoteError: "errors.unauthorized",
    });
  }

  const mode = await getDashboardTulipInsuranceMode(store.id);
  const requestedOptIn = resolveTulipInsuranceOptIn({
    mode,
    requested: data.tulipInsuranceOptIn,
    defaultOptional: true,
  });

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: {
      customer: true,
    },
  });

  if (!reservation) {
    return createEmptyReservationTulipQuotePreview(mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: "errors.reservationNotFound",
    });
  }

  // A test reservation is never insured, and Tulip never asked (lib/test-reservations).
  if (reservation.isTest) {
    return createEmptyReservationTulipQuotePreview("no_public", { requestedOptIn: false });
  }

  if (!reservation.customer) {
    return createEmptyReservationTulipQuotePreview(mode, {
      requestedOptIn,
      quoteUnavailable: true,
      quoteError: "errors.customerNotFound",
    });
  }

  return resolveReservationTulipQuotePreview({
    storeId: store.id,
    mode,
    fallbackCountry: store.settings?.country || "FR",
    customer: {
      ...reservation.customer,
      ...resolveReservationBilling(reservation, reservation.customer),
    },
    data,
    logMessage: "[tulip] Failed to preview reservation edit quote:",
    logContext: {
      reservationId,
    },
  });
}

/**
 * An edit that changes nothing but the delivery fee (`changeReservationDeliveryFee`),
 * answered as the edit's own transaction answers. The edit then revalidates
 * the pages, tells the customer and records the event itself.
 */
const setDeliveryFeeAlone = async ({
  store,
  reservationId,
  userId,
  amount,
  expected,
}: {
  store: StoreWithFullData;
  reservationId: string;
  userId: string | null;
  amount: number | null;
  expected: DeliveryFeeExpectation;
}) => {
  try {
    const change = await changeReservationDeliveryFee(
      {
        storeId: store.id,
        userId,
        transport: "rpc",
        customers: true,
        store: {
          id: store.id,
          name: store.name,
          slug: store.slug,
          ownerUserId: store.userId,
        },
        ports: { afterCommit: () => {}, dispatchEffects: dispatchApiEffects },
      },
      { id: reservationId, amount, notifyCustomer: false },
      { view: async () => null, expected },
    );
    return {
      success: true as const,
      reservationStatus: change.status,
      difference: Number(change.difference),
      newTotalAmount: change.total,
      taxAdded: false,
      effectIds: [],
    };
  } catch (error) {
    const key = apiErrorKey(error);
    if (key) return { error: `errors.${key}` };
    throw error;
  }
};

/** An amount written with its currency's precision: "150" for the yen, "150.00" for the euro. */
const amountInCurrency = (amount: number, currency: string) =>
  amount.toFixed(minorUnitsPerUnit(currency) === 1 ? 0 : 2);

/** An amount in cents, to compare two amounts written differently ("20" and "20.00"). */
const toCents = (value: string | number | null | undefined) => Math.round(Number(value ?? 0) * 100);

/** The delivery legs as a reservation stores them: what an edit compares to know they changed. */
const DELIVERY_LEG_FIELDS = [
  "outboundMethod",
  "returnMethod",
  "pickupLocationId",
  "returnLocationId",
  "deliveryAddress",
  "deliveryCity",
  "deliveryPostalCode",
  "deliveryCountry",
  "deliveryLatitude",
  "deliveryLongitude",
  "returnAddress",
  "returnCity",
  "returnPostalCode",
  "returnCountry",
  "returnLatitude",
  "returnLongitude",
] as const satisfies ReadonlyArray<keyof ReservationDeliveryUpdateValues>;

/** A leg's value, the same however it was written: a coordinate's trailing zeros, an empty text. */
const normalizeLegValue = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const asNumber = typeof value === "string" ? Number(value) : value;
  return typeof asNumber === "number" && Number.isFinite(asNumber)
    ? String(asNumber)
    : String(value);
};

/** The route from the store to a leg's place, in kilometres: null when either has no position. */
const measureLegKm = async (
  { latitude, longitude }: Pick<typeof stores.$inferSelect, "latitude" | "longitude">,
  leg: DeliveryLegPlace,
): Promise<number | null> => {
  const place = chosenPlaceOf(leg);
  if (!place || !hasUsableStoreCoordinates(latitude, longitude)) return null;
  const { distanceKm } = await getRouteDistance({
    originLatitude: Number(latitude),
    originLongitude: Number(longitude),
    destinationLatitude: place.latitude,
    destinationLongitude: place.longitude,
  });
  return distanceKm;
};

/** The customer a creation books: the row, or the one it is about to write. */
type CreationCustomer = Pick<
  typeof customers.$inferSelect,
  | "id"
  | "email"
  | "firstName"
  | "lastName"
  | "phone"
  | "customerType"
  | "companyName"
  | "companyNumber"
  | "companyNumberScheme"
  | "vatNumber"
  | "address"
  | "city"
  | "postalCode"
  | "country"
>;

/** What the insurer is told of the renter: the reservation's billing identity and the customer's contact. */
function insurerCustomerOf(
  reservation: Parameters<typeof resolveReservationBilling>[0],
  customer: typeof customers.$inferSelect,
) {
  return {
    ...resolveReservationBilling(reservation, customer),
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone || "",
    address: customer.address || "",
    city: customer.city || "",
    postalCode: customer.postalCode || "",
    country: customer.country,
  };
}

export async function updateReservation(
  reservationId: string,
  data: UpdateReservationData,
): Promise<UpdateReservationResult> {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: {
      items: {
        with: {
          assignedUnits: true,
        },
      },
      customer: true,
    },
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }

  // Only a pending, quote, confirmed or ongoing reservation is edited (T3);
  // read again under the lock. The page opens no other, so a refusal here
  // means the status changed while the form was open: the API's
  // RESERVATION_NOT_EDITABLE says the same.
  if (!isReservationEditable(reservation.status)) {
    return { error: "errors.reservationStatusChanged" };
  }

  // Store previous state for activity log
  const previousState = {
    startDate: reservation.startDate,
    endDate: reservation.endDate,
    subtotalAmount: parseFloat(reservation.subtotalAmount),
    depositAmount: parseFloat(reservation.depositAmount),
    totalAmount: parseFloat(reservation.totalAmount),
    items: reservation.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: parseFloat(item.unitPrice),
      totalPrice: parseFloat(item.totalPrice),
      productSnapshot: item.productSnapshot,
    })),
  };

  // Determine new dates
  const newStartDate = data.startDate || reservation.startDate;
  const newEndDate = data.endDate || reservation.endDate;
  // A real window (T5): the end after the start, so never of no length. The
  // start of an ongoing reservation may still move here, unlike the API's
  // date change: the store corrects the pickup time it recorded.
  if (newEndDate.getTime() <= newStartDate.getTime()) {
    return { error: "errors.endDateBeforeStart" };
  }

  const previousPeriodMs = reservation.endDate.getTime() - reservation.startDate.getTime();
  const nextPeriodMs = newEndDate.getTime() - newStartDate.getTime();
  const isPeriodReduced = nextPeriodMs < previousPeriodMs;
  // A test reservation is never insured, and Tulip never asked (lib/test-reservations).
  const tulipMode: TulipPublicMode = reservation.isTest
    ? "no_public"
    : await getDashboardTulipInsuranceMode(store.id);
  // The product lines the contract covers: chosen one by one by the edit
  // form (util.tulip-line-insurance.ts); a client without line choices
  // leaves each line as it was.
  const submittedProductLines = (data.items ?? []).filter(
    (item): item is UpdateReservationItem & { productId: string } => Boolean(item.productId),
  );
  const tulipMappedProductIds =
    tulipMode !== "no_public" &&
    submittedProductLines.some((item) => typeof item.tulipInsured === "boolean")
      ? new Set(
          (
            await db.query.productsTulip.findMany({
              where: inArray(productsTulip.productId, [
                ...new Set(submittedProductLines.map((item) => item.productId)),
              ]),
              columns: { productId: true },
            })
          ).map((mapping) => mapping.productId),
        )
      : new Set<string>();
  const editLineInsurance = resolveEditLineInsurance({
    mode: tulipMode,
    lines: submittedProductLines.map((item) => ({
      insurable: tulipMappedProductIds.has(item.productId),
      requested: item.tulipInsured,
      stored: item.id
        ? reservation.items.find((stored) => stored.id === item.id)?.tulipInsured
        : undefined,
    })),
    reservationOptIn: Boolean(data.tulipInsuranceOptIn),
    storedReservationOptIn: reservation.tulipInsuranceOptIn,
  });
  if (editLineInsurance.error) {
    return { error: editLineInsurance.error };
  }
  const lineInsuranceByItem = new Map<
    UpdateReservationItem,
    { quoted: boolean; flag: boolean | null | undefined }
  >(
    submittedProductLines.map((item, index) => [
      item,
      { quoted: editLineInsurance.quoted[index] ?? false, flag: editLineInsurance.flags[index] },
    ]),
  );
  const requestedTulipInsuranceOptIn = resolveTulipInsuranceOptIn({
    mode: tulipMode,
    requested: editLineInsurance.optIn ?? data.tulipInsuranceOptIn,
    current: reservation.tulipInsuranceOptIn,
    defaultOptional: true,
  });
  const isTulipInsurancePastDateBlocked = newStartDate.getTime() < Date.now();
  const nextTulipInsuranceOptIn = isTulipInsurancePastDateBlocked
    ? false
    : requestedTulipInsuranceOptIn;

  const validationWarnings = evaluateReservationRules({
    startDate: newStartDate,
    endDate: newEndDate,
    storeSettings: store.settings,
  });

  const dateChanged =
    newStartDate.getTime() !== reservation.startDate.getTime() ||
    newEndDate.getTime() !== reservation.endDate.getTime();
  // The pickup day billed or not: the store's choice in this edit, the
  // reservation's own otherwise. A change of the store's rule never reaches it.
  const pickupDayUnbilled = data.pickupDayUnbilled ?? reservation.pickupDayUnbilled;
  const pickupDayUnbilledChanged = pickupDayUnbilled !== reservation.pickupDayUnbilled;
  // A marketplace booking bills its pickup day, whatever the store asks.
  if (pickupDayUnbilledChanged && pickupDayUnbilled && isMarketplaceBooking(reservation)) {
    return { error: "errors.pickupDayUnbilledMarketplace" };
  }
  // The marketplace agreed its price with the customer.
  if (data.manualDeliveryFee !== undefined && isMarketplaceBooking(reservation)) {
    return { error: "errors.deliveryFeeMarketplace" };
  }
  // What a line is priced over moved: its window, or the days it bills.
  const billingWindowChanged = dateChanged || pickupDayUnbilledChanged;
  // New dates are priced in the store's time zone; the stored ones stay in the
  // zone they were priced in, which the store may have left since.
  const timezone = storeTimezone(
    dateChanged
      ? store.settings?.timezone
      : (reservation.pricingTimezone ?? store.settings?.timezone),
  );
  // The pickup day turned on or off alone moves only the lines billed by
  // calendar days (`editedLineWindowChanged`): how each line's product is
  // priced says which.
  const lineProductIds = [
    ...new Set(reservation.items.flatMap((item) => (item.productId ? [item.productId] : []))),
  ];
  const lineProductById = new Map(
    (pickupDayUnbilledChanged && !dateChanged && lineProductIds.length > 0
      ? await db.query.products.findMany({
          where: and(eq(products.storeId, store.id), inArray(products.id, lineProductIds)),
          columns: { id: true, pricingKind: true, pricingMode: true, basePeriodMinutes: true },
        })
      : []
    ).map((product) => [product.id, product]),
  );
  const lineWindowChanged = (line: {
    productId: string | null;
    pricingBreakdown: PricingBreakdown | null;
  }) =>
    editedLineWindowChanged({
      datesChanged: dateChanged,
      pickupDayUnbilledChanged,
      start: newStartDate,
      end: newEndDate,
      timezone,
      billedAs: editedLineBilledAs({
        product: line.productId ? lineProductById.get(line.productId) : null,
        pricingBreakdown: line.pricingBreakdown,
      }),
    });
  const billedWindowOf = (product: BilledWindowProduct) =>
    resolveBilledWindow({
      start: newStartDate,
      end: newEndDate,
      timezone,
      pickupDayUnbilled,
      product,
    });
  const billedPeriods = (
    pricingKind: PricingKind,
    pricingMode: PricingMode,
    basePeriodMinutes?: number | null,
  ) =>
    billedPeriodCount({
      start: newStartDate,
      end: newEndDate,
      timezone,
      pickupDayUnbilled,
      pricingKind,
      pricingMode,
      basePeriodMinutes,
    });
  // A typed price's total is rounded once, by `roundToMinorUnit`, as the edit
  // form rounds it: the form previews what is written. A line kept, priced
  // from the catalogue or following a deleted product keeps the amount it is
  // given, to the last digit stored.
  const lineCurrency = reservationCurrency(reservation.currency, store.settings);
  // Every line the edit leaves, but the insurance, as it prices it: a line it
  // does not change at its stored price, the others by the edit's rules
  // (slice 11); the tax engine totals them under the locks (slice 10).
  const editedLines: Array<Omit<EditedLine, "taxExempt"> & { id: string }> = [];
  let linesChanged = false;
  let newDepositAmount = 0;
  let nextTulipInsuranceAmount: number | null = null;
  const tulipWarnings: Array<{
    key: string;
    params?: Record<string, string | number>;
  }> = [];
  if (isTulipInsurancePastDateBlocked && requestedTulipInsuranceOptIn) {
    tulipWarnings.push({ key: "errors.tulipInsuranceDisabledPastDate" });
  }
  const insuranceQuoteItems: Array<{ productId: string; quantity: number }> = [];
  // What the insurer was told of the renter, and where the routes start from.
  let quotedCustomer: ReturnType<typeof insurerCustomerOf> | null = null;
  let routedFromStore: { latitude: string | null; longitude: string | null } | null = null;
  // The lines that carry the premium: a line the store typed under the same name is its own.
  const insuranceItemIds = getReservationInsuranceItems(reservation).map((item) => item.id);
  const previousInsuranceSelection = getReservationInsuranceSelection({
    tulipInsuranceOptIn: reservation.tulipInsuranceOptIn,
    tulipInsuranceAmount: reservation.tulipInsuranceAmount,
    items: reservation.items,
  });
  const previousTulipInsuranceAmount =
    previousInsuranceSelection.amount > 0 ? previousInsuranceSelection.amount : null;

  const INSURANCE_ITEM_NAME = "Garantie casse/vol";
  const existingItemsById = new Map(reservation.items.map((item) => [item.id, item]));
  const existingNonInsuranceItems = reservation.items.filter(
    (item) => !insuranceItemIds.includes(item.id),
  );
  const itemWrites: ReservationItemWrite[] = [];
  let removedReservationItemIds: string[] = [];
  const insuranceItemWrites: ReservationItemWrite[] = [];
  let extraInsuranceItemIdsToDelete: string[] = [];

  // A line the edit adds is priced as the creation prices it, with the
  // promotion in force at this instant, and stored as every creator stores
  // it (`catalogueLineValues`): under the locks, with its tax figures.
  const editedAt = new Date();
  const addedCatalogueLines = new Map<
    string,
    { catalogue: PricingCatalogProduct; priced: PricedCartLine }
  >();

  // Process items
  if (data.items && data.items.length > 0) {
    const submittedItems = data.items.filter(
      (item) => !item.id || !insuranceItemIds.includes(item.id),
    );
    const submittedExistingItemIds = new Set(
      submittedItems.map((item) => item.id).filter((itemId): itemId is string => Boolean(itemId)),
    );
    for (const submittedItemId of submittedExistingItemIds) {
      if (!existingItemsById.has(submittedItemId)) {
        return { error: "errors.invalidData" };
      }
    }
    removedReservationItemIds = existingNonInsuranceItems
      .filter((item) => !submittedExistingItemIds.has(item.id))
      .map((item) => item.id);
    if (removedReservationItemIds.length > 0) linesChanged = true;

    // Insert new items
    for (const item of submittedItems) {
      let pricingBreakdown: PricingBreakdown | null = null;
      let finalUnitPrice = item.unitPrice;
      let itemPricingMode: PricingMode = toPricingMode(item.pricingMode);
      let duration = billedPeriods("duration", itemPricingMode);
      let totalPrice = item.unitPrice * duration * item.quantity;
      let manualPricingKind: PricingKind = "duration";
      let pricedFromProductId: string | null = null;
      // A line priced from its product that the edit does not change keeps its price (slice 11).
      const existingProductLine =
        item.id && item.productId && !item.isManualPrice
          ? existingItemsById.get(item.id)
          : undefined;
      const storedProductLine =
        existingProductLine && existingProductLine.productId === item.productId
          ? storedProductLineOf(existingProductLine)
          : null;
      const lineMoved = lineWindowChanged({
        productId: item.productId ?? null,
        pricingBreakdown: existingProductLine?.pricingBreakdown ?? null,
      });
      const productLinePrice = priceEditedProductLine({
        stored: storedProductLine,
        quantity: item.quantity,
        windowChanged: lineMoved,
      });
      let lineTax: EditedLineTax = TAX_OF_TODAY;
      let promotion: AppliedProductPromotion | null = null;
      let addedLine: { catalogue: PricingCatalogProduct; priced: PricedCartLine } | null = null;

      if (item.isManualPrice && item.productId) {
        const manualPriceProduct = await db.query.products.findFirst({
          where: and(eq(products.id, item.productId), eq(products.storeId, store.id)),
          columns: { pricingKind: true, basePeriodMinutes: true },
        });
        // The product may have been deleted since the reservation was created:
        // the line's breakdown recorded its kind, so a price typed on a
        // fixed-price line stays one amount (`linePricingKind`).
        manualPricingKind = linePricingKind({
          product: manualPriceProduct,
          pricingBreakdown: item.id ? existingItemsById.get(item.id)?.pricingBreakdown : null,
        });
        duration = billedPeriods(
          manualPricingKind,
          itemPricingMode,
          manualPriceProduct?.basePeriodMinutes,
        );
        totalPrice = item.unitPrice * duration * item.quantity;
      } else if (!item.productId) {
        // A custom line is one amount or a price per period, as typed; an
        // older client sends no kind, and the line keeps the one it recorded.
        manualPricingKind =
          item.pricingKind ??
          linePricingKind({
            pricingBreakdown: item.id ? existingItemsById.get(item.id)?.pricingBreakdown : null,
          });
        duration = manualPricingKind === "fixed" ? 1 : duration;
        totalPrice = item.unitPrice * duration * item.quantity;
      }

      if (productLinePrice.kind === "kept" && existingProductLine) {
        finalUnitPrice = productLinePrice.unitPrice;
        totalPrice = productLinePrice.subtotal;
        pricingBreakdown = existingProductLine.pricingBreakdown;
        lineTax = productLinePrice.tax;
        promotion = productLinePrice.promotion;
      } else if (!item.isManualPrice && item.productId) {
        // Priced again, with tiers.
        const product = await db.query.products.findFirst({
          where: and(eq(products.id, item.productId), eq(products.storeId, store.id)),
          with: { pricingTiers: true },
        });

        if (product && !item.id) {
          // Added: the catalogue as the server reads it, the promotion in force now.
          const catalogue = (
            await loadPricingCatalog(db, {
              storeId: store.id,
              productIds: [product.id],
              timezone,
              promotionTimezone: storePromotionTimezone(store.settings?.timezone),
              durationRounding: store.settings?.durationRounding,
              includeInactive: true,
            })
          ).get(product.id);
          if (!catalogue) return { error: "errors.productNotFound" };
          pricedFromProductId = product.id;
          itemPricingMode = catalogue.pricingMode;
          const priced = priceCartLine(
            catalogue,
            {
              productId: product.id,
              quantity: item.quantity,
              startDate: newStartDate.toISOString(),
              endDate: newEndDate.toISOString(),
              pickupDayUnbilled,
            },
            editedAt,
          );
          duration = priced.duration;
          addedLine = { catalogue, priced };
          // Its breakdown, with its tax figures, is written under the locks.
          pricingBreakdown = null;
          // The one it applied, which the locked pricing applies again.
          promotion = priced.promotion ?? null;
          finalUnitPrice = priced.unitPrice;
          totalPrice = priced.subtotal;
        } else if (product) {
          pricedFromProductId = product.id;
          const effectivePricingMode = toPricingMode(product.pricingMode);
          itemPricingMode = effectivePricingMode;
          const billedWindow = billedWindowOf({
            pricingKind: product.pricingKind,
            pricingMode: itemPricingMode,
            basePeriodMinutes: product.basePeriodMinutes,
          });
          duration = billedPeriods(product.pricingKind, itemPricingMode, product.basePeriodMinutes);
          const durationMinutes = billedWindow
            ? billedWindowMinutes(billedWindow)
            : calculateDurationMinutes(newStartDate, newEndDate);
          const tiers: PricingTier[] = (product.pricingTiers || []).map((tier) => ({
            id: tier.id,
            minDuration: tier.minDuration ?? 1,
            discountPercent: parseFloat(tier.discountPercent ?? "0"),
            displayOrder: tier.displayOrder || 0,
          }));
          const rates: Rate[] = (product.pricingTiers || [])
            .filter(
              (tier): tier is typeof tier & { period: number; price: string } =>
                typeof tier.period === "number" &&
                tier.period > 0 &&
                typeof tier.price === "string",
            )
            .map((tier, index) => ({
              id: tier.id,
              period: tier.period,
              price: parseFloat(tier.price),
              displayOrder: tier.displayOrder ?? index,
            }));

          // Fetch seasonal pricings for this product
          const seasonalPricingConfigsForItem = await fetchSeasonalPricingConfigs(product.id);

          const seasonalResultForItem = calculateSeasonalAwarePrice(
            {
              timezone,
              basePrice: parseFloat(product.price),
              basePeriodMinutes: product.basePeriodMinutes ?? null,
              deposit: parseFloat(product.deposit || "0"),
              pricingKind: product.pricingKind,
              pricingMode: itemPricingMode,
              enforceStrictTiers: product.enforceStrictTiers ?? false,
              durationRounding: store.settings?.durationRounding,
              tiers,
              rates,
            },
            seasonalPricingConfigsForItem,
            newStartDate,
            newEndDate,
            item.quantity,
            billedWindow,
          );

          const priceResult = {
            subtotal: seasonalResultForItem.subtotal,
            originalSubtotal: seasonalResultForItem.originalSubtotal,
            savings: seasonalResultForItem.savings,
            deposit: seasonalResultForItem.deposit,
          };

          // The promotion the line recorded, applied as recorded (slice 11).
          const priced = cataloguePriceWithRecordedPromotion(
            {
              subtotal: priceResult.subtotal,
              breakdown: buildReservationPricingBreakdown({
                pricingKind: product.pricingKind,
                basePrice: parseFloat(product.price),
                deposit: parseFloat(product.deposit || "0"),
                pricingMode: itemPricingMode,
                quantity: item.quantity,
                durationMinutes,
                result: seasonalResultForItem,
              }),
            },
            storedProductLine,
          );
          pricingBreakdown = priced.breakdown;
          promotion = priced.promotion;
          finalUnitPrice = priced.subtotal / Math.max(1, item.quantity);
          totalPrice = priced.subtotal;
        } else {
          // Its product deleted since: only what it stored prices it, or the edit is refused (slice 11).
          const gone = priceProductGoneLine({
            stored: storedProductLine,
            quantity: item.quantity,
            windowChanged: lineMoved,
          });
          if (gone.kind === "refused") return { error: "errors.editProductGonePriceUnknown" };
          finalUnitPrice = gone.unitPrice;
          totalPrice = gone.subtotal;
          pricingBreakdown = gone.breakdown;
          promotion = promotionOf({ pricingBreakdown });
        }
      } else if (item.isManualPrice) {
        pricingBreakdown = {
          basePrice: item.unitPrice,
          effectivePrice: item.unitPrice,
          duration,
          pricingMode: itemPricingMode,
          pricingKind: manualPricingKind,
          discountPercent: null,
          discountAmount: 0,
          tierApplied: null,
          taxRate: null,
          taxAmount: null,
          subtotalExclTax: null,
          subtotalInclTax: null,
          isManualOverride: true,
        };
      }

      if (item.isManualPrice || !item.productId) {
        totalPrice = roundToMinorUnit(totalPrice, lineCurrency);
      }
      const itemDeposit = item.depositPerUnit * item.quantity;
      newDepositAmount += itemDeposit;
      // Quoted as the line is insured: its choice in the form, or, from a
      // client without one, as at creation (a line left out stays out).
      const lineInsurance = lineInsuranceByItem.get(item);
      if (item.productId && lineInsurance?.quoted) {
        insuranceQuoteItems.push({
          productId: item.productId,
          quantity: item.quantity,
        });
      }
      const itemValues = {
        productId: item.productId || null,
        isCustomItem: !item.productId,
        quantity: item.quantity,
        unitPrice: finalUnitPrice.toFixed(2),
        depositPerUnit: item.depositPerUnit.toFixed(2),
        totalPrice: totalPrice.toFixed(2),
        pricingBreakdown,
        ...(lineInsurance?.flag !== undefined ? { tulipInsured: lineInsurance.flag } : {}),
      } satisfies ReservationItemUpdateValues;
      const productSnapshot = {
        name: item.productSnapshot.name,
        description: item.productSnapshot.description || null,
        images: item.productSnapshot.images || [],
      };

      // A line changes what prices the reservation when it is new, or its
      // quantity, deposit or price typed by hand is not the one stored.
      const storedLine = item.id ? existingItemsById.get(item.id) : undefined;
      const typedPrice = Boolean(item.isManualPrice) || !item.productId;
      if (
        !storedLine ||
        // Insured, or taken out of the contract: the insurance is priced again.
        (lineInsurance?.flag !== undefined &&
          isStoredLineInsured(storedLine.tulipInsured, reservation.tulipInsuranceOptIn) !==
            (lineInsurance.flag === true)) ||
        storedLine.quantity !== item.quantity ||
        toCents(storedLine.depositPerUnit) !== toCents(item.depositPerUnit) ||
        (pricingBasisOf(storedLine.pricingBreakdown)?.isManualOverride === true) !==
          Boolean(item.isManualPrice) ||
        (typedPrice && toCents(storedLine.totalPrice) !== toCents(totalPrice))
      ) {
        linesChanged = true;
      }
      // A new line's id is drawn now: its tax figures are merged into its insert under the locks.
      const lineId = item.id ?? nanoid();
      if (addedLine) addedCatalogueLines.set(lineId, addedLine);
      editedLines.push({
        id: lineId,
        pricedFromProductId,
        productId: item.productId || null,
        quantity: item.quantity,
        // An added line enters the tax engine as the checkout gives it a line, as priced.
        subtotal: addedLine ? addedLine.priced.subtotal : Number(totalPrice.toFixed(2)),
        unitPrice: addedLine ? addedLine.priced.unitPrice : Number(finalUnitPrice.toFixed(2)),
        tax: lineTax,
        promotion,
      });
      if (item.id) {
        const existingItem = existingItemsById.get(item.id);
        if (!existingItem) {
          return { error: "errors.invalidData" };
        }
        if (existingItem.productId !== itemValues.productId) {
          return { error: "errors.invalidData" };
        }
        if (hasReservationItemChanges(existingItem, itemValues)) {
          itemWrites.push({
            type: "update",
            id: item.id,
            values: itemValues,
          });
        }
      } else {
        itemWrites.push({
          type: "insert",
          values: {
            id: lineId,
            reservationId,
            ...itemValues,
            productSnapshot,
          },
        });
      }
    }
  } else {
    // Just recalculate existing items with new duration
    for (const item of existingNonInsuranceItems) {
      // A breakdown written only to record facts is read as none, as before (slice 9).
      const pricingBreakdown = pricingBasisOf(item.pricingBreakdown);
      const isManualPrice = pricingBreakdown?.isManualOverride === true;

      let totalPrice: number;
      let finalUnitPrice = parseFloat(item.unitPrice);
      let pricedFromProductId: string | null = null;
      // A line priced from its product keeps its price when the window did not move (slice 11).
      const storedProductLine = !isManualPrice && item.productId ? storedProductLineOf(item) : null;
      const lineMoved = lineWindowChanged(item);
      const productLinePrice = priceEditedProductLine({
        stored: storedProductLine,
        quantity: item.quantity,
        windowChanged: lineMoved,
      });
      let lineTax: EditedLineTax = TAX_OF_TODAY;
      let promotion: AppliedProductPromotion | null = null;

      if (productLinePrice.kind === "kept") {
        totalPrice = productLinePrice.subtotal;
        finalUnitPrice = productLinePrice.unitPrice;
        lineTax = productLinePrice.tax;
        promotion = productLinePrice.promotion;
      } else if (!isManualPrice && item.productId) {
        // Recalculate with tiers
        const product = await db.query.products.findFirst({
          where: eq(products.id, item.productId),
          with: { pricingTiers: true },
        });

        if (product) {
          pricedFromProductId = product.id;
          const effectivePricingMode = toPricingMode(product.pricingMode);
          const billedWindow = billedWindowOf({
            pricingKind: product.pricingKind,
            pricingMode: effectivePricingMode,
            basePeriodMinutes: product.basePeriodMinutes,
          });
          const itemDurationMinutes = billedWindow
            ? billedWindowMinutes(billedWindow)
            : calculateDurationMinutes(newStartDate, newEndDate);
          const tiers: PricingTier[] = (product.pricingTiers || []).map((tier) => ({
            id: tier.id,
            minDuration: tier.minDuration ?? 1,
            discountPercent: parseFloat(tier.discountPercent ?? "0"),
            displayOrder: tier.displayOrder || 0,
          }));
          const rates: Rate[] = (product.pricingTiers || [])
            .filter(
              (tier): tier is typeof tier & { period: number; price: string } =>
                typeof tier.period === "number" &&
                tier.period > 0 &&
                typeof tier.price === "string",
            )
            .map((tier, index) => ({
              id: tier.id,
              period: tier.period,
              price: parseFloat(tier.price),
              displayOrder: tier.displayOrder ?? index,
            }));

          // Fetch seasonal pricings for this product
          const seasonalPricingConfigsForDate = await fetchSeasonalPricingConfigs(product.id);

          const seasonalResultForDate = calculateSeasonalAwarePrice(
            {
              timezone,
              basePrice: parseFloat(product.price),
              basePeriodMinutes: product.basePeriodMinutes ?? null,
              deposit: parseFloat(product.deposit || "0"),
              pricingKind: product.pricingKind,
              pricingMode: effectivePricingMode,
              enforceStrictTiers: product.enforceStrictTiers ?? false,
              durationRounding: store.settings?.durationRounding,
              tiers,
              rates,
            },
            seasonalPricingConfigsForDate,
            newStartDate,
            newEndDate,
            item.quantity,
            billedWindow,
          );

          // The promotion the line recorded, applied as recorded (slice 11).
          const priced = cataloguePriceWithRecordedPromotion(
            {
              subtotal: seasonalResultForDate.subtotal,
              breakdown: buildReservationPricingBreakdown({
                pricingKind: product.pricingKind,
                basePrice: parseFloat(product.price),
                deposit: parseFloat(product.deposit || "0"),
                pricingMode: effectivePricingMode,
                quantity: item.quantity,
                durationMinutes: itemDurationMinutes,
                result: seasonalResultForDate,
              }),
            },
            storedProductLine,
          );
          const newBreakdown = priced.breakdown;
          promotion = priced.promotion;
          finalUnitPrice = priced.subtotal / Math.max(1, item.quantity);
          totalPrice = priced.subtotal;

          const itemValues = {
            productId: item.productId,
            isCustomItem: item.isCustomItem,
            quantity: item.quantity,
            unitPrice: finalUnitPrice.toFixed(2),
            depositPerUnit: item.depositPerUnit,
            totalPrice: totalPrice.toFixed(2),
            pricingBreakdown: newBreakdown,
          } satisfies ReservationItemUpdateValues;
          if (hasReservationItemChanges(item, itemValues)) {
            itemWrites.push({
              type: "update",
              id: item.id,
              values: itemValues,
            });
          }
        } else {
          // Its product deleted since: only what it stored prices it, or the edit is refused (slice 11).
          const gone = priceProductGoneLine({
            stored: storedProductLine,
            quantity: item.quantity,
            windowChanged: lineMoved,
          });
          if (gone.kind === "refused") return { error: "errors.editProductGonePriceUnknown" };
          finalUnitPrice = gone.unitPrice;
          totalPrice = gone.subtotal;
          promotion = promotionOf({ pricingBreakdown: gone.breakdown });
          const itemValues = {
            productId: item.productId,
            isCustomItem: item.isCustomItem,
            quantity: item.quantity,
            unitPrice: gone.unitPrice.toFixed(2),
            depositPerUnit: item.depositPerUnit,
            totalPrice: totalPrice.toFixed(2),
            pricingBreakdown: gone.breakdown,
          } satisfies ReservationItemUpdateValues;
          if (hasReservationItemChanges(item, itemValues)) {
            itemWrites.push({
              type: "update",
              id: item.id,
              values: itemValues,
            });
          }
        }
      } else {
        // Manual overrides on fixed products stay independent of rental dates.
        const fallbackPricingMode = toPricingMode(pricingBreakdown?.pricingMode);
        let manualPricingKind = toPricingKind(pricingBreakdown?.pricingKind);
        let basePeriodMinutes: number | null = null;
        if (item.productId) {
          const manualPriceProduct = await db.query.products.findFirst({
            where: and(eq(products.id, item.productId), eq(products.storeId, store.id)),
            columns: { pricingKind: true, basePeriodMinutes: true },
          });
          manualPricingKind = manualPriceProduct?.pricingKind ?? manualPricingKind;
          basePeriodMinutes = manualPriceProduct?.basePeriodMinutes ?? null;
        }
        const itemDuration = billedPeriods(
          manualPricingKind,
          fallbackPricingMode,
          basePeriodMinutes,
        );
        totalPrice = roundToMinorUnit(finalUnitPrice * itemDuration * item.quantity, lineCurrency);
        const nextPricingBreakdown = pricingBreakdown
          ? {
              ...pricingBreakdown,
              duration: itemDuration,
              pricingMode: fallbackPricingMode,
              pricingKind: manualPricingKind,
            }
          : null;
        const itemValues = {
          productId: item.productId,
          isCustomItem: item.isCustomItem,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          depositPerUnit: item.depositPerUnit,
          totalPrice: totalPrice.toFixed(2),
          pricingBreakdown: nextPricingBreakdown,
        } satisfies ReservationItemUpdateValues;
        if (hasReservationItemChanges(item, itemValues)) {
          itemWrites.push({
            type: "update",
            id: item.id,
            values: itemValues,
          });
        }
      }

      editedLines.push({
        id: item.id,
        pricedFromProductId,
        productId: item.productId,
        quantity: item.quantity,
        subtotal: Number(totalPrice.toFixed(2)),
        unitPrice: Number(finalUnitPrice.toFixed(2)),
        tax: lineTax,
        promotion,
      });
      newDepositAmount += parseFloat(item.depositPerUnit) * item.quantity;
      // A line left out of the contract at creation stays out of its quote.
      if (item.productId && item.tulipInsured !== false) {
        insuranceQuoteItems.push({
          productId: item.productId,
          quantity: item.quantity,
        });
      }
    }
  }

  if (nextTulipInsuranceOptIn && insuranceQuoteItems.length > 0) {
    if (!reservation.customer) {
      tulipWarnings.push({ key: "errors.customerNotFound" });
      if (previousTulipInsuranceAmount) {
        nextTulipInsuranceAmount = previousTulipInsuranceAmount;
      }
    } else {
      try {
        quotedCustomer = insurerCustomerOf(reservation, reservation.customer);
        const quote = await previewTulipQuoteForCheckout({
          storeId: store.id,
          customer: quotedCustomer,
          items: insuranceQuoteItems,
          startDate: newStartDate,
          endDate: newEndDate,
          optIn: true,
        });

        if (
          quote.shouldApply &&
          quote.inclusionEnabled !== true &&
          Number.isFinite(quote.amount) &&
          quote.amount > 0
        ) {
          nextTulipInsuranceAmount = Math.round(quote.amount * 100) / 100;
        }
      } catch (error) {
        console.warn("[tulip] Failed to recalculate insurance quote after reservation edit:", {
          reservationId,
          error,
        });
        tulipWarnings.push({
          key: getErrorKey(error, "errors.tulipQuoteFailed"),
        });
        if (previousTulipInsuranceAmount) {
          nextTulipInsuranceAmount = previousTulipInsuranceAmount;
        }
      }
    }
  }

  if (
    nextTulipInsuranceOptIn &&
    isPeriodReduced &&
    previousTulipInsuranceAmount &&
    (!nextTulipInsuranceAmount || nextTulipInsuranceAmount < previousTulipInsuranceAmount)
  ) {
    nextTulipInsuranceAmount = previousTulipInsuranceAmount;
  }

  // One line carries the premium: the reservation's own, written over, or a new one.
  if (nextTulipInsuranceAmount && nextTulipInsuranceAmount > 0) {
    const [existingInsuranceItemId, ...extraInsuranceItemIds] = insuranceItemIds;

    if (existingInsuranceItemId) {
      insuranceItemWrites.push({
        type: "update",
        id: existingInsuranceItemId,
        values: {
          productId: null,
          isCustomItem: true,
          quantity: 1,
          unitPrice: nextTulipInsuranceAmount.toFixed(2),
          depositPerUnit: "0.00",
          totalPrice: nextTulipInsuranceAmount.toFixed(2),
          pricingBreakdown: null,
        },
      });
    } else {
      insuranceItemWrites.push({
        type: "insert",
        values: {
          id: nanoid(),
          reservationId,
          productId: null,
          isCustomItem: true,
          quantity: 1,
          unitPrice: nextTulipInsuranceAmount.toFixed(2),
          depositPerUnit: "0.00",
          totalPrice: nextTulipInsuranceAmount.toFixed(2),
          pricingBreakdown: null,
          productSnapshot: {
            name: INSURANCE_ITEM_NAME,
            description: INSURANCE_ITEM_NAME,
            images: [],
          },
        },
      });
    }

    if (extraInsuranceItemIds.length > 0) {
      extraInsuranceItemIdsToDelete = extraInsuranceItemIds;
    }
  } else if (insuranceItemIds.length > 0) {
    extraInsuranceItemIdsToDelete = insuranceItemIds;
  }

  // Process delivery changes. The fee is the one set by hand, now or before
  // this edit; else the new delivery's, computed under the locks from the
  // routes measured here and the store's settings read there; else the stored one.
  const storedDelivery = {
    fee: parseFloat(reservation.deliveryFee || "0"),
    isManual: reservation.deliveryFeeManual,
  };
  const typedDeliveryFee =
    typeof data.manualDeliveryFee === "number"
      ? roundToMinorUnit(data.manualDeliveryFee, lineCurrency)
      : null;
  const manualDeliveryFee =
    data.manualDeliveryFee === undefined && storedDelivery.isManual
      ? storedDelivery.fee
      : typedDeliveryFee;
  const hasAddressLeg =
    (data.delivery?.outbound.method ?? reservation.outboundMethod) === "address" ||
    (data.delivery?.return.method ?? reservation.returnMethod) === "address";
  const setsDeliveryFee = data.delivery !== undefined || data.manualDeliveryFee !== undefined;
  const deliveryUpdateFields: ReservationDeliveryUpdateValues = {};
  let outboundDistanceKm: number | null = null;
  let returnDistanceKm: number | null = null;

  if (data.delivery) {
    const deliverySettings = (store.settings as Record<string, unknown> | null)?.delivery as
      | DeliverySettings
      | undefined;
    const isMultiLocationEnabled = Boolean(deliverySettings?.multiLocationEnabled);

    let pickupLocation: Awaited<ReturnType<typeof resolveReservationLocationSnapshot>> | null =
      null;
    let returnLocation: Awaited<ReturnType<typeof resolveReservationLocationSnapshot>> | null =
      null;

    // Outbound leg
    deliveryUpdateFields.outboundMethod = data.delivery.outbound.method;
    if (data.delivery.outbound.method === "address") {
      deliveryUpdateFields.pickupLocationId = null;
      deliveryUpdateFields.pickupLocationSnapshot = null;
      deliveryUpdateFields.deliveryAddress = data.delivery.outbound.address ?? null;
      deliveryUpdateFields.deliveryCity = data.delivery.outbound.city ?? null;
      deliveryUpdateFields.deliveryPostalCode = data.delivery.outbound.postalCode ?? null;
      deliveryUpdateFields.deliveryCountry = data.delivery.outbound.country ?? null;
      deliveryUpdateFields.deliveryLatitude = data.delivery.outbound.latitude?.toFixed(7) ?? null;
      deliveryUpdateFields.deliveryLongitude = data.delivery.outbound.longitude?.toFixed(7) ?? null;
      outboundDistanceKm = await measureLegKm(store, data.delivery.outbound);
    } else {
      try {
        pickupLocation = await resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (data.delivery.outbound.locationId ?? null) : null,
        });
      } catch (error) {
        return { error: getActionErrorKey(error, "errors.locationInvalid") };
      }
      deliveryUpdateFields.pickupLocationId = pickupLocation.locationId;
      deliveryUpdateFields.pickupLocationSnapshot = pickupLocation.snapshot;
      deliveryUpdateFields.deliveryAddress = null;
      deliveryUpdateFields.deliveryCity = null;
      deliveryUpdateFields.deliveryPostalCode = null;
      deliveryUpdateFields.deliveryCountry = null;
      deliveryUpdateFields.deliveryLatitude = null;
      deliveryUpdateFields.deliveryLongitude = null;
    }

    // Return leg
    deliveryUpdateFields.returnMethod = data.delivery.return.method;
    if (data.delivery.return.method === "address") {
      deliveryUpdateFields.returnLocationId = null;
      deliveryUpdateFields.returnLocationSnapshot = null;
      deliveryUpdateFields.returnAddress = data.delivery.return.address ?? null;
      deliveryUpdateFields.returnCity = data.delivery.return.city ?? null;
      deliveryUpdateFields.returnPostalCode = data.delivery.return.postalCode ?? null;
      deliveryUpdateFields.returnCountry = data.delivery.return.country ?? null;
      deliveryUpdateFields.returnLatitude = data.delivery.return.latitude?.toFixed(7) ?? null;
      deliveryUpdateFields.returnLongitude = data.delivery.return.longitude?.toFixed(7) ?? null;
      returnDistanceKm = await measureLegKm(store, data.delivery.return);
    } else {
      try {
        returnLocation = await resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (data.delivery.return.locationId ?? null) : null,
        });
      } catch (error) {
        return { error: getActionErrorKey(error, "errors.locationInvalid") };
      }
      deliveryUpdateFields.returnLocationId = returnLocation.locationId;
      deliveryUpdateFields.returnLocationSnapshot = returnLocation.snapshot;
      deliveryUpdateFields.returnAddress = null;
      deliveryUpdateFields.returnCity = null;
      deliveryUpdateFields.returnPostalCode = null;
      deliveryUpdateFields.returnCountry = null;
      deliveryUpdateFields.returnLatitude = null;
      deliveryUpdateFields.returnLongitude = null;
    }

    deliveryUpdateFields.deliveryDistanceKm = outboundDistanceKm?.toFixed(3) ?? null;
    deliveryUpdateFields.returnDistanceKm = returnDistanceKm?.toFixed(3) ?? null;
    // The routes were measured from the store's position: it is read again under the locks.
    if (hasAddressLeg) {
      routedFromStore = { latitude: store.latitude ?? null, longitude: store.longitude ?? null };
    }

    // Update legacy field for backward compatibility
    deliveryUpdateFields.deliveryOption = hasAddressLeg ? "delivery" : "pickup";
  }

  const existingDiscount = parseFloat(reservation.discountAmount || "0");
  // What prices a reservation (slice 10): its window, its lines (a line added
  // or removed, a quantity, a deposit, a price typed by hand), its delivery
  // legs and the insurance the store asks for; its discount the edit does not
  // change. An edit that changes none of it changes no amount: every monetary
  // column stays as stored, and nothing is recorded again.
  const changesLeg = (fields: ReadonlyArray<(typeof DELIVERY_LEG_FIELDS)[number]>) =>
    data.delivery !== undefined &&
    fields.some(
      (field) =>
        normalizeLegValue(deliveryUpdateFields[field]) !== normalizeLegValue(reservation[field]),
    );
  const deliveryChanged = changesLeg(DELIVERY_LEG_FIELDS);
  // The address legs an edit prices again, checked under the locks.
  const measuredLegs = {
    outboundLeg:
      data.delivery?.outbound.method === "address"
        ? {
            distanceKm: outboundDistanceKm,
            moved: changesLeg(["outboundMethod", "deliveryLatitude", "deliveryLongitude"]),
          }
        : null,
    returnLeg:
      data.delivery?.return.method === "address"
        ? {
            distanceKm: returnDistanceKm,
            moved: changesLeg(["returnMethod", "returnLatitude", "returnLongitude"]),
          }
        : null,
  };
  const pricingChanged =
    billingWindowChanged ||
    linesChanged ||
    deliveryChanged ||
    // An old row may hold no opt-in at all: none asked.
    requestedTulipInsuranceOptIn !== Boolean(reservation.tulipInsuranceOptIn);
  if (!pricingChanged) {
    itemWrites.length = 0;
    insuranceItemWrites.length = 0;
    extraInsuranceItemIdsToDelete = [];
    for (const field of Object.keys(deliveryUpdateFields)) {
      delete deliveryUpdateFields[field as keyof ReservationDeliveryUpdateValues];
    }
  }
  // Back to the rates with no legs sent (the store shows no delivery to
  // choose any more): they price the routes the reservation keeps.
  const pricesStoredRoutes = data.manualDeliveryFee === null && !data.delivery;
  if (pricesStoredRoutes) {
    ({ outboundKm: outboundDistanceKm, returnKm: returnDistanceKm } =
      storedDistancesOf(reservation));
  }
  // What the insurer's quote and the routes were computed from, outside the
  // transaction: compared again under the locks.
  const outsideBasis = JSON.stringify({ quotedCustomer, routedFromStore });
  const blockingStatuses = getBlockingReservationStatuses(
    store.settings?.pendingBlocksAvailability ?? true,
  );
  const turnoverBufferMinutes = store.settings?.turnoverBufferMinutes ?? 0;
  const overrideTurnoverBuffer = data.overrideTurnoverBuffer ?? false;
  const session = await auth();
  const actorUserId = session?.user?.id ?? null;
  // What every figure above was computed from, compared again under the locks.
  const editBasis = fingerprintReservationEdit(reservation, reservation.items);
  // The products of the existing and submitted lines, locked before the reservation.
  const editedProductIds = [
    ...new Set(
      [...reservation.items, ...(data.items ?? [])].flatMap((item) =>
        item.productId ? [item.productId] : [],
      ),
    ),
  ];

  const edited = {
    store,
    reservation,
    data,
    period: { startDate: newStartDate, endDate: newEndDate },
    previousTotal: previousState.totalAmount,
    validationWarnings,
    tulipWarnings,
  };
  // The delivery fee alone changes: set as the API and agents set it, every
  // line, the insurance, the discount and the deposit as stored.
  if (!pricingChanged && data.manualDeliveryFee !== undefined) {
    const written = await setDeliveryFeeAlone({
      store,
      reservationId,
      userId: actorUserId,
      amount: typedDeliveryFee,
      expected: {
        editToken: data.loadedEditToken,
        total: data.expectedTotal,
      },
    });
    return "error" in written
      ? written
      : finishReservationEdit({ ...edited, tulipWarnings: null }, written);
  }

  // The transaction holds no outside effect, so a lost deadlock runs it again.
  const transactionResult = await retryTransactionOnDeadlock(() =>
    db.transaction(
      async (tx) => {
        // Lock order (DL-12): the store's row for share (an image delete
        // holds it while it checks the photos records use), the products, the
        // reservation, then its units.
        await shareStoreRow(tx, store.id);
        const lockedProductsById = await lockReservationProducts(tx, store.id, editedProductIds);

        const [lockedReservation] = await tx
          .select({
            id: reservations.id,
            status: reservations.status,
            startDate: reservations.startDate,
            endDate: reservations.endDate,
            pickupDayUnbilled: reservations.pickupDayUnbilled,
            pricingTimezone: reservations.pricingTimezone,
            subtotalAmount: reservations.subtotalAmount,
            depositAmount: reservations.depositAmount,
            totalAmount: reservations.totalAmount,
            deliveryFee: reservations.deliveryFee,
            deliveryFeeManual: reservations.deliveryFeeManual,
            discountAmount: reservations.discountAmount,
            promoCodeId: reservations.promoCodeId,
            promoCodeSnapshot: reservations.promoCodeSnapshot,
            tulipInsuranceOptIn: reservations.tulipInsuranceOptIn,
            tulipInsuranceAmount: reservations.tulipInsuranceAmount,
            outboundMethod: reservations.outboundMethod,
            pickupLocationId: reservations.pickupLocationId,
            deliveryOption: reservations.deliveryOption,
            deliveryAddress: reservations.deliveryAddress,
            deliveryCity: reservations.deliveryCity,
            deliveryPostalCode: reservations.deliveryPostalCode,
            deliveryCountry: reservations.deliveryCountry,
            deliveryLatitude: reservations.deliveryLatitude,
            deliveryLongitude: reservations.deliveryLongitude,
            returnMethod: reservations.returnMethod,
            returnLocationId: reservations.returnLocationId,
            returnAddress: reservations.returnAddress,
            returnCity: reservations.returnCity,
            returnPostalCode: reservations.returnPostalCode,
            returnCountry: reservations.returnCountry,
            returnLatitude: reservations.returnLatitude,
            returnLongitude: reservations.returnLongitude,
            customerId: reservations.customerId,
            billingSnapshot: reservations.billingSnapshot,
            taxDisplayMode: reservations.taxDisplayMode,
            taxRate: reservations.taxRate,
            taxAmount: reservations.taxAmount,
          })
          .from(reservations)
          .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)))
          .for("update");

        if (!lockedReservation) {
          return { error: "errors.reservationNotFound" };
        }
        // A completion or a cancellation that landed since the read: refused
        // as such, before the fingerprint would only say "changed".
        if (!isReservationEditable(lockedReservation.status)) {
          return { error: "errors.reservationStatusChanged" };
        }

        const lockedItems = await tx
          .select({
            id: reservationItems.id,
            productId: reservationItems.productId,
            quantity: reservationItems.quantity,
            unitPrice: reservationItems.unitPrice,
            totalPrice: reservationItems.totalPrice,
            depositPerUnit: reservationItems.depositPerUnit,
            pricingBreakdown: reservationItems.pricingBreakdown,
            combinationKey: reservationItems.combinationKey,
            selectedAttributes: reservationItems.selectedAttributes,
            taxExempt: reservationItems.taxExempt,
          })
          .from(reservationItems)
          .where(eq(reservationItems.reservationId, reservationId));

        // Another write landed between the read and the locks: the totals and
        // the item writes computed above no longer describe this reservation.
        // A line added meanwhile is caught here too, before its product would
        // have to be locked after the reservation.
        if (fingerprintReservationEdit(lockedReservation, lockedItems) !== editBasis) {
          return { error: "errors.reservationChangedMeanwhile" };
        }
        // The form edits the reservation it loaded, or nothing: another save
        // since its read (another tab, the API, an extension) would be
        // overwritten by the lines and the window it sends.
        if (
          data.loadedEditToken !== undefined &&
          reservationEditToken(lockedReservation, lockedItems) !== data.loadedEditToken
        ) {
          return { error: "errors.reservationChangedMeanwhile" };
        }
        // What a preparation covered before the edit: a change clears the mark.
        const preparedBefore = await readMarkedPreparation(tx, store.id, reservationId);
        // Every address leg the edit saves has its place: without it the leg
        // has no distance and would be saved free, changed or not.
        if (data.delivery && lacksChosenPlace(data.delivery.outbound)) {
          return { error: "errors.deliveryAddressNotChosen" };
        }
        if (data.delivery && lacksChosenPlace(data.delivery.return)) {
          return { error: "errors.returnAddressNotChosen" };
        }
        // The products' delivery modes, as their locks read them, allow the
        // legs the reservation keeps once the edit changes its legs or its
        // products, with or without a delivery section: a reservation keeps
        // the legs it was booked with until then.
        const bookedProductIds = lockedItems.flatMap((item) =>
          item.productId ? [item.productId] : [],
        );
        const productIds =
          data.items && data.items.length > 0
            ? data.items.flatMap((item) => (item.productId ? [item.productId] : []))
            : bookedProductIds;
        const bookedLegs = {
          outbound: { method: toLegMethod(lockedReservation.outboundMethod) },
          return: { method: toLegMethod(lockedReservation.returnMethod) },
        };
        const legs = data.delivery ?? bookedLegs;
        const booked = new Set(bookedProductIds);
        const edited = new Set(productIds);
        const isDeliveryChanged =
          legs.outbound.method !== bookedLegs.outbound.method ||
          legs.return.method !== bookedLegs.return.method ||
          booked.size !== edited.size ||
          [...edited].some((productId) => !booked.has(productId));
        if (isDeliveryChanged) {
          const policy = checkDeliveryPolicy({
            availability: getDeliveryAvailability(store.settings?.delivery, store),
            products: [...edited].flatMap((productId) => {
              const product = lockedProductsById.get(productId);
              return product ? [product] : [];
            }),
            delivery: legs,
          });
          if (!policy.ok) {
            return { error: deliveryRefusalKey(policy) };
          }
        }

        for (const itemWrite of itemWrites) {
          if (itemWrite.type !== "insert" || !itemWrite.values.productId) continue;
          const product = lockedProductsById.get(itemWrite.values.productId);
          if (!product) {
            return { error: "errors.productNotFound" };
          }
          // A new line's snapshot keeps only photos its product holds now:
          // one it dropped since the form was read may be deleted already.
          const { productSnapshot } = itemWrite.values;
          itemWrite.values.productSnapshot = {
            ...productSnapshot,
            images: productSnapshot.images.filter((url) => product.images?.includes(url)),
          };
        }

        // The insurer's quote and the routes were taken outside: what they were
        // computed from must still hold (the renter, the store's position).
        const [lockedStore] = await tx
          .select({
            latitude: stores.latitude,
            longitude: stores.longitude,
            settings: stores.settings,
          })
          .from(stores)
          .where(eq(stores.id, store.id));
        const [lockedCustomer] =
          quotedCustomer && lockedReservation.customerId
            ? await tx
                .select()
                .from(customers)
                .where(eq(customers.id, lockedReservation.customerId))
            : [];
        const insideBasis = JSON.stringify({
          quotedCustomer:
            quotedCustomer && lockedCustomer
              ? insurerCustomerOf(lockedReservation, lockedCustomer)
              : null,
          routedFromStore: routedFromStore && {
            latitude: lockedStore?.latitude ?? null,
            longitude: lockedStore?.longitude ?? null,
          },
        });
        if (insideBasis !== outsideBasis) {
          return { error: "errors.reservationChangedMeanwhile" };
        }
        // An edit that changes no price keeps the delivery's fee and distances as stored.
        const refusedDistance = pricingChanged
          ? refuseDeliveryDistances({
              ...measuredLegs,
              settings: lockedStore?.settings?.delivery,
            })
          : null;
        if (refusedDistance) return refusedDistance;
        const unpricedLeg =
          pricingChanged && pricesStoredRoutes
            ? unpricedLegOf(
                reservation,
                lockedStore?.settings?.delivery,
                freeDeliverySubtotal(editedLines),
              )
            : null;
        if (unpricedLeg) {
          return {
            error:
              unpricedLeg === "outbound"
                ? "errors.deliveryAddressNotChosen"
                : "errors.returnAddressNotChosen",
          };
        }

        // The totals: the tax engine over the lines, under the locks (M1),
        // when the edit changes what prices the reservation.
        const taxExemptById = new Map(lockedItems.map((item) => [item.id, item.taxExempt]));
        const recordedMode = recordedTaxDisplayMode(lockedReservation);
        const priceEditedReservation = async () => {
          const lockedSettings = lockedStore?.settings ?? null;
          const pricing = await priceReservationEdit(tx, {
            storeId: store.id,
            settings: lockedSettings,
            window: { start: newStartDate, end: newEndDate },
            timezone,
            pickupDayUnbilled,
            lines: editedLines.map((line) => ({
              ...line,
              taxExempt: taxExemptById.get(line.id) ?? null,
            })),
            insuranceAmount: nextTulipInsuranceAmount ?? 0,
            discountAmount: existingDiscount,
            isPromoCodeDiscount: isPromoCodeDiscount(lockedReservation),
            totalDeposit: newDepositAmount,
            deliveryFee: setsDeliveryFee
              ? (rentalSubtotal) =>
                  resolveDeliveryFee({
                    hasAddressLeg,
                    manualFee: manualDeliveryFee,
                    automaticFee: () =>
                      automaticDeliveryFee(
                        { outboundKm: outboundDistanceKm, returnKm: returnDistanceKm },
                        lockedSettings?.delivery,
                        rentalSubtotal,
                      ),
                  }).fee
              : storedDelivery.fee,
            recordedTaxDisplayMode: recordedMode === NOT_RECORDED ? null : recordedMode,
            recordedTaxRate:
              lockedReservation.taxRate === null ? null : Number(lockedReservation.taxRate),
            currency: reservationCurrency(reservation.currency, store.settings),
          });
          // A product's prices changed while the store was editing.
          if (!pricing.ok) return { kind: "changed_meanwhile" } as const;
          // Each line's tax figures go with its write, or alone when the line is not rewritten.
          const writesById = new Map(
            itemWrites.map((write) => [
              write.type === "insert" ? write.values.id : write.id,
              write,
            ]),
          );
          const taxOnlyWrites: Array<{ id: string; values: ReservationItemTaxValues }> = [];
          for (const [index, line] of editedLines.entries()) {
            const values = reservationItemTaxValues(pricing.lines[index]!);
            const write = writesById.get(line.id);
            const added = addedCatalogueLines.get(line.id);
            if (write && added) {
              // As every creator stores it; the deposit as the store set it in the form.
              Object.assign(write.values, {
                ...catalogueLineValues(added.catalogue, added.priced, pricing.lines[index]!),
                depositPerUnit: write.values.depositPerUnit,
              });
            } else if (write) Object.assign(write.values, values);
            else taxOnlyWrites.push({ id: line.id, values });
          }
          for (const insuranceItemWrite of insuranceItemWrites) {
            Object.assign(
              insuranceItemWrite.values,
              reservationItemTaxValues({ ...pricing.insurance, taxExempt: true }),
            );
          }
          if (setsDeliveryFee) {
            deliveryUpdateFields.deliveryFee = pricing.deliveryFee.toFixed(2);
            deliveryUpdateFields.deliveryFeeManual = hasAddressLeg && manualDeliveryFee !== null;
          }
          // The rates that priced these routes are this unit's.
          if (data.delivery || data.manualDeliveryFee === null) {
            deliveryUpdateFields.deliveryDistanceUnit = getDistanceUnit(lockedSettings?.delivery);
          }
          return { kind: "priced", ...pricing, taxOnlyWrites } as const;
        };
        const priced = pricingChanged
          ? await priceEditedReservation()
          : ({ kind: "unchanged" } as const);
        if (priced.kind === "changed_meanwhile") {
          return { error: "errors.reservationChangedMeanwhile" };
        }
        const taxOnlyWrites = priced.kind === "priced" ? priced.taxOnlyWrites : [];
        const newTotalAmount =
          priced.kind === "priced" ? priced.totals.total : previousState.totalAmount;
        const difference = Math.round((newTotalAmount - previousState.totalAmount) * 100) / 100;
        // The tax now comes on top of a total that carried none, when three
        // facts hold at once: the row recorded no display mode (the tax
        // engine never totalled it, whatever its tax columns hold); its
        // stored total carried no tax (it is its subtotal, plus delivery,
        // less the discount, to the minor unit); and the engine added tax on
        // top (its tax above zero in a store that prices before tax).
        const perUnit = minorUnitsPerUnit(
          reservationCurrency(reservation.currency, store.settings),
        );
        const amount = (value: string | null) => Number(value ?? 0);
        // The sum rounded once, as a writer that stored it rounded it.
        const storedTotalCarriedNoTax =
          Math.round(amount(lockedReservation.totalAmount) * perUnit) ===
          Math.round(
            (amount(lockedReservation.subtotalAmount) +
              amount(lockedReservation.deliveryFee) -
              amount(lockedReservation.discountAmount)) *
              perUnit,
          );
        // On a row that recorded its mode, a line kept at its stored price
        // that recorded no rate (taxes were off when it was priced) has no
        // tax fact to keep: it is taxed by today's settings (slice 11), and
        // when that puts tax on top of it the store is told the same way.
        const keptLineTaxed =
          priced.kind === "priced" &&
          recordedMode !== NOT_RECORDED &&
          editedLines.some(
            (line, index) =>
              line.tax.kind === "not_recorded" && (priced.lines[index]?.taxAmount ?? 0) > 0,
          );
        // What the person confirmed is what is written (slice 11): a line the
        // edit keeps enters at the price read under the locks, which another
        // edit may have changed since the form read it. The total the form
        // showed is compared to the minor unit with the total about to be
        // written; a difference refuses the edit, and the form reads the
        // reservation again.
        if (
          priced.kind === "priced" &&
          data.expectedTotal !== undefined &&
          Math.round(newTotalAmount * perUnit) !== Math.round(data.expectedTotal * perUnit)
        ) {
          return { error: "errors.reservationChangedMeanwhile" };
        }
        const taxAdded =
          priced.kind === "priced" &&
          priced.totals.taxEnabled &&
          priced.totals.displayMode === "exclusive" &&
          (priced.totals.taxAmount ?? 0) > 0 &&
          ((recordedMode === NOT_RECORDED && storedTotalCarriedNoTax) || keptLineTaxed);

        await tx
          .select({ id: productUnits.id })
          .from(productUnits)
          .innerJoin(reservationItemUnits, eq(productUnits.id, reservationItemUnits.productUnitId))
          .innerJoin(
            reservationItems,
            eq(reservationItemUnits.reservationItemId, reservationItems.id),
          )
          .where(eq(reservationItems.reservationId, reservationId))
          .orderBy(productUnits.id)
          .for("update");

        const currentAssignments = await tx
          .select({
            reservationItemId: reservationItemUnits.reservationItemId,
            productUnitId: reservationItemUnits.productUnitId,
            identifierSnapshot: reservationItemUnits.identifierSnapshot,
            unitId: productUnits.id,
            identifier: productUnits.identifier,
          })
          .from(reservationItemUnits)
          .innerJoin(
            reservationItems,
            eq(reservationItemUnits.reservationItemId, reservationItems.id),
          )
          .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
          .leftJoin(productUnits, eq(reservationItemUnits.productUnitId, productUnits.id))
          .where(
            and(
              eq(reservationItems.reservationId, reservationId),
              eq(reservations.storeId, store.id),
            ),
          );

        const assignedCountByItemId = new Map<string, number>();
        for (const assignment of currentAssignments) {
          assignedCountByItemId.set(
            assignment.reservationItemId,
            (assignedCountByItemId.get(assignment.reservationItemId) ?? 0) + 1,
          );
        }

        if (data.items && data.items.length > 0) {
          for (const item of data.items) {
            if (!item.id) continue;

            const assignedCount = assignedCountByItemId.get(item.id) ?? 0;
            if (item.quantity < assignedCount) {
              return {
                error: "errors.tooManyAssignedUnits",
                reservationItemId: item.id,
                assignedCount,
              };
            }
          }
        }

        const itemIdsToDelete = [...removedReservationItemIds, ...extraInsuranceItemIdsToDelete];
        const itemIdsToDeleteSet = new Set(itemIdsToDelete);

        // What came back before the rest (S7): a line keeps its standing
        // returns, so it is not removed and keeps at least the units still
        // assigned to it and what came back in bulk beside them.
        const returnsByItemId = await readStandingReturns(
          tx,
          lockedItems.map((item) => item.id),
        );
        for (const reservationItemId of returnsByItemId.keys()) {
          if (itemIdsToDeleteSet.has(reservationItemId)) {
            return { error: "errors.partialReturn.lineHasReturns", reservationItemId };
          }
        }
        for (const item of data.items ?? []) {
          const returns = item.id ? returnsByItemId.get(item.id) : undefined;
          if (!item.id || !returns) continue;
          const assignedUnitCount = currentAssignments.filter(
            (assignment) => assignment.reservationItemId === item.id && assignment.productUnitId,
          ).length;
          if (item.quantity < assignedUnitCount + returnedInBulkOf(returns)) {
            return {
              error: "errors.partialReturn.quantityBelowReturned",
              reservationItemId: item.id,
            };
          }
        }
        const returnedUnitKeys = new Set(
          [...returnsByItemId].flatMap(([reservationItemId, returns]) =>
            [...returnedUnitIdsOf(returns)].map((unitId) => `${reservationItemId}:${unitId}`),
          ),
        );

        const assignmentsToRemove = currentAssignments.filter((assignment) =>
          itemIdsToDeleteSet.has(assignment.reservationItemId),
        );
        const assignmentsToKeep = currentAssignments.filter(
          (assignment) => !itemIdsToDeleteSet.has(assignment.reservationItemId),
        );
        // A unit that came back holds nothing over the new dates: it is not checked again.
        const unitsStillOut = assignmentsToKeep.filter(
          (assignment) =>
            !returnedUnitKeys.has(`${assignment.reservationItemId}:${assignment.productUnitId}`),
        );

        if (dateChanged && unitsStillOut.some((assignment) => assignment.productUnitId)) {
          const assignedUnitIds = [
            ...new Set(
              unitsStillOut.flatMap((assignment) =>
                assignment.productUnitId ? [assignment.productUnitId] : [],
              ),
            ),
          ].sort((a, b) => a.localeCompare(b, "en"));

          const lockedUnits = await tx
            .select({
              id: productUnits.id,
              identifier: productUnits.identifier,
            })
            .from(productUnits)
            .where(inArray(productUnits.id, assignedUnitIds))
            .orderBy(productUnits.id)
            .for("update");
          const unitIdentifierById = new Map(lockedUnits.map((unit) => [unit.id, unit.identifier]));
          for (const assignment of unitsStillOut) {
            if (!assignment.productUnitId) {
              continue;
            }

            if (!unitIdentifierById.has(assignment.productUnitId)) {
              unitIdentifierById.set(assignment.productUnitId, assignment.identifierSnapshot);
            }
          }

          const rentableUnits = await tx
            .select({ id: productUnits.id })
            .from(productUnits)
            .where(
              and(
                inArray(productUnits.id, assignedUnitIds),
                buildUnitRentableDuringPredicate(tx, newStartDate, newEndDate),
              ),
            );
          const rentableUnitIds = new Set(rentableUnits.map((unit) => unit.id));
          const hardConflictKeys = new Set<string>();
          const hardConflicts: UpdateReservationConflict[] = [];
          const pushHardConflict = (assignment: (typeof unitsStillOut)[number]) => {
            if (!assignment.productUnitId) {
              return;
            }

            const key = `${assignment.reservationItemId}:${assignment.productUnitId}`;
            if (hardConflictKeys.has(key)) return;
            hardConflictKeys.add(key);
            hardConflicts.push({
              reservationItemId: assignment.reservationItemId,
              unitId: assignment.productUnitId,
              identifier:
                unitIdentifierById.get(assignment.productUnitId) ||
                assignment.identifierSnapshot ||
                assignment.productUnitId,
            });
          };

          for (const assignment of unitsStillOut) {
            if (!assignment.productUnitId) {
              continue;
            }

            if (!rentableUnitIds.has(assignment.productUnitId)) {
              pushHardConflict(assignment);
            }
          }

          const assignmentsByItemId = new Map<string, typeof unitsStillOut>();
          for (const assignment of unitsStillOut) {
            assignmentsByItemId.set(assignment.reservationItemId, [
              ...(assignmentsByItemId.get(assignment.reservationItemId) ?? []),
              assignment,
            ]);
          }

          const bufferUnitIds = new Set<string>();
          for (const [reservationItemId, itemAssignments] of assignmentsByItemId) {
            const busyUnitIds = await findBusyUnitIds(tx, {
              unitIds: itemAssignments.flatMap((assignment) =>
                assignment.productUnitId ? [assignment.productUnitId] : [],
              ),
              start: newStartDate,
              end: newEndDate,
              blockingStatuses,
              turnoverBufferMinutes,
              excludeReservationItemId: reservationItemId,
            });

            for (const assignment of itemAssignments) {
              if (!assignment.productUnitId) {
                continue;
              }

              const reason = busyUnitIds.get(assignment.productUnitId);
              if (reason === "overlap") {
                pushHardConflict(assignment);
              } else if (reason === "buffer") {
                bufferUnitIds.add(assignment.productUnitId);
              }
            }
          }

          if (hardConflicts.length > 0) {
            return {
              error: "errors.assignedUnitsConflict",
              conflicts: hardConflicts,
            };
          }

          if (!overrideTurnoverBuffer && bufferUnitIds.size > 0) {
            return {
              error: "errors.turnoverBufferConflict",
              bufferConflict: true,
              failedUnitIds: [...bufferUnitIds],
            };
          }
        }

        // The lines as the edit leaves them, with the units they keep.
        const assignedUnitIdsByItemId = new Map<string, string[]>();
        for (const assignment of assignmentsToKeep) {
          if (!assignment.productUnitId) continue;
          assignedUnitIdsByItemId.set(assignment.reservationItemId, [
            ...(assignedUnitIdsByItemId.get(assignment.reservationItemId) ?? []),
            assignment.productUnitId,
          ]);
        }
        const quantityByUpdatedItemId = new Map<string, number>();
        for (const itemWrite of itemWrites) {
          if (itemWrite.type === "update") {
            quantityByUpdatedItemId.set(itemWrite.id, itemWrite.values.quantity);
          }
        }
        // What a line still has out: an ongoing reservation's edit asks the
        // stock only for that, never for what came back (S7).
        const stillOut = (item: { id: string; quantity: number }) =>
          outstandingOf({
            quantity: item.quantity,
            assignedUnits: (assignedUnitIdsByItemId.get(item.id) ?? []).map((productUnitId) => ({
              productUnitId,
            })),
            returns: returnsByItemId.get(item.id) ?? [],
          });
        const finalLines = [
          ...lockedItems.flatMap((item) => {
            if (!item.productId || itemIdsToDeleteSet.has(item.id)) return [];
            const outstanding = stillOut({
              id: item.id,
              quantity: quantityByUpdatedItemId.get(item.id) ?? item.quantity,
            });
            return [
              {
                productId: item.productId,
                quantity: outstanding.quantity,
                selectedAttributes: item.selectedAttributes ?? undefined,
                combinationKey: item.combinationKey,
                assignedUnitIds: outstanding.assignedUnits.flatMap((unit) =>
                  unit.productUnitId ? [unit.productUnitId] : [],
                ),
                // A booked line with no exact combination is served by any
                // unit that matches what it chose (resolveUnitAssignmentScope):
                // the units it holds count on their own combinations.
                pooled: item.combinationKey === null,
              },
            ];
          }),
          // A line the edit adds chooses no combination: any unit serves it.
          ...itemWrites.flatMap((itemWrite) =>
            itemWrite.type === "insert" && itemWrite.values.productId
              ? [
                  {
                    productId: itemWrite.values.productId,
                    quantity: itemWrite.values.quantity,
                    pooled: true,
                  },
                ]
              : [],
          ),
        ];

        // A reservation that holds stock is checked whenever the edit moves
        // what it asks for, before anything is written. Stock short on a
        // product the edit asks more of refuses the edit, unless the caller
        // books over it; either way the activity row keeps the verdict.
        const demand = compareReservationDemand(
          {
            start: lockedReservation.startDate,
            end: lockedReservation.endDate,
            lines: lockedItems.map((item) => ({ ...item, quantity: stillOut(item).quantity })),
          },
          { start: newStartDate, end: newEndDate, lines: finalLines },
          (productId) => lockedProductsById.get(productId)?.bookingAttributeAxes,
        );
        const holdsStock = blockingStatuses.some((status) => status === lockedReservation.status);
        let capacityVerdict: ReturnType<typeof stockVerdictMetadata> | null = null;
        if (holdsStock && demand.changed) {
          const checkStock = (bufferMinutes: number) =>
            reserveInventory({
              tx,
              storeId: store.id,
              lockedProductsById,
              // A line whose product was deleted since has no stock to check.
              lines: finalLines.filter((line) => lockedProductsById.has(line.productId)),
              window: { start: newStartDate, end: newEndDate },
              blockingStatuses,
              turnoverBufferMinutes: bufferMinutes,
              excludeReservationId: reservationId,
              // Consumable stock is reconciled below; like a booking the team
              // creates, an edit does not ask for the required accessories.
              skipConsumableCheck: true,
              skipRequiredAccessoryCheck: true,
              onShortfall: "collect",
            });
          const inventory = await checkStock(overrideTurnoverBuffer ? 0 : turnoverBufferMinutes);
          if (!inventory.ok) {
            return { error: inventory.error };
          }
          if (
            !data.allowOverbooking &&
            inventory.shortfalls.some((shortfall) =>
              demand.raisedProductIds.has(shortfall.productId),
            )
          ) {
            return { error: "errors.insufficientCapacity", shortfalls: inventory.shortfalls };
          }
          // The verdict, told apart: only what the stock itself lacks is an
          // overbooking. A line short only with the buffer is recorded when a
          // flag let it through, on a product the edit asks more of; one the
          // edit did not raise needed no flag and records nothing. The other
          // run is made only when the first was short, or, sent with
          // `overrideTurnoverBuffer`, to trace what it passed.
          const split = await splitShortfallsByTurnoverBuffer(
            checkStock,
            turnoverBufferMinutes,
            { withBuffer: !overrideTurnoverBuffer, check: inventory },
            demand.raisedProductIds.size > 0,
          );
          if (!split.ok) {
            return { error: split.error };
          }
          capacityVerdict = stockVerdictMetadata(
            split.capacity.map((line) => line.shortfall),
            split.bufferOnly.flatMap((line) =>
              demand.raisedProductIds.has(line.shortfall.productId) ? [line.shortfall] : [],
            ),
            turnoverBufferMinutes,
          );
        }

        const unitEvents: Array<typeof productUnitEvents.$inferInsert> = assignmentsToRemove.map(
          (assignment) => ({
            id: nanoid(),
            productUnitId: assignment.productUnitId,
            identifierSnapshot: assignment.identifier || assignment.identifierSnapshot,
            storeId: store.id,
            type: "unassigned",
            actorUserId,
            payload: {
              reservationId,
              reservationItemId: assignment.reservationItemId,
              reason: "reservation_item_removed",
            },
          }),
        );

        if (assignmentsToRemove.length > 0) {
          await tx
            .delete(reservationItemUnits)
            .where(
              inArray(reservationItemUnits.reservationItemId, [
                ...new Set(assignmentsToRemove.map((item) => item.reservationItemId)),
              ]),
            );
        }

        if (unitEvents.length > 0) {
          await tx.insert(productUnitEvents).values(unitEvents);
        }

        for (const itemWrite of itemWrites) {
          if (itemWrite.type === "insert") {
            await tx.insert(reservationItems).values(itemWrite.values);
          } else {
            await tx
              .update(reservationItems)
              .set(itemWrite.values)
              .where(eq(reservationItems.id, itemWrite.id));
            // Fewer units leave fewer people to equip: their details go too, or
            // raising the quantity again would bring them back.
            await tx
              .delete(reservationItemDetails)
              .where(
                and(
                  eq(reservationItemDetails.reservationItemId, itemWrite.id),
                  gte(reservationItemDetails.unitIndex, itemWrite.values.quantity),
                ),
              );
          }
        }

        for (const taxOnlyWrite of taxOnlyWrites) {
          await tx
            .update(reservationItems)
            .set(taxOnlyWrite.values)
            .where(eq(reservationItems.id, taxOnlyWrite.id));
        }

        for (const insuranceItemWrite of insuranceItemWrites) {
          if (insuranceItemWrite.type === "insert") {
            await tx.insert(reservationItems).values(insuranceItemWrite.values);
          } else {
            await tx
              .update(reservationItems)
              .set(insuranceItemWrite.values)
              .where(eq(reservationItems.id, insuranceItemWrite.id));
          }
        }

        if (itemIdsToDelete.length > 0) {
          await tx
            .update(reservationItems)
            .set({ quantity: 0 })
            .where(
              and(
                eq(reservationItems.reservationId, reservationId),
                inArray(reservationItems.id, itemIdsToDelete),
              ),
            );
        }

        if (reservationStatusConsumesStock(lockedReservation.status)) {
          await reconcileReservationStock(tx, reservationId, store.id);
        }

        if (itemIdsToDelete.length > 0) {
          await tx
            .delete(reservationItems)
            .where(
              and(
                eq(reservationItems.reservationId, reservationId),
                inArray(reservationItems.id, itemIdsToDelete),
              ),
            );
        }

        const repriced = priced.kind === "priced" ? priced : null;
        await tx
          .update(reservations)
          .set({
            startDate: newStartDate,
            endDate: newEndDate,
            pickupDayUnbilled,
            pricingTimezone: timezone,
            // An edit that does not reprice writes no monetary column: each key
            // is undefined then, which Drizzle leaves out. A repriced edit
            // writes null where the engine clears a column.
            subtotalAmount: repriced ? repriced.totals.subtotal.toFixed(2) : undefined,
            depositAmount: repriced ? newDepositAmount.toFixed(2) : undefined,
            totalAmount: repriced ? newTotalAmount.toFixed(2) : undefined,
            subtotalExclTax: repriced
              ? (repriced.totals.subtotalExclTax?.toFixed(2) ?? null)
              : undefined,
            taxAmount: repriced ? (repriced.totals.taxAmount?.toFixed(2) ?? null) : undefined,
            taxRate: repriced ? (repriced.totals.taxRate?.toFixed(2) ?? null) : undefined,
            taxDisplayMode: repriced ? repriced.taxDisplayMode : undefined,
            tulipInsuranceOptIn: repriced ? nextTulipInsuranceOptIn : undefined,
            tulipInsuranceAmount: repriced
              ? nextTulipInsuranceAmount && nextTulipInsuranceAmount > 0
                ? nextTulipInsuranceAmount.toFixed(2)
                : null
              : undefined,
            ...deliveryUpdateFields,
            updatedAt: new Date(),
            // The inbox dates a late pickup or return from its last schedule change.
            scheduleChangedAt: dateChanged ? new Date() : undefined,
          })
          .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)));
        // Dates, totals, items, insurance and delivery are in the billing snapshot.
        await markReservation(tx, { id: reservationId, storeId: store.id });

        await validateReservationContract(tx, reservationId, store.id, "confirmation");
        await resolveDateChangeRequests(
          tx,
          reservationId,
          newStartDate,
          newEndDate,
          lockedReservation.status,
        );

        // The delivery fee, when the edit moved it or who sets it.
        const deliveryFee =
          priced.kind === "priced" && setsDeliveryFee
            ? deliveryFeeHistoryOf(storedDelivery, {
                fee: priced.deliveryFee,
                isManual: hasAddressLeg && manualDeliveryFee !== null,
                hasAddressLeg,
              })
            : null;
        // Written with the edit: its history, and its capacity verdict for the inbox.
        await tx.insert(reservationActivity).values({
          id: nanoid(),
          reservationId,
          userId: actorUserId,
          activityType: "modified",
          metadata: {
            previous: {
              startDate: previousState.startDate,
              endDate: previousState.endDate,
              pickupDayUnbilled: reservation.pickupDayUnbilled,
              subtotalAmount: previousState.subtotalAmount,
              depositAmount: previousState.depositAmount,
            },
            updated: {
              startDate: newStartDate,
              endDate: newEndDate,
              pickupDayUnbilled,
              subtotalAmount:
                priced.kind === "priced" ? priced.totals.subtotal : previousState.subtotalAmount,
              depositAmount:
                priced.kind === "priced" ? newDepositAmount : previousState.depositAmount,
            },
            difference,
            ...(deliveryFee && { deliveryFee }),
            ...capacityVerdict,
            ...(validationWarnings.length > 0 && {
              validationWarnings,
              validationWarningsCount: validationWarnings.length,
            }),
          },
          createdAt: capacityVerdict ? await nextCapacityVerdictDate(tx, reservationId) : undefined,
        });
        await clearChangedPreparation(tx, {
          storeId: store.id,
          reservationId,
          before: preparedBefore,
          userId: actorUserId,
        });
        // A lower total leaves the rental's open sessions charging more than remains.
        const effectIds =
          priced.kind === "priced" && difference < 0
            ? await enqueueRentalSessionsExpiry(tx, store.id, reservationId)
            : [];
        return {
          success: true,
          reservationStatus: lockedReservation.status,
          difference,
          newTotalAmount,
          taxAdded,
          effectIds,
        };
      },
      { isolationLevel: "read committed" },
    ),
  ).catch((error: unknown) => {
    if (error instanceof ConsumableStockError) {
      return { error: error.message };
    }
    throw error;
  });

  if ("error" in transactionResult) {
    return transactionResult;
  }
  return finishReservationEdit(edited, transactionResult);
}

/**
 * What follows an edit once it is written: its effects, the insurer, the pages
 * to read again, the customer's message and the event. Answers the form. The
 * delivery fee changed alone leaves the insurer out, as it does from the API
 * (`changeReservationDeliveryFee`): what the contract covers did not change.
 */
async function finishReservationEdit(
  {
    store,
    reservation,
    data,
    period,
    previousTotal,
    validationWarnings,
    tulipWarnings,
  }: {
    store: StoreWithFullData;
    reservation: Pick<
      typeof reservations.$inferSelect,
      "id" | "currency" | "startDate" | "endDate"
    > & { customer: { email: string }; items: readonly unknown[] };
    data: UpdateReservationData;
    /** The reservation's dates as the edit leaves them. */
    period: { startDate: Date; endDate: Date };
    previousTotal: number;
    validationWarnings: ReturnType<typeof evaluateReservationRules>;
    /** What the insurer's quote warned of; null when the edit leaves the insurer out. */
    tulipWarnings: Array<{ key: string; params?: Record<string, string | number> }> | null;
  },
  transactionResult: {
    reservationStatus: ReservationStatus;
    difference: number;
    newTotalAmount: number;
    taxAdded: boolean;
    effectIds: string[];
  },
): Promise<UpdateReservationResult> {
  const reservationId = reservation.id;
  dispatchApiEffects(transactionResult.effectIds);

  const currentReservationStatus = transactionResult.reservationStatus;

  if (tulipWarnings && reservationStatusConsumesStock(currentReservationStatus)) {
    try {
      await syncTulipContractForReservation({ reservationId });
    } catch (error) {
      console.warn("[tulip] Failed to sync contract after reservation edit:", {
        reservationId,
        error,
      });

      const tulipErrorKey = getErrorKey(error, "errors.tulipContractUpdateFailed");
      tulipWarnings.push({
        key: tulipErrorKey,
      });
    }
  }

  revalidatePath(`/${store.slug}/account`);
  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);

  const reservationCurrencyCode = reservationCurrency(reservation.currency, store.settings);
  const responseWarnings = [
    ...validationWarnings.map((warning) => ({
      code: warning.code,
      key: warning.key,
      params: warning.params,
    })),
    ...(tulipWarnings ?? []),
    // Repriced, a total stored without its tax now carries it: the store is told.
    ...(transactionResult.taxAdded
      ? [
          {
            key: "errors.editTaxAdded",
            // In the reservation's currency, with its own precision (¥150, €150.00).
            params: {
              previousTotal: amountInCurrency(previousTotal, reservationCurrencyCode),
              newTotal: amountInCurrency(transactionResult.newTotalAmount, reservationCurrencyCode),
            },
          },
        ]
      : []),
  ];

  let emailNotification:
    | { status: "sent"; to: string }
    | { status: "failed"; error: string; to: string }
    | undefined;

  if (data.notifyCustomerByEmail) {
    const emailResult = await sendReservationModificationEmail(reservationId, {
      previousPeriod: {
        startDate: reservation.startDate,
        endDate: reservation.endDate,
      },
      period,
    });

    if (emailResult.error) {
      emailNotification = {
        status: "failed",
        error: emailResult.error,
        to: reservation.customer.email,
      };
    } else {
      emailNotification = {
        status: "sent",
        to: reservation.customer.email,
      };
    }
  }

  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.editReservation,
    properties: {
      reservation_status: currentReservationStatus,
      item_count: data.items?.length ?? reservation.items.length,
      warning_count: responseWarnings.length,
      notify_customer: Boolean(data.notifyCustomerByEmail),
      email_sent: emailNotification?.status === "sent" ? true : null,
    },
  });

  return {
    success: true,
    difference: transactionResult.difference,
    newTotal: transactionResult.newTotalAmount,
    previousTotal,
    ...(responseWarnings.length > 0 && { warnings: responseWarnings }),
    ...(emailNotification && { emailNotification }),
  };
}

// ============================================================================
// Payment Actions
// ============================================================================

export type PaymentType = "rental" | "deposit" | "deposit_return" | "damage" | "adjustment";
export type PaymentMethod = "cash" | "card" | "transfer" | "check" | "other";

/** An amount as the form sent it: the text typed, which the writes judge as it is. */
type TypedAmount = string;

interface RecordPaymentData {
  type: PaymentType;
  amount: TypedAmount;
  method: PaymentMethod;
  paidAt?: Date;
  notes?: string;
}

interface RefundManualPaymentData {
  paymentId: string;
  amount: TypedAmount;
  method: PaymentMethod;
  notes?: string;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * An amount a payment form sent, as typed, judged as the agents' writes judge it
 * (`recordedPaymentAmount`, packages/api services/payment-amount.ts): its
 * text, its sign for its type, and at most the decimals of the reservation's
 * currency, in a currency the money layer carries. Accepted, it is the text
 * the row holds, as `toFixed(2)` wrote it ("1500.00" in yen, "7.50" in euros).
 */
function formAmount(
  amount: TypedAmount,
  type: PaymentType,
  reservation: { currency: string | null },
  storeSettings: Parameters<typeof reservationCurrency>[1],
): RecordedAmountVerdict {
  return recordedPaymentAmount(
    amount,
    type,
    reservationCurrency(reservation.currency, storeSettings),
  );
}

/** The length of a record id's column (`id()`, `@louez/db` schema): none is longer. */
const RECORD_ID_MAX_LENGTH = 21;

/**
 * Whether a call names a record by a string an id can be. An action called
 * directly with anything else (an array, a number, megabytes of text) is
 * refused as a record not found, before any read: never a database error.
 */
function isRecordId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= RECORD_ID_MAX_LENGTH;
}

/** The dashboard's text for an amount `formAmount` refused. */
function formAmountErrorKey(
  refusal: Exclude<RecordedAmountVerdict, { ok: true }>["refusal"],
): string {
  switch (refusal) {
    case "negative_outside_adjustment":
      return "errors.negativeAmountOnlyForAdjustment";
    case "too_precise":
      return "errors.amountTooPrecise";
    case "amount_invalid":
      return "errors.invalidAmount";
  }
}

export async function recordPayment(reservationId: string, data: RecordPaymentData) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  // Text only, normalised as the form does it (`typedAmount`): anything
  // else, a number or an array sent to the action directly, is no amount.
  const typed = typedAmount(data.amount);
  if (typed === null) return { error: "errors.invalidAmount" };

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }

  // Only an adjustment can be negative; the decimals are the currency's.
  const verdict = formAmount(typed, data.type, reservation, store.settings);
  if (!verdict.ok) return { error: formAmountErrorKey(verdict.refusal) };
  // The amount the row holds, as a number for the checks and the logs below.
  const amount = Number(verdict.amount);
  const currency = reservationCurrency(reservation.currency, store.settings);

  const paymentId = nanoid();
  // Under the reservation's lock, first: what remains to collect is read there, so
  // two payments recorded at once never both pass against one balance. A rental
  // payment lowers what the customer owes, and the rental's sessions open then are
  // expired; none is installed meanwhile.
  const written = await runReservationOnlyChange(
    { reservationId, storeId: store.id },
    async (tx): Promise<{ error: string } | { effectIds: string[] }> => {
      const [locked] = await tx
        .select({
          totalAmount: reservations.totalAmount,
          depositAmount: reservations.depositAmount,
          archivedAt: reservations.archivedAt,
        })
        .from(reservations)
        .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)));
      if (!locked) return { error: "errors.reservationNotFound" };
      // The archive keeps its money as it is: a payment recorded now could leave a
      // deposit held, a balance due or money owed back that the archive would hide.
      if (locked.archivedAt) return { error: "errors.reservationArchived" };
      const rows = await tx
        .select()
        .from(payments)
        .where(eq(payments.reservationId, reservationId));
      if (amount > 0 && data.type === "rental") {
        const rentalRemaining = getRentalRemaining(locked, getRentalPaid(rows, currency), currency);
        if (amount > rentalRemaining) return { error: "errors.amountExceedsDue" };
      }
      if (amount > 0 && data.type === "deposit") {
        const depositCollected = rows
          .filter((p) => p.type === "deposit" && p.status === "completed")
          .reduce((sum, p) => sum + parseFloat(p.amount), 0);
        const depositRemaining = roundMoney(
          parseFloat(locked.depositAmount || "0") - depositCollected,
        );
        if (amount > depositRemaining) return { error: "errors.amountExceedsDue" };
      }

      await insertRecordedPayment(tx, {
        id: paymentId,
        reservationId,
        storeId: store.id,
        storeSettings: store.settings,
        amount: verdict.amount,
        type: data.type,
        method: data.method,
        origin: "manual",
        paidAt: data.paidAt || new Date(),
        notes: data.notes || null,
      });
      if (data.type !== "rental" || amount <= 0) return { effectIds: [] };
      await validateReservationContract(tx, reservationId, store.id, "payment");
      return { effectIds: await enqueueRentalSessionsExpiry(tx, store.id, reservationId) };
    },
  );
  if ("error" in written) return { error: written.error };
  dispatchApiEffects(written.effectIds);

  let invoiceNumber: string | undefined;
  if (["rental", "damage", "adjustment"].includes(data.type) && amount > 0) {
    const invoiceGeneration = await tryGenerateInvoiceForPayment(
      paymentId,
      "dashboard_record_payment",
    );
    if (invoiceGeneration.status === "generated") {
      invoiceNumber = invoiceGeneration.number;
      if (invoiceGeneration.kind === "initial") {
        await trySendInitialInvoicePaymentConfirmation(paymentId);
      }
    }
  }

  // Log activity
  await logReservationActivity(reservationId, "payment_added", {
    paymentId,
    type: data.type,
    amount,
    method: data.method,
  });

  // Platform admin notification, tagged for a test reservation (lib/test-reservations).
  notifyPaymentReceived(
    { id: store.id, name: store.name, slug: store.slug },
    reservation.number,
    amount,
    reservationCurrency(reservation.currency, store.settings),
    paymentId,
    { isTest: reservation.isTest },
  ).catch(() => {});

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  // No analytics event for a test reservation (lib/test-reservations).
  if (!reservation.isTest) {
    await captureReservationActionSucceeded({
      distinctId: store.userId,
      storeId: store.id,
      reservationId,
      action: reservationAnalyticsActions.recordPayment,
      properties: {
        payment_type: data.type,
        payment_method: data.method,
        amount_cents: toAnalyticsAmountCents(amount),
      },
    });
  }
  return { success: true, paymentId, invoiceNumber };
}

export async function refundManualPayment(reservationId: string, data: RefundManualPaymentData) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  if (!isRecordId(data.paymentId)) return { error: "errors.paymentNotFound" };
  // Text only, normalised as the form does it (`typedAmount`): anything
  // else, a number or an array sent to the action directly, is no amount.
  const typed = typedAmount(data.amount);
  if (typed === null) return { error: "errors.invalidAmount" };

  // The one writer of a refund given by hand, the agents' too: the person
  // clicked, so nothing is asked.
  let refund: Awaited<ReturnType<typeof recordPaymentRefund>>;
  try {
    refund = await recordPaymentRefund(
      {
        storeId: store.id,
        storeSettings: store.settings ?? null,
        port: paymentRefundsPort,
        confirm: async () => null,
        dispatchEffects: dispatchApiEffects,
      },
      {
        reservationId,
        paymentId: data.paymentId,
        // As typed: 19.999 is judged as 19.999, never rounded to 20.00
        // before the writer sees it.
        amount: typed,
        method: data.method,
        notes: data.notes,
      },
      { source: "dashboard_refund_manual_payment" },
    );
  } catch (error) {
    return { error: paymentErrorKey(error) };
  }

  await logReservationActivity(reservationId, "payment_updated", {
    paymentId: data.paymentId,
    refundPaymentId: refund.refundId,
    amount: Number(refund.amount),
    method: data.method,
    action: "refunded",
  });

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);

  return {
    success: true,
    refundPaymentId: refund.refundId,
    creditNoteNumber: refund.creditNote.number ?? undefined,
  };
}

export async function deletePayment(paymentId: string) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  if (!isRecordId(paymentId)) return { error: "errors.paymentNotFound" };

  // Get payment with reservation to verify ownership
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
    with: {
      reservation: true,
    },
  });

  if (!payment || payment.reservation.storeId !== store.id) {
    return { error: "errors.paymentNotFound" };
  }

  const [invoiceLink] = await db
    .select({ id: invoicePayments.id })
    .from(invoicePayments)
    .where(eq(invoicePayments.paymentId, paymentId))
    .limit(1);
  if (invoiceLink) {
    return { error: "errors.paymentInvoiced" };
  }

  // What the customer paid online stays: it is refunded, not deleted.
  if (isOnlinePaymentMethod(payment.method)) {
    return { error: "errors.cannotDeleteStripePayment" };
  }

  const deleted = await deleteRecordedPayment({
    paymentId,
    reservationId: payment.reservationId,
    storeId: store.id,
  });
  if (deleted.archived) return { error: "errors.reservationArchived" };
  dispatchApiEffects(deleted.effectIds);

  // Log activity
  await logReservationActivity(payment.reservationId, "payment_updated", {
    paymentId,
    type: payment.type,
    amount: payment.amount,
    action: "deleted",
  });

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${payment.reservationId}`);
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId: payment.reservationId,
    action: reservationAnalyticsActions.deletePayment,
    properties: {
      payment_type: payment.type,
      payment_method: payment.method,
    },
  });
  return { success: true };
}

interface ReturnDepositData {
  amount: TypedAmount;
  /** `online` asks the store's own processor, where the deposit was paid. */
  method: PaymentMethod | "online";
  notes?: string;
}

async function captureDepositReturned(
  store: { id: string; userId: string },
  reservationId: string,
  method: ReturnDepositData["method"],
  amount: number,
): Promise<void> {
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.returnDeposit,
    properties: { payment_method: method, amount_cents: toAnalyticsAmountCents(amount) },
  });
}

export async function returnDeposit(reservationId: string, data: ReturnDepositData) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  // Text only, normalised as the form does it (`typedAmount`): anything
  // else, a number or an array sent to the action directly, is no amount.
  const typed = typedAmount(data.amount);
  if (typed === null) return { error: "errors.invalidAmount" };

  if (data.method === "online") {
    try {
      const refund = await giveDepositBack({
        storeId: store.id,
        storeSettings: store.settings,
        reservationId,
        amount: typed,
        notes: data.notes?.trim() || null,
        userId: await getActorUserId(),
      });
      revalidatePath("/dashboard/reservations");
      revalidatePath(`/dashboard/reservations/${reservationId}`);
      if (refund.state === "failed") return { error: "errors.depositRefundRefused" };
      await captureDepositReturned(store, reservationId, data.method, Number(refund.amount));
      return { success: true, paymentId: refund.paymentId, pending: refund.state === "pending" };
    } catch (error) {
      return { error: paymentErrorKey(error) };
    }
  }
  const { method } = data;

  // The one writer of a deposit return, the agents' too: under the
  // reservation's lock, the balance counted there in hundredths. The person
  // clicked, so nothing is asked.
  const paymentId = nanoid();
  let recorded: Awaited<ReturnType<typeof recordDepositReturn>>;
  try {
    recorded = await recordDepositReturn(
      {
        storeId: store.id,
        storeSettings: store.settings ?? null,
        port: {
          ...paymentRecordsPort,
          insert: (tx, payment) =>
            insertRecordedPaymentWithFacts(tx, { ...payment, id: paymentId }),
        },
        confirm: async () => null,
      },
      {
        reservationId,
        amount: typed,
        method,
        notes: data.notes || undefined,
      },
    );
  } catch (error) {
    return { error: paymentErrorKey(error) };
  }
  // The amount the row holds, as a number for the log and the analytics.
  const amount = Number(paymentAmount(recorded.amount));

  // Log activity
  await logReservationActivity(reservationId, "payment_added", {
    paymentId,
    type: "deposit_return",
    amount,
    method,
  });

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  await captureDepositReturned(store, reservationId, method, amount);
  return { success: true, paymentId };
}

export async function recordDamage(
  reservationId: string,
  data: { amount: TypedAmount; method: PaymentMethod; notes: string },
) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  // Text only, normalised as the form does it (`typedAmount`): anything
  // else, a number or an array sent to the action directly, is no amount.
  const typed = typedAmount(data.amount);
  if (typed === null) return { error: "errors.invalidAmount" };

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }

  const verdict = formAmount(typed, "damage", reservation, store.settings);
  if (!verdict.ok) {
    // A damage charge is never negative: its amount is simply not valid.
    return {
      error:
        verdict.refusal === "negative_outside_adjustment"
          ? "errors.invalidAmount"
          : formAmountErrorKey(verdict.refusal),
    };
  }
  // The amount the row holds, as a number for the log and the analytics.
  const amount = Number(verdict.amount);

  const paymentId = nanoid();
  await db.transaction((tx) =>
    insertRecordedPayment(tx, {
      id: paymentId,
      reservationId,
      storeId: store.id,
      storeSettings: store.settings,
      amount: verdict.amount,
      type: "damage",
      method: data.method,
      origin: "manual",
      paidAt: new Date(),
      notes: data.notes,
    }),
  );

  await tryGenerateInvoiceForPayment(paymentId, "dashboard_record_damage");

  // Log activity
  await logReservationActivity(reservationId, "payment_added", {
    paymentId,
    type: "damage",
    amount,
    method: data.method,
    notes: data.notes,
  });

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.recordDamage,
    properties: {
      payment_method: data.method,
      amount_cents: toAnalyticsAmountCents(amount),
    },
  });
  return { success: true, paymentId };
}

/** Emails the customer the link Louez asks a deposit authorization with. */
async function sendDepositAuthorizationEmail(
  store: NonNullable<Awaited<ReturnType<typeof getStoreForUser>>>,
  message: DepositAuthorizationMessage,
): Promise<void> {
  await sendDepositAuthorizationRequestEmail({
    to: message.to,
    store: {
      id: store.id,
      name: store.name,
      logoUrl: store.logoUrl,
      email: store.email,
      phone: store.phone,
      address: store.address,
      theme: store.theme,
      settings: store.settings,
    },
    customer: { ...message.customer, email: message.to },
    reservation: message.reservation,
    depositAmount: message.depositAmount,
    authorizationUrl: message.authorizationUrl,
    locale: resolveReservationEmailLocale(message.reservation.locale, store.settings?.country),
  });
}

/**
 * Create a deposit authorization hold (empreinte bancaire). At most one
 * authorization per attempt, whoever asks at the same time: see
 * lib/reservations/deposit-hold.ts.
 *
 * The hold is asked on the connected account the card was saved on, which the store
 * may have left since. When Stripe refuses it there and the deposit failed, the
 * customer is asked to authorize it again on the store's page, on the store's account
 * of today (`requestDepositAuthorizationAfterLeftAccountFailure`): the refusal then
 * says so (`depositAuthorizationRequest`), with the link for the store to send itself
 * when no email went out.
 */
type CreateDepositHoldResult =
  | { success: true; paymentIntentId: string; error?: undefined }
  | {
      success?: undefined;
      error: string;
      /** What Stripe said of a hold it refused, for the dashboard's analytics. */
      stripeCause?: DepositHoldStripeCause;
      depositAuthorizationRequest?: { fallbackLinkSent: boolean; authorizationUrl: string };
    };

export async function createDepositHold(reservationId: string): Promise<CreateDepositHoldResult> {
  const store = await getStoreForUser();
  if (!store) return { error: "errors.noStripeAccount" };
  // Every refusal is counted with its key, from the dashboard, the API or an agent.
  const refused = async (
    error: string,
    stripe?: DepositHoldStripeCause,
  ): Promise<CreateDepositHoldResult> => {
    await captureReservationActionFailed({
      distinctId: store.userId,
      storeId: store.id,
      reservationId,
      action: reservationAnalyticsActions.createDepositHold,
      errorCode: error,
      properties: stripe
        ? {
            stripe_code: stripe.code,
            decline_code: stripe.declineCode,
            intent_status: stripe.intentStatus,
          }
        : undefined,
    });
    return stripe ? { error, stripeCause: stripe } : { error };
  };
  if (!store.stripeAccountId) return await refused("errors.noStripeAccount");
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  const actorUserId = await getActorUserId();

  const result = await authorizeDepositHold(
    {
      reservationId,
      storeId: store.id,
      stripeAccountId: store.stripeAccountId,
      storeSettings: store.settings,
      actorUserId,
    },
    depositHoldDeps,
  );

  if (!result.ok && result.error === "errors.stripe.authorizationFailed") {
    const request = await requestDepositAuthorizationAfterLeftAccountFailure(
      {
        database: db,
        emailConfigured: isEmailConfigured,
        sendEmail: (message) => sendDepositAuthorizationEmail(store, message),
      },
      { store, reservationId, actorUserId },
    );
    if (request.requested) {
      revalidatePath("/dashboard/reservations");
      revalidatePath(`/dashboard/reservations/${reservationId}`);
      // Not a failure: the customer was asked to authorize the deposit again.
      await captureReservationActionSucceeded({
        distinctId: store.userId,
        storeId: store.id,
        reservationId,
        action: reservationAnalyticsActions.requestDepositAuthorization,
        properties: {
          outcome: request.emailSent ? "authorization_link_emailed" : "authorization_link_shown",
          hold_error_code: result.error,
          stripe_code: result.stripe?.code ?? null,
          decline_code: result.stripe?.declineCode ?? null,
          intent_status: result.stripe?.intentStatus ?? null,
        },
      });
      return {
        error: result.error,
        ...(result.stripe ? { stripeCause: result.stripe } : {}),
        depositAuthorizationRequest: {
          fallbackLinkSent: request.emailSent,
          authorizationUrl: request.authorizationUrl,
        },
      };
    }
  }

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  if (!result.ok) {
    return await refused(result.error, result.stripe);
  }

  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.createDepositHold,
    properties: { amount_cents: toAnalyticsAmountCents(result.amount) },
  });
  return { success: true, paymentIntentId: result.paymentIntentId };
}

/**
 * Capture deposit from authorization hold (for damage/loss). The capture is asked and
 * recorded on the hold the reservation references, where it is held: on a connected Stripe
 * account (lib/reservations/deposit-hold.ts) or the store's own processor
 * (lib/payments/deposit-hold.ts).
 */
export async function captureDepositHold(
  reservationId: string,
  data: { amount: TypedAmount; reason: string; proof?: File },
) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.noStripeAccount" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };
  // Text only, normalised as the form does it (`typedAmount`); judged with the
  // hold's currency before Stripe is asked anything.
  const typed = typedAmount(data.amount);
  if (typed === null) return { error: "errors.invalidAmount" };

  const actorUserId = await getActorUserId();
  const processorHold = await readProcessorHold({ storeId: store.id, reservationId });
  const result = processorHold
    ? await captureProcessorHold(processorHold, {
        amount: typed,
        reason: data.reason,
        proof: data.proof
          ? {
              name: data.proof.name,
              type: data.proof.type,
              bytes: new Uint8Array(await data.proof.arrayBuffer()),
            }
          : null,
        userId: actorUserId,
      })
    : await captureReferencedDepositHold(
        {
          reservationId,
          storeId: store.id,
          fallbackAccountId: store.stripeAccountId,
          storeSettings: store.settings,
          actorUserId,
          amount: typed,
          reason: data.reason,
        },
        depositHoldDeps,
      );
  if (!result.ok) {
    return { error: result.error };
  }

  if (result.capturePaymentId) {
    await tryGenerateInvoiceForPayment(result.capturePaymentId, "dashboard_capture_deposit_hold");
  }

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.captureDepositHold,
    properties: { amount_cents: toAnalyticsAmountCents(Number(typed)) },
  });
  return { success: true, amountCaptured: result.amountCapturedMinor };
}

/**
 * Release deposit authorization (no damage). Recorded on the hold that was cancelled,
 * where it is held, as `captureDepositHold`.
 */
export async function releaseDepositHold(reservationId: string) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.noStripeAccount" };
  }
  if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };

  const actorUserId = await getActorUserId();
  const processorHold = await readProcessorHold({ storeId: store.id, reservationId });
  const result = processorHold
    ? await releaseProcessorHold(processorHold, { userId: actorUserId })
    : await releaseReferencedDepositHold(
        {
          reservationId,
          storeId: store.id,
          fallbackAccountId: store.stripeAccountId,
          storeSettings: store.settings,
          actorUserId,
        },
        depositHoldDeps,
      );
  if (!result.ok) {
    return { error: result.error };
  }

  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservationId}`);
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.releaseDepositHold,
    properties: { amount_cents: toAnalyticsAmountCents(result.amount) },
  });
  return { success: true };
}

/**
 * Get saved payment method details for a reservation, read on the connected account
 * the card was saved on, which the store may have left since.
 */
export async function getReservationPaymentMethod(reservationId: string) {
  const store = await getStoreForUser();
  if (!store || !store.stripeAccountId) {
    return null;
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
  });

  if (!reservation?.stripePaymentMethodId) {
    return null;
  }

  try {
    const accountId = await resolveSavedCardAccount(db, {
      reservationId,
      stripePaymentMethodId: reservation.stripePaymentMethodId,
      fallbackStoreAccountId: store.stripeAccountId,
    });
    return await getPaymentMethodDetails(accountId, reservation.stripePaymentMethodId);
  } catch (error) {
    console.error("Failed to get payment method details:", error);
    return null;
  }
}

// ============================================================================
// Email Actions
// ============================================================================

interface SendReservationEmailData {
  templateId: string;
  customSubject?: string;
  customMessage?: string;
}

export async function sendReservationModificationEmail(
  reservationId: string,
  data?: {
    previousPeriod?: {
      startDate: Date;
      endDate: Date;
    };
    /** The dates the change set; by default the reservation's now. */
    period?: { startDate: Date; endDate: Date };
  },
) {
  // sendEmail degrades to a logged no-op without a transport; a manual send
  // must not pretend it delivered anything.
  if (!isEmailConfigured()) {
    return { error: "errors.emailSendFailed" };
  }

  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const sent = await sendReservationModificationEmailForStore({
    store,
    reservationId,
    previousPeriod: data?.previousPeriod,
    period: data?.period,
    userId: await getActorUserId(),
  });
  if (sent.status === "not_found") {
    return { error: "errors.reservationNotFound" };
  }

  revalidatePath(`/dashboard/reservations/${reservationId}`);
  if (sent.status === "failed") {
    console.error("Failed to send reservation modification email:", sent.error);
    return { error: "errors.emailSendFailed" };
  }
  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action: reservationAnalyticsActions.sendEmail,
    properties: { template_id: "reservation_modified", channel: "email" },
  });
  return { success: true };
}

/**
 * Fetches everything the manual reservation emails need, in the shape the
 * shared builder expects. Used by both the send action and its preview.
 */
async function getManualEmailContext(reservationId: string) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" as const };
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: {
      customer: true,
      items: { with: { product: true } },
      payments: true,
    },
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" as const };
  }

  return { store, reservation };
}

export async function sendReservationEmail(reservationId: string, data: SendReservationEmailData) {
  if (!isEmailConfigured()) {
    return { error: "errors.emailSendFailed" };
  }

  const context = await getManualEmailContext(reservationId);
  if ("error" in context) {
    return { error: context.error };
  }
  const { store, reservation } = context;

  try {
    const email = await buildManualReservationEmail({
      store,
      reservation,
      payload: data,
      mode: "send",
    });

    if ("error" in email) {
      return { error: email.error };
    }

    try {
      // A test reservation's e-mail is marked and goes to the member who started it.
      const result = await sendForReservation(reservationId, () =>
        sendEmail({
          to: email.to,
          subject: email.subject,
          html: email.html,
          attachments: email.attachments,
          fromName: store.name,
        }),
      );

      if (email.logTemplateType) {
        await logEmail({
          storeId: store.id,
          reservationId,
          to: email.to,
          subject: email.subject,
          templateType: email.logTemplateType,
          status: "sent",
          messageId: result.messageId,
        });
      }
    } catch (sendError) {
      if (email.logTemplateType) {
        await logEmail({
          storeId: store.id,
          reservationId,
          to: email.to,
          subject: email.subject,
          templateType: email.logTemplateType,
          status: "failed",
          error: String(sendError),
        });
      }
      throw sendError;
    }

    // Log activity
    await logReservationActivity(reservationId, "note_updated", {
      templateId: data.templateId,
      to: email.to,
    });

    revalidatePath(`/dashboard/reservations/${reservationId}`);
    await captureReservationActionSucceeded({
      distinctId: store.userId,
      storeId: store.id,
      reservationId,
      action: reservationAnalyticsActions.sendEmail,
      properties: { template_id: data.templateId, channel: "email" },
    });
    return { success: true };
  } catch (error) {
    console.error("Failed to send reservation email:", error);
    return { error: "errors.emailSendFailed" };
  }
}

/**
 * Serializes everything the manual reservation emails need so the dashboard
 * can render its live preview in the browser — with the very builder the send
 * action uses, minus the minted links a real send earns.
 */
export async function getManualEmailRenderContext(
  reservationId: string,
): Promise<ManualEmailRenderContext | { error: string }> {
  const context = await getManualEmailContext(reservationId);
  if ("error" in context) {
    return { error: context.error ?? "errors.reservationNotFound" };
  }

  try {
    return await toManualEmailRenderContext(context.store, context.reservation);
  } catch (error) {
    console.error("Failed to build the email render context:", error);
    return { error: "errors.emailPreviewFailed" };
  }
}

// ============================================================================
// Access Link Actions
// ============================================================================

export async function sendAccessLink(reservationId: string, data?: { customMessage?: string }) {
  if (!isEmailConfigured()) {
    return { error: "errors.accessLinkSendFailed" };
  }

  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: {
      customer: true,
      items: true,
      payments: true,
    },
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }

  try {
    // Generate secure 64-char token
    const token = nanoid(64);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    // Store token in verificationCodes table
    await db.insert(verificationCodes).values({
      id: nanoid(),
      email: reservation.customer.email,
      storeId: store.id,
      code: "", // Not used for instant_access
      type: "instant_access",
      token,
      reservationId,
      expiresAt,
      createdAt: new Date(),
    });

    // Build access URL
    const accessUrl = getStorefrontUrl(store.slug, `/r/${reservationId}?token=${token}`);

    // Rendered by the shared builder so the dashboard preview and this send
    // never drift apart; the token above stays here, with its activity log.
    const email = await buildManualReservationEmail({
      store,
      reservation,
      payload: { templateId: "access_link", customMessage: data?.customMessage },
      mode: "send",
      accessUrl,
    });

    if ("error" in email) {
      return { error: email.error };
    }

    try {
      // A test reservation's e-mail is marked and goes to the member who started it.
      const result = await sendForReservation(reservationId, () =>
        sendEmail({
          to: email.to,
          subject: email.subject,
          html: email.html,
          attachments: email.attachments,
          fromName: store.name,
        }),
      );

      await logEmail({
        storeId: store.id,
        reservationId,
        to: email.to,
        subject: email.subject,
        templateType: email.logTemplateType ?? "instant_access",
        status: "sent",
        messageId: result.messageId,
      });
    } catch (sendError) {
      await logEmail({
        storeId: store.id,
        reservationId,
        to: email.to,
        subject: email.subject,
        templateType: email.logTemplateType ?? "instant_access",
        status: "failed",
        error: String(sendError),
      });
      throw sendError;
    }

    // Log activity
    await logReservationActivity(reservationId, "access_link_sent", {
      token: token.substring(0, 8) + "...",
      expiresAt: expiresAt.toISOString(),
      method: "email",
    });

    revalidatePath(`/dashboard/reservations/${reservationId}`);
    await captureReservationActionSucceeded({
      distinctId: store.userId,
      storeId: store.id,
      reservationId,
      action: reservationAnalyticsActions.sendEmail,
      properties: { template_id: "access_link", channel: "email" },
    });
    return { success: true };
  } catch (error) {
    console.error("Failed to send access link:", error);
    return { error: "errors.accessLinkSendFailed" };
  }
}

// ============================================================================
// SMS Actions
// ============================================================================

/**
 * Send access link via SMS to customer
 */
export async function sendAccessLinkBySms(reservationId: string) {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  if (!isSmsConfigured()) {
    return { error: "errors.smsNotConfigured" };
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: {
      customer: true,
    },
  });

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }
  // A test reservation sends no SMS (lib/test-reservations).
  if (reservation.isTest) {
    return { error: TEST_RESERVATION_REFUSED_ERROR };
  }

  if (!reservation.customer.phone) {
    return { error: "errors.customerNoPhone" };
  }

  try {
    // Generate secure 64-char token
    const token = nanoid(64);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    // Store token in verificationCodes table
    await db.insert(verificationCodes).values({
      id: nanoid(),
      email: reservation.customer.email,
      storeId: store.id,
      code: "", // Not used for instant_access
      type: "instant_access",
      token,
      reservationId,
      expiresAt,
      createdAt: new Date(),
    });

    // Build access URL
    const accessUrl = getStorefrontUrl(store.slug, `/r/${reservationId}?token=${token}`);

    // Send SMS
    const result = await sendAccessLinkSms({
      store: {
        id: store.id,
        name: store.name,
      },
      customer: {
        id: reservation.customer.id,
        firstName: reservation.customer.firstName,
        lastName: reservation.customer.lastName,
        phone: reservation.customer.phone,
      },
      reservation: {
        id: reservationId,
        number: reservation.number,
      },
      accessUrl,
    });

    if (!result.success) {
      // Return limit info if SMS limit was reached
      if (result.limitReached && result.limitInfo) {
        return {
          error: "errors.smsLimitReached",
          limitReached: true,
          limitInfo: result.limitInfo,
        };
      }
      return { error: result.error || "errors.smsSendFailed" };
    }

    // Log activity
    await logReservationActivity(reservationId, "access_link_sent", {
      token: token.substring(0, 8) + "...",
      expiresAt: expiresAt.toISOString(),
      method: "sms",
    });

    revalidatePath(`/dashboard/reservations/${reservationId}`);
    return { success: true };
  } catch (error) {
    console.error("Failed to send access link via SMS:", error);
    return { error: "errors.smsSendFailed" };
  }
}

// ============================================================================
// Payment Request Functions
// ============================================================================

export interface RequestPaymentInput {
  type: "rental" | "deposit" | "custom";
  /** A custom request's amount, as typed: required for the `custom` type. */
  amount?: TypedAmount;
  channels: { email: boolean; sms: boolean };
  customMessage?: string;
}

export async function requestPayment(
  reservationId: string,
  data: RequestPaymentInput,
): Promise<{
  success?: boolean;
  error?: string;
  paymentUrl?: string;
  notificationResults?: { email?: boolean; sms?: boolean };
}> {
  try {
    const store = await getStoreForUser();
    if (!store) {
      return { error: "errors.unauthorized" };
    }
    if (!isRecordId(reservationId)) return { error: "errors.reservationNotFound" };

    // A custom amount is text, normalised as the form does it (`typedAmount`),
    // and judged as typed with the reservation's currency below: anything
    // else is no amount, and nothing is created or sent.
    const typedCustom = data.type === "custom" ? typedAmount(data.amount) : undefined;
    if (typedCustom === null) return { error: "errors.invalidAmount" };

    // Something must be able to open the payment the customer is sent.
    const onlineDeposit = onlineDepositOf(store);
    if (data.type === "deposit" ? !onlineDeposit : !canTakeOnlinePayments(store)) {
      return { error: "errors.stripeNotConfigured" };
    }
    // A deposit the customer pays is asked as a payment; one their card holds, as that.
    const asksHold = data.type === "deposit" && isDepositHeld(onlineDeposit);

    // Get reservation with customer and payments
    const reservation = await db.query.reservations.findFirst({
      where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
      with: {
        customer: true,
        payments: true,
      },
    });

    if (!reservation) {
      return { error: "errors.reservationNotFound" };
    }
    // A test reservation is never paid through Stripe (lib/test-reservations).
    if (reservation.isTest) {
      return { error: TEST_RESERVATION_REFUSED_ERROR };
    }

    // Validate at least one channel is selected
    if (!data.channels.email && !data.channels.sms) {
      return { error: "errors.noChannelSelected" };
    }

    // Validate SMS - customer must have phone number
    if (data.channels.sms && !reservation.customer.phone) {
      return { error: "errors.customerNoPhone" };
    }

    // The reservation's language, as the other messages about it.
    const locale = resolveReservationEmailLocale(reservation.locale, store.settings?.country);

    // The amount, in the reservation's currency, whatever the store's is now.
    const terms = paymentRequestTerms({
      type: data.type,
      customAmount: typedCustom,
      reservation,
      storeSettings: store.settings,
    });
    if (!terms.ok) {
      return { error: terms.error };
    }
    const { amount, currency } = terms;
    const description =
      data.type === "deposit" ? getEmailTranslations(locale).common.deposit : terms.description;
    const collector =
      data.type === "deposit" ? depositCollectorOf(store) : paymentCollectorOf(store);
    const processorName =
      collector?.kind === "processor" ? PROCESSOR_MANIFESTS[collector.processor].name : undefined;

    // Build URLs
    const baseUrl = getStorefrontUrl(store.slug);

    // Written under the reservation's lock, which the archive takes too: an
    // archived reservation asks the customer for no money (the archive never
    // hides money owed), and one archived meanwhile is read as archived here.
    const paymentUrl = await runReservationOnlyChange(
      { reservationId, storeId: store.id },
      async (tx) => {
        const [locked] = await tx
          .select({ archivedAt: reservations.archivedAt })
          .from(reservations)
          .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)));
        if (!locked || locked.archivedAt) return null;

        if (data.type === "deposit") {
          // For deposit, a link to the authorize-deposit page, valid seven days.
          const link = await createDepositAuthorizationLink(tx, {
            storeId: store.id,
            storeSlug: store.slug,
            reservationId,
            customerEmail: reservation.customer.email,
          });
          return link.url;
        }

        // For rental/custom, create a persistent payment request.
        // The customer receives a link to /pay/ which creates a fresh
        // Stripe Checkout Session on demand (no 24h expiry issue).
        const token = nanoid(64);
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

        await tx.insert(paymentRequests).values({
          id: nanoid(),
          storeId: store.id,
          reservationId,
          token,
          amount: amount.toFixed(2),
          currency,
          description,
          type: data.type as "rental" | "custom",
          status: "pending",
          expiresAt,
          createdAt: new Date(),
        });

        return `${baseUrl}/pay/${reservationId}?token=${token}`;
      },
    );
    if (paymentUrl === null) return { error: "errors.reservationArchived" };

    // Send notifications. A channel counts as sent only when its message
    // really went out; the request and its link stay whatever happened.
    const notificationResults: { email?: boolean; sms?: boolean } = {};

    if (data.channels.email && !isEmailConfigured()) {
      notificationResults.email = false;
    } else if (data.channels.email) {
      try {
        if (asksHold) {
          await sendDepositAuthorizationRequestEmail({
            to: reservation.customer.email,
            store: {
              id: store.id,
              name: store.name,
              logoUrl: store.logoUrl,
              email: store.email,
              phone: store.phone,
              address: store.address,
              theme: store.theme,
              settings: store.settings,
            },
            customer: {
              firstName: reservation.customer.firstName,
              lastName: reservation.customer.lastName,
              email: reservation.customer.email,
            },
            reservation: {
              id: reservationId,
              number: reservation.number,
              currency,
            },
            depositAmount: amount,
            authorizationUrl: paymentUrl,
            processorName,
            imprint: onlineDeposit === "imprint",
            customMessage: data.customMessage,
            locale,
          });
        } else {
          await sendPaymentRequestEmail({
            to: reservation.customer.email,
            store: {
              id: store.id,
              name: store.name,
              logoUrl: store.logoUrl,
              email: store.email,
              phone: store.phone,
              address: store.address,
              theme: store.theme,
              settings: store.settings,
            },
            customer: {
              firstName: reservation.customer.firstName,
              lastName: reservation.customer.lastName,
              email: reservation.customer.email,
            },
            reservation: {
              id: reservationId,
              number: reservation.number,
              currency,
            },
            amount,
            description,
            paymentUrl,
            customMessage: data.customMessage,
            locale,
          });
        }
        notificationResults.email = true;
      } catch (error) {
        console.error("Failed to send payment request email:", error);
        notificationResults.email = false;
      }
    }

    if (data.channels.sms && reservation.customer.phone) {
      try {
        // The sender answers a missing provider, the quota or a refused number
        // with `success: false`, without throwing.
        let smsResult: { success: boolean };
        if (asksHold) {
          smsResult = await sendDepositAuthorizationRequestSms({
            store: {
              id: store.id,
              name: store.name,
              settings: store.settings,
            },
            customer: {
              id: reservation.customer.id,
              firstName: reservation.customer.firstName,
              lastName: reservation.customer.lastName,
              phone: reservation.customer.phone,
            },
            reservation: {
              id: reservationId,
              number: reservation.number,
              startDate: reservation.startDate,
              endDate: reservation.endDate,
            },
            depositAmount: amount,
            authorizationUrl: paymentUrl,
            currency,
            locale,
            // The store's own text for this message, as its notification settings hold it.
            customMessage:
              store.customerNotificationSettings?.templates
                ?.customer_deposit_authorization_requested?.smsMessage,
          });
        } else {
          smsResult = await sendPaymentRequestSms({
            store: {
              id: store.id,
              name: store.name,
              settings: store.settings,
            },
            customer: {
              id: reservation.customer.id,
              firstName: reservation.customer.firstName,
              lastName: reservation.customer.lastName,
              phone: reservation.customer.phone,
            },
            reservation: {
              id: reservationId,
              number: reservation.number,
              startDate: reservation.startDate,
              endDate: reservation.endDate,
            },
            amount,
            paymentUrl,
            currency,
            locale,
            customMessage:
              store.customerNotificationSettings?.templates?.customer_payment_requested?.smsMessage,
          });
        }
        notificationResults.sms = smsResult.success === true;
      } catch (error) {
        console.error("Failed to send payment request SMS:", error);
        notificationResults.sms = false;
      }
    }

    // Log activity
    await logReservationActivity(reservationId, "payment_added", {
      type: data.type,
      amount,
      currency,
      channels: data.channels,
      notificationResults,
      paymentUrl,
      isPaymentRequest: true,
    });

    revalidatePath(`/dashboard/reservations/${reservationId}`);

    await captureReservationActionSucceeded({
      distinctId: store.userId,
      storeId: store.id,
      reservationId,
      action: reservationAnalyticsActions.requestPayment,
      properties: {
        payment_type: data.type,
        channel_email: data.channels.email,
        channel_sms: data.channels.sms,
        email_sent: notificationResults.email ?? null,
        sms_sent: notificationResults.sms ?? null,
      },
    });

    return {
      success: true,
      paymentUrl,
      // What went out, by channel: the dialog says it as it is.
      notificationResults,
    };
  } catch (error) {
    console.error("Failed to request payment:", error);
    return { error: "errors.requestPaymentFailed" };
  }
}

// ============================================================================
// Unit Assignment Actions
// ============================================================================

type AssignUnitsToReservationItemResult = {
  success?: boolean;
  error?: string;
  bufferConflict?: boolean;
  failedUnitIds?: string[];
  warnings?: Array<{
    key: string;
    params?: Record<string, string | number>;
    details?: string;
  }>;
};

/**
 * Assign units to a reservation item.
 * This replaces any existing assignments for the item.
 */
export async function assignUnitsToReservationItem(
  reservationItemId: string,
  unitIds: string[],
  options?: { overrideTurnoverBuffer?: boolean },
): Promise<AssignUnitsToReservationItemResult> {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const validated = dashboardReservationAssignUnitsInputSchema.safeParse({
    reservationItemId,
    unitIds,
    overrideTurnoverBuffer: options?.overrideTurnoverBuffer,
  });
  if (!validated.success) {
    return { error: "errors.invalidData" };
  }

  try {
    // 1. Get the reservation item and verify store access
    const [item] = await db
      .select({
        id: reservationItems.id,
        productId: reservationItems.productId,
        combinationKey: reservationItems.combinationKey,
        quantity: reservationItems.quantity,
        reservationId: reservationItems.reservationId,
        startDate: reservations.startDate,
        endDate: reservations.endDate,
      })
      .from(reservationItems)
      .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
      .where(and(eq(reservationItems.id, reservationItemId), eq(reservations.storeId, store.id)));

    if (!item) {
      return { error: "errors.notFound" };
    }

    const selectedUnitIds = validated.data.unitIds;
    const overrideTurnoverBuffer = validated.data.overrideTurnoverBuffer ?? false;

    // 2. Validate that we're not assigning more units than quantity
    if (selectedUnitIds.length > item.quantity) {
      return { error: "errors.tooManyUnitsAssigned" };
    }

    const unitEventPayload = {
      reservationId: item.reservationId,
      reservationItemId,
    };

    const session = await auth();
    const actorUserId = session?.user?.id ?? null;
    const blockingStatuses = getBlockingReservationStatuses(
      store.settings?.pendingBlocksAvailability ?? true,
    );
    const turnoverBufferMinutes = store.settings?.turnoverBufferMinutes ?? 0;

    const assignUnits = async (tx: Transaction, owner: ReservationTransaction) => {
      // Locks come first, in the lock order of every reservation writer: the
      // reservation's products by id, then the reservation, then the units by
      // id. The owner entry runs READ COMMITTED, so every validation below,
      // under these locks, reads the latest commit.
      await lockReservationInTransaction(owner, {
        reservationId: item.reservationId,
        storeId: store.id,
      });
      const [lockedReservation] = await tx
        .select({ id: reservations.id })
        .from(reservations)
        .where(and(eq(reservations.id, item.reservationId), eq(reservations.storeId, store.id)));

      if (!lockedReservation) {
        return { error: "errors.notFound" };
      }

      const sortedLockUnitIds = [...new Set(selectedUnitIds)].sort((a, b) =>
        a.localeCompare(b, "en"),
      );

      if (sortedLockUnitIds.length > 0) {
        await tx
          .select({ id: productUnits.id })
          .from(productUnits)
          .where(inArray(productUnits.id, sortedLockUnitIds))
          .orderBy(productUnits.id)
          .for("update");
      }

      const [currentItem] = await tx
        .select({
          id: reservationItems.id,
          productId: reservationItems.productId,
          combinationKey: reservationItems.combinationKey,
          selectedAttributes: reservationItems.selectedAttributes,
          quantity: reservationItems.quantity,
          reservationId: reservationItems.reservationId,
          startDate: reservations.startDate,
          endDate: reservations.endDate,
        })
        .from(reservationItems)
        .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
        .where(and(eq(reservationItems.id, reservationItemId), eq(reservations.storeId, store.id)));

      if (!currentItem) {
        return { error: "errors.notFound" };
      }

      // A line of the reservation found under its lock: its product is one the
      // lock above holds already.
      const lockedProductsById = currentItem.productId
        ? await lockReservationProducts(tx, store.id, [currentItem.productId])
        : new Map();

      if (selectedUnitIds.length > currentItem.quantity) {
        return { error: "errors.tooManyUnitsAssigned" };
      }

      const existingAssignments = await tx
        .select({
          productUnitId: reservationItemUnits.productUnitId,
          identifierSnapshot: reservationItemUnits.identifierSnapshot,
        })
        .from(reservationItemUnits)
        .where(eq(reservationItemUnits.reservationItemId, reservationItemId));

      const existingUnitIds = new Set(
        existingAssignments.flatMap((assignment) =>
          assignment.productUnitId ? [assignment.productUnitId] : [],
        ),
      );
      const nextUnitIds = new Set(selectedUnitIds);
      const unassignedUnitIds = [...existingUnitIds].filter((unitId) => !nextUnitIds.has(unitId));
      const addedUnitIds = selectedUnitIds.filter((unitId) => !existingUnitIds.has(unitId));

      // A unit that came back stays on its line while its return stands, and
      // what came back in bulk keeps its place beside the units (S7).
      const returns = (await readStandingReturns(tx, [reservationItemId])).get(reservationItemId);
      const returnedUnitIds = returnedUnitIdsOf(returns ?? []);
      const returnedUnitsRemoved = [...returnedUnitIds].filter(
        (unitId) => !nextUnitIds.has(unitId),
      );
      if (returnedUnitsRemoved.length > 0) {
        return { error: "errors.partialReturn.unitReturned", failedUnitIds: returnedUnitsRemoved };
      }
      if (selectedUnitIds.length + returnedInBulkOf(returns ?? []) > currentItem.quantity) {
        return { error: "errors.partialReturn.tooManyUnits" };
      }
      // The units still out: one that came back holds nothing any more.
      const unitsStillOut = selectedUnitIds.filter((unitId) => !returnedUnitIds.has(unitId));

      const units =
        selectedUnitIds.length > 0
          ? await tx
              .select({
                id: productUnits.id,
                productId: productUnits.productId,
                combinationKey: productUnits.combinationKey,
                attributes: productUnits.attributes,
                identifier: productUnits.identifier,
                lifecycleStatus: productUnits.lifecycleStatus,
              })
              .from(productUnits)
              .where(inArray(productUnits.id, selectedUnitIds))
          : [];
      const unitById = new Map(units.map((unit) => [unit.id, unit]));

      const missingAddedUnitIds = addedUnitIds.filter((unitId) => !unitById.has(unitId));
      if (missingAddedUnitIds.length > 0) {
        return {
          error: "errors.invalidUnits",
          failedUnitIds: missingAddedUnitIds,
        };
      }

      const productMismatchUnitIds = addedUnitIds.filter(
        (unitId) => unitById.get(unitId)?.productId !== currentItem.productId,
      );
      if (productMismatchUnitIds.length > 0) {
        return {
          error: "errors.unitProductMismatch",
          failedUnitIds: productMismatchUnitIds,
        };
      }

      const inactiveAddedUnitIds = addedUnitIds.filter(
        (unitId) => unitById.get(unitId)?.lifecycleStatus !== "active",
      );
      if (inactiveAddedUnitIds.length > 0) {
        return {
          error: "errors.invalidUnits",
          failedUnitIds: inactiveAddedUnitIds,
        };
      }

      const assignmentScope = currentItem.productId
        ? await resolveUnitAssignmentScope(tx, {
            productId: currentItem.productId,
            combinationKey: currentItem.combinationKey,
            selectedAttributes: currentItem.selectedAttributes,
          })
        : null;
      const combinationMismatchUnitIds = addedUnitIds.filter((unitId) => {
        const unit = unitById.get(unitId);
        return (
          assignmentScope !== null &&
          unit !== undefined &&
          !unitMatchesAssignmentScope(assignmentScope, {
            combinationKey: unit.combinationKey,
            attributes: unit.attributes,
          })
        );
      });
      if (combinationMismatchUnitIds.length > 0) {
        return {
          error: "errors.unitCombinationMismatch",
          failedUnitIds: combinationMismatchUnitIds,
        };
      }

      // A pooled line may take units of any combination, so the chosen units
      // must leave each combination enough stock for the lines that booked
      // it specifically. Checked under the product lock, like a checkout.
      if (
        addedUnitIds.length > 0 &&
        assignmentScope?.combinationKey === null &&
        currentItem.productId
      ) {
        const productId = currentItem.productId;
        const checkStock = (bufferMinutes: number) =>
          reserveInventory({
            tx,
            storeId: store.id,
            lockedProductsById,
            lines: [
              {
                lineId: currentItem.id,
                productId,
                // Only the units being assigned are checked: a line booked
                // with an explicit overbooking keeps its uncovered remainder.
                quantity: unitsStillOut.length,
                selectedAttributes: currentItem.selectedAttributes ?? undefined,
                combinationKey: currentItem.combinationKey,
                assignedUnitIds: unitsStillOut,
                pooled: true,
              },
            ],
            window: { start: currentItem.startDate, end: currentItem.endDate },
            turnoverBufferMinutes: bufferMinutes,
            blockingStatuses,
            excludeReservationItemIds: [currentItem.id],
            skipConsumableCheck: true,
            skipRequiredAccessoryCheck: true,
          });
        const strictStock = await checkStock(0);
        if (!strictStock.ok) {
          // The units are valid; the stock is short: another booking needs them.
          return { error: "errors.insufficientCapacity", failedUnitIds: addedUnitIds };
        }
        if (!overrideTurnoverBuffer && turnoverBufferMinutes > 0) {
          const bufferedStock = await checkStock(turnoverBufferMinutes);
          if (!bufferedStock.ok) {
            return {
              error: "errors.turnoverBufferConflict",
              bufferConflict: true,
              failedUnitIds: addedUnitIds,
            };
          }
        }
      }

      if (addedUnitIds.length > 0) {
        const siblingAssignments = await tx
          .select({ productUnitId: reservationItemUnits.productUnitId })
          .from(reservationItemUnits)
          .innerJoin(
            reservationItems,
            eq(reservationItemUnits.reservationItemId, reservationItems.id),
          )
          .where(
            and(
              eq(reservationItems.reservationId, currentItem.reservationId),
              not(eq(reservationItemUnits.reservationItemId, currentItem.id)),
              inArray(reservationItemUnits.productUnitId, addedUnitIds),
            ),
          );
        const siblingAssignedUnitIds = [
          ...new Set(
            siblingAssignments.flatMap((assignment) =>
              assignment.productUnitId ? [assignment.productUnitId] : [],
            ),
          ),
        ];
        if (siblingAssignedUnitIds.length > 0) {
          return {
            error: "errors.invalidUnits",
            failedUnitIds: siblingAssignedUnitIds,
          };
        }

        const rentableUnits = await tx
          .select({ id: productUnits.id })
          .from(productUnits)
          .where(
            and(
              inArray(productUnits.id, addedUnitIds),
              buildUnitRentableDuringPredicate(tx, currentItem.startDate, currentItem.endDate),
            ),
          );
        const rentableUnitIds = new Set(rentableUnits.map((unit) => unit.id));
        const notRentableUnitIds = addedUnitIds.filter((unitId) => !rentableUnitIds.has(unitId));
        if (notRentableUnitIds.length > 0) {
          return {
            error: "errors.invalidUnits",
            failedUnitIds: notRentableUnitIds,
          };
        }

        const busyUnitIds = await findBusyUnitIds(tx, {
          unitIds: addedUnitIds,
          start: currentItem.startDate,
          end: currentItem.endDate,
          blockingStatuses,
          turnoverBufferMinutes,
          excludeReservationItemId: currentItem.id,
        });
        const overlapUnitIds = [...busyUnitIds.entries()]
          .filter(([, reason]) => reason === "overlap")
          .map(([unitId]) => unitId);
        const bufferUnitIds = [...busyUnitIds.entries()]
          .filter(([, reason]) => reason === "buffer")
          .map(([unitId]) => unitId);

        if (overlapUnitIds.length > 0) {
          return {
            error: "errors.invalidUnits",
            failedUnitIds: overrideTurnoverBuffer
              ? overlapUnitIds
              : [...overlapUnitIds, ...bufferUnitIds],
          };
        }

        if (!overrideTurnoverBuffer && bufferUnitIds.length > 0) {
          return {
            error: "errors.turnoverBufferConflict",
            bufferConflict: true,
            failedUnitIds: bufferUnitIds,
          };
        }
      }

      const existingIdentifierByUnitId = new Map(
        existingAssignments.flatMap((assignment) =>
          assignment.productUnitId
            ? [[assignment.productUnitId, assignment.identifierSnapshot]]
            : [],
        ),
      );
      const unitIdentifierById = new Map(units.map((unit) => [unit.id, unit.identifier]));
      const assignmentsToInsert = selectedUnitIds.map((unitId) => ({
        id: nanoid(),
        reservationItemId,
        productUnitId: unitId,
        identifierSnapshot:
          unitIdentifierById.get(unitId) || existingIdentifierByUnitId.get(unitId) || "",
      }));
      const unitEvents: Array<typeof productUnitEvents.$inferInsert> = [
        ...unassignedUnitIds.map((unitId) =>
          buildUnitEvent({
            productUnitId: unitId,
            event: {
              storeId: store.id,
              type: "unassigned",
              actorUserId,
              identifierSnapshot: existingIdentifierByUnitId.get(unitId) || unitId,
              payload: unitEventPayload,
            },
          }),
        ),
        ...addedUnitIds.map((unitId) =>
          buildUnitEvent({
            productUnitId: unitId,
            event: {
              storeId: store.id,
              type: "assigned",
              actorUserId,
              identifierSnapshot: unitIdentifierById.get(unitId) || unitId,
              payload: unitEventPayload,
            },
          }),
        ),
      ];

      await tx
        .delete(reservationItemUnits)
        .where(eq(reservationItemUnits.reservationItemId, reservationItemId));

      if (assignmentsToInsert.length > 0) {
        await tx.insert(reservationItemUnits).values(assignmentsToInsert);
      }

      if (unitEvents.length > 0) {
        await tx.insert(productUnitEvents).values(unitEvents);
      }
      // Other units than the ones prepared: the team checks it again.
      if (addedUnitIds.length > 0 || existingAssignments.length !== selectedUnitIds.length) {
        await clearReservationPreparation(tx, {
          storeId: store.id,
          reservationIds: [item.reservationId],
          reason: "units_changed",
          userId: actorUserId,
        });
      }

      return {
        success: true,
        unitIdentifiers: selectedUnitIds.map(
          (unitId) =>
            unitIdentifierById.get(unitId) || existingIdentifierByUnitId.get(unitId) || unitId,
        ),
      };
    };
    const assignmentResult = await runReservationTransaction(assignUnits, {
      reservationId: item.reservationId,
    });

    if ("error" in assignmentResult && assignmentResult.error) {
      return assignmentResult;
    }

    await logReservationActivity(item.reservationId, "modified", {
      action: selectedUnitIds.length > 0 ? "units_assigned" : "units_unassigned",
      reservationItemId,
      ...(selectedUnitIds.length > 0 ? { unitIdentifiers: assignmentResult.unitIdentifiers } : {}),
    });

    revalidatePath(`/dashboard/reservations/${item.reservationId}`);
    revalidatePath(`/dashboard/products/${item.productId}`);

    return { success: true };
  } catch (error) {
    console.error("Failed to assign units:", error);
    return { error: "errors.assignUnitsFailed" };
  }
}

/**
 * Get available units for assignment to a reservation item.
 */
export async function getAvailableUnitsForReservationItem(reservationItemId: string): Promise<{
  units?: Array<{
    id: string;
    identifier: string;
    notes: string | null;
  }>;
  assigned?: string[];
  error?: string;
}> {
  const store = await getStoreForUser();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  try {
    // 1. Get reservation item details and verify access
    const [item] = await db
      .select({
        id: reservationItems.id,
        productId: reservationItems.productId,
        combinationKey: reservationItems.combinationKey,
        selectedAttributes: reservationItems.selectedAttributes,
        reservationId: reservationItems.reservationId,
        startDate: reservations.startDate,
        endDate: reservations.endDate,
      })
      .from(reservationItems)
      .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
      .where(and(eq(reservationItems.id, reservationItemId), eq(reservations.storeId, store.id)));

    if (!item) {
      return { error: "errors.notFound" };
    }

    // Items without a productId (custom items) cannot have units
    if (!item.productId) {
      return { units: [], assigned: [] };
    }

    // 2. Get available units using the utility
    const { getAvailableUnitsForProduct, getBlockingReservationStatuses } =
      await import("@louez/api/services/unit-availability");
    const blockingStatuses = getBlockingReservationStatuses(
      store.settings?.pendingBlocksAvailability ?? true,
    );
    const turnoverBufferMinutes = store.settings?.turnoverBufferMinutes ?? 0;
    const scope = await resolveUnitAssignmentScope(db, {
      productId: item.productId,
      combinationKey: item.combinationKey,
      selectedAttributes: item.selectedAttributes,
    });
    const availableUnits = await getAvailableUnitsForProduct(
      item.productId,
      item.startDate,
      item.endDate,
      {
        blockingStatuses,
        turnoverBufferMinutes,
        excludeReservationItemId: item.id,
        combinationKey: scope.combinationKey,
        selectedAttributes: scope.selectedAttributes,
      },
    );
    const availableUnitIds = new Set(availableUnits.map((unit) => unit.id));
    let bufferOnlyUnits: Array<{
      id: string;
      identifier: string;
      notes: string | null;
    }> = [];

    if (turnoverBufferMinutes > 0) {
      const unitConditions = [
        eq(productUnits.productId, item.productId),
        eq(productUnits.lifecycleStatus, "active" as const),
        buildUnitRentableDuringPredicate(db, item.startDate, item.endDate),
      ];

      if (scope.combinationKey) {
        unitConditions.push(eq(productUnits.combinationKey, scope.combinationKey));
      }

      const candidateUnits = (
        await db
          .select({
            id: productUnits.id,
            identifier: productUnits.identifier,
            notes: productUnits.notes,
            attributes: productUnits.attributes,
          })
          .from(productUnits)
          .where(and(...unitConditions))
      )
        .filter((unit) => matchesSelectedAttributes(scope.selectedAttributes, unit.attributes))
        .map(({ id, identifier, notes }) => ({ id, identifier, notes }));
      const candidateUnitIds = candidateUnits.map((unit) => unit.id);

      if (candidateUnitIds.length > 0) {
        const busyWithoutBuffer = await findBusyUnitIds(db, {
          unitIds: candidateUnitIds,
          start: item.startDate,
          end: item.endDate,
          blockingStatuses,
          turnoverBufferMinutes: 0,
          excludeReservationItemId: item.id,
        });
        const busyWithBuffer = await findBusyUnitIds(db, {
          unitIds: candidateUnitIds,
          start: item.startDate,
          end: item.endDate,
          blockingStatuses,
          turnoverBufferMinutes,
          excludeReservationItemId: item.id,
        });

        bufferOnlyUnits = candidateUnits.filter((unit) => {
          if (availableUnitIds.has(unit.id) || busyWithoutBuffer.has(unit.id)) {
            return false;
          }

          return busyWithBuffer.get(unit.id) === "buffer";
        });
      }
    }

    // 3. Get currently assigned units for this item
    const assignedUnits = await db
      .select({
        productUnitId: reservationItemUnits.productUnitId,
      })
      .from(reservationItemUnits)
      .where(eq(reservationItemUnits.reservationItemId, reservationItemId));

    // Include currently assigned units in the available list (they're already reserved for this item)
    const assignedUnitIds = assignedUnits.flatMap((assignment) =>
      assignment.productUnitId ? [assignment.productUnitId] : [],
    );
    const currentlyAssignedUnits = await db
      .select({
        id: productUnits.id,
        identifier: productUnits.identifier,
        notes: productUnits.notes,
      })
      .from(productUnits)
      .where(inArray(productUnits.id, assignedUnitIds.length > 0 ? assignedUnitIds : ["__none__"]));

    // Merge available units with currently assigned (avoiding duplicates)
    for (const unit of bufferOnlyUnits) {
      availableUnitIds.add(unit.id);
    }
    const allUnits = [
      ...availableUnits,
      ...bufferOnlyUnits,
      ...currentlyAssignedUnits.filter((u) => !availableUnitIds.has(u.id)),
    ].sort((a, b) => a.identifier.localeCompare(b.identifier, "en"));

    return {
      units: allUnits.map((u) => ({
        id: u.id,
        identifier: u.identifier,
        notes: u.notes,
      })),
      assigned: assignedUnitIds,
    };
  } catch (error) {
    console.error("Failed to get available units:", error);
    return { error: "errors.getAvailableUnitsFailed" };
  }
}
