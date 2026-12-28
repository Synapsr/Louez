import { and, eq, inArray, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  acceptReservationContract,
  lockMarketplaceBookability,
  MARKETPLACE_CHANNEL_UNPUBLISHED_ERROR,
  validateRequiredAccessoryLines,
} from "@louez/api/services";
import { saveCustomerFieldValues } from "@louez/api/services/customer-fields";
import { saveReservationItemDetails } from "@louez/api/services/customer-fields-online";
import { saveCustomerProfileValues } from "@louez/api/services/customer-profile-fields";
import {
  storePickupDayUnbilled,
  toLineInstants,
  type PricingCatalog,
} from "@louez/api/services/catalogue-line-pricing";
import { loadPricingCatalog } from "@louez/api/services/pricing-catalog";
import { changeSystemReservationStatus } from "@louez/api/services/system-reservation-status";
import {
  aiAdvisorConversations,
  changeReservationStatus,
  db,
  excludeTestReservations,
  getBlockingReservationStatuses,
  findStoreTestReservation,
  insertReservation,
  isDemoStore,
  isPaymentReceiptSql,
  lockReservationOnlyInTransaction,
  payments,
  productAccessories,
  products,
  reservationActivity,
  reservationItems,
  reservations,
  runReservationTransaction,
  shareStoreRow,
  stores,
  toWholeSeconds,
  type ReservationBillingEffect,
  type ReservationInsertValues,
  type ReservationOnlyLock,
  type ReservationTransaction,
  type Transaction,
} from "@louez/db";
import {
  STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
  type ProductSnapshot,
  type StoreSettings,
} from "@louez/types";
import {
  resolveCustomerProfileSettings,
  type CreateReservationCustomerInput,
} from "@louez/validations";
import {
  advisorValidationCovers,
  isMarketplaceBooking,
  lateFeeRuleOfBooking,
  normalizeCurrency,
  storeTimezone,
  validateStripePaymentAmount,
  type LineChoice,
} from "@louez/utils";

import { env } from "@/env";
import {
  createReservationInstantAccessUrl,
  INSTANT_ACCESS_SHORT_TTL_MS,
} from "@/lib/customer-auth/instant-access";
import { isAdvisorReachableForStore } from "@/lib/ai/advisor/eligibility";
import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { checkReservationGate } from "@/lib/billing/reservation-gate";
import { captureDemoEvent, demoAnalyticsEvents } from "@/lib/demo/demo-analytics";
import { withDemoVisitorContact } from "@/lib/demo/demo-checkout";
import { isDemoVerticalKey } from "@/lib/demo/verticals/types";
import { renterGateRefusalParams } from "@/lib/billing/reservation-gate-error";
import { timingSafeEqualStrings } from "@/lib/catalog-auth";
import { describeWebhookError } from "@/app/api/webhooks/stripe/connect/webhook-error";
import { log } from "@/lib/evlog";
import { signedDocumentsPort } from "@/lib/signing/signed-documents-port";
import { getEffectiveReservationMode } from "@/lib/reservation-mode";
import { normalizePhoneNumber } from "@/lib/sms/phone";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { getStripe } from "@/lib/stripe/client";
import {
  isTestReservationConflict,
  TEST_RESERVATION_EXISTS_ERROR,
  testPaymentPath,
} from "@/lib/test-reservations/checkout";

import { applyPromoCode, consumePromoCode, type AppliedPromoCode } from "./apply-promo-code";
import { checkoutSessionAccount } from "./checkout-session-account";
import {
  captureReservationCreated,
  notifyRequestReceived,
  runAfterResponse,
  runPostCreationEffects,
} from "./post-creation-effects";
import {
  catalogueLineValues,
  computeReservationTotals,
  getReservationItemTaxFields,
  INSURANCE_TAX_LINE_ID,
  priceCart,
  type PricedCart,
  type ReservationTotals,
} from "@louez/api/services/price-cart";
import { freeDeliverySubtotal } from "@louez/api/services/reservation-totals";
import { generateUniqueReservationNumber } from "@louez/api/services/reservation-number";
import { failReservation, type ReservationFailure } from "@louez/api/services/reservation-failure";

import type {
  CreateReservationRequest,
  CreateReservationResult,
  QuoteReservationRequest,
  QuoteReservationResult,
  ReservationSource,
} from "./reservation.types";
import {
  getReservationLineKey,
  lockReservationProducts,
  preflightStock,
  reserveInventory,
} from "@louez/api/services/reservation-inventory";
import { bookedChoiceOf, openChoiceOf, toInventoryLine } from "./util.booked-choice";
import {
  confirmDelivery,
  resolveDelivery,
  validateDeliveryMinimumOrder,
  type ResolvedDelivery,
} from "./resolve-delivery";
import { resolveTulipInsurance, type TulipInsuranceResolution } from "./resolve-tulip-insurance";
import { resumeCheckoutPayment } from "./resume-checkout-payment";
import { startCheckoutPayment } from "./start-checkout-payment";
import { getCheckoutChargeAmount } from "./build-stripe-line-items";
import {
  buildReservationBillingSnapshot,
  resolveCustomerCompanyIdentity,
  type CustomerCompanyIdentity,
} from "./billing-snapshot";
import {
  NO_CHECKOUT_CUSTOMER_FIELDS,
  prepareCheckoutCustomerFields,
  type CheckoutCustomerFields,
} from "./checkout-customer-fields";
import { upsertCustomer } from "./upsert-customer";
import {
  isSamePendingCheckout,
  matchPendingCheckoutItems,
  type PendingCheckoutItem,
  type PendingCheckoutReservation,
} from "./util.pending-checkout";
import {
  getRentalWindow,
  validateRentalDuration,
  validateRentalWindow,
  type RentalWindow,
} from "./validate-rental-window";

const NANOID_21_REGEX = /^[A-Za-z0-9_-]{21}$/;
const INSURANCE_ITEM_NAME = "Garantie casse/vol";
const EMPTY_CUSTOMER: CreateReservationCustomerInput = { email: "", firstName: "", lastName: "" };

type StoreRow = typeof stores.$inferSelect;

type AdvisorConversation = {
  id: string;
  reservationId: string | null;
};

interface PreparedReservation {
  store: StoreRow;
  storeCountry: string;
  window: RentalWindow;
  /** Unbilled evening pickup, as the store's rule decides it for the window. */
  pickupDayUnbilled: boolean;
  catalog: PricingCatalog;
  cart: PricedCart;
  delivery: ResolvedDelivery;
  insurance: TulipInsuranceResolution;
  promo: AppliedPromoCode | null;
  totals: ReservationTotals;
  customerPhone: string | null;
  companyIdentity: CustomerCompanyIdentity;
  advisorConversation: AdvisorConversation | null;
  /** Custom field values the web checkout asked, validated; nothing for trusted callers. */
  checkoutFields: CheckoutCustomerFields;
}

type PrepareInput = QuoteReservationRequest & {
  customer: CreateReservationCustomerInput;
  /** The channel a booking came through; a quote has none. */
  salesChannel?: CreateReservationRequest["salesChannel"];
  advisorConversationId?: string;
  clientAmounts: { subtotal: number; deposit: number; total: number } | null;
  customerFields?: CreateReservationRequest["customerFields"];
  itemDetails?: CreateReservationRequest["itemDetails"];
  profileFields?: CreateReservationRequest["profileFields"];
  testMode?: CreateReservationRequest["testMode"];
};

const getErrorKey = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message.startsWith("errors.") ? error.message : fallback;

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const differs = (left: number, right: number): boolean => Math.abs(left - right) > 0.01;

/** The subtotal a minimum order for delivery is checked on: net of the promo discount. */
const deliveryEligibleSubtotal = (cart: PricedCart, promo: AppliedPromoCode | null): number =>
  Math.round((cart.subtotal - (promo?.discountAmount ?? 0)) * 100) / 100;

/** Marketplace reservations (and any supplied id) need the shared secret. */
const checkMarketplaceCapability = async (
  request: Pick<CreateReservationRequest, "source" | "reservationId" | "marketplaceSecret">,
): Promise<ReservationFailure | null> => {
  const usesCapability = request.source === "marketplace" || request.reservationId !== undefined;
  if (
    usesCapability &&
    (request.source !== "marketplace" ||
      !env.MARKETPLACE_CATALOG_SECRET ||
      !request.marketplaceSecret ||
      !(await timingSafeEqualStrings(env.MARKETPLACE_CATALOG_SECRET, request.marketplaceSecret)))
  ) {
    return failReservation("errors.invalidData");
  }
  if (request.reservationId !== undefined && !NANOID_21_REGEX.test(request.reservationId)) {
    return failReservation("errors.invalidData");
  }
  return null;
};

/**
 * Advisor gate: when the store REQUIRES advisor validation and the advisor is
 * reachable, the referenced conversation must have validated this exact cart.
 * Inert when the advisor is inactive: a checkout is never blocked by an
 * absent advisor.
 */
const resolveAdvisorConversation = async ({
  store,
  conversationId,
  lines,
  window,
}: {
  store: StoreRow;
  conversationId: string | undefined;
  lines: Array<{ productId: string; quantity: number }>;
  window: RentalWindow;
}): Promise<{ ok: true; conversation: AdvisorConversation | null } | ReservationFailure> => {
  if (conversationId !== undefined && !NANOID_21_REGEX.test(conversationId)) {
    return failReservation("errors.invalidData");
  }

  const conversation = conversationId
    ? ((await db.query.aiAdvisorConversations.findFirst({
        where: and(
          eq(aiAdvisorConversations.id, conversationId),
          eq(aiAdvisorConversations.storeId, store.id),
        ),
        columns: { id: true, validatedAt: true, validatedCart: true, reservationId: true },
      })) ?? null)
    : null;

  if (store.aiAdvisorSettings?.mode === "required" && (await isAdvisorReachableForStore(store))) {
    const isValidated =
      conversation?.validatedAt != null &&
      advisorValidationCovers(conversation.validatedCart, {
        items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        startDate: window.start.toISOString(),
        endDate: window.end.toISOString(),
      });
    if (!isValidated) {
      return failReservation("errors.advisorValidationRequired");
    }
  }

  return {
    ok: true,
    conversation: conversation
      ? { id: conversation.id, reservationId: conversation.reservationId }
      : null,
  };
};

/** Mismatches between client estimates and server prices are monitored, never trusted. */
const logClientAmountMismatches = ({
  source,
  storeId,
  cart,
  lines,
  clientAmounts,
  deliveryFee,
}: {
  source: ReservationSource;
  storeId: string;
  cart: PricedCart;
  lines: Array<{ productId: string; quantity: number; unitPrice: number }>;
  clientAmounts: { subtotal: number; deposit: number; total: number };
  deliveryFee: number;
}): void => {
  // The phone receptionist passes flat base prices it cannot pre-compute:
  // a mismatch there is expected, not a fraud signal.
  if (source === "phone") return;

  if (source === "online") {
    cart.lines.forEach((priced, index) => {
      const line = lines[index];
      const clientSubtotal =
        line.unitPrice * line.quantity * (priced.pricingKind === "fixed" ? 1 : priced.duration);
      if (differs(clientSubtotal, priced.subtotal)) {
        log.warn({
          security: {
            event: "price_mismatch",
            storeId,
            productId: line.productId,
            clientSubtotal,
            serverSubtotal: priced.subtotal,
          },
        });
      }
    });
  }

  // Client `total` excludes the deposit and includes the delivery fee.
  const serverComparableTotal = cart.subtotal + deliveryFee;
  if (
    differs(clientAmounts.subtotal, cart.subtotal) ||
    differs(clientAmounts.deposit, cart.totalDeposit) ||
    differs(clientAmounts.total, serverComparableTotal)
  ) {
    log.warn({
      security: {
        event: "amount_mismatch",
        storeId,
        clientSubtotal: clientAmounts.subtotal,
        serverSubtotal: cart.subtotal,
        clientDeposit: clientAmounts.deposit,
        serverDeposit: cart.totalDeposit,
        clientTotal: clientAmounts.total,
        serverTotal: serverComparableTotal,
        serverDeliveryFee: deliveryFee,
      },
    });
  }
};

/**
 * Everything before the write: validations, catalog pricing, delivery,
 * insurance, promo and totals. Shared by the quote and the creation so a
 * phone caller hears the exact amount that would be booked.
 */
const prepareReservation = async (
  input: PrepareInput,
): Promise<{ ok: true; prepared: PreparedReservation } | ReservationFailure> => {
  const store = await db.query.stores.findFirst({ where: eq(stores.id, input.storeId) });
  if (!store) {
    return failReservation("errors.storeNotFound");
  }
  const settings: StoreSettings | null = store.settings;
  const storeCountry = settings?.country || "FR";

  const customerPhone = input.customer.phone
    ? normalizePhoneNumber(input.customer.phone, settings?.country)
    : null;
  if (input.customer.phone && !customerPhone) {
    return failReservation("errors.invalidData");
  }

  const companyIdentity = resolveCustomerCompanyIdentity(input.customer, storeCountry);
  if (!companyIdentity) {
    return failReservation("errors.invalidData");
  }

  const items = toLineInstants(input.items, settings?.timezone);
  if (!items) {
    return failReservation("errors.invalidData");
  }
  const window = getRentalWindow(items);

  const advisor = await resolveAdvisorConversation({
    store,
    conversationId: input.advisorConversationId,
    lines: items,
    window,
  });
  if (!advisor.ok) return advisor;

  const windowCheck = validateRentalWindow({ window, settings });
  if (!windowCheck.ok) return windowCheck;

  const productIds = [...new Set(items.map((item) => item.productId))];
  const catalog = await loadPricingCatalog(db, {
    storeId: store.id,
    productIds,
    timezone: settings?.timezone,
    durationRounding: settings?.durationRounding,
  });
  if (catalog.size !== productIds.length) {
    return failReservation("errors.productNotFound");
  }

  const requiredAccessories = await db
    .select({
      parentProductId: productAccessories.productId,
      accessoryProductId: productAccessories.accessoryId,
      quantity: productAccessories.quantity,
    })
    .from(productAccessories)
    .innerJoin(products, eq(productAccessories.productId, products.id))
    .where(
      and(
        eq(products.storeId, store.id),
        eq(productAccessories.required, true),
        inArray(productAccessories.productId, productIds),
      ),
    );
  const accessoryCheck = validateRequiredAccessoryLines({
    lines: items,
    requiredAccessories,
  });
  if (!accessoryCheck.valid) {
    return failReservation("errors.requiredAccessoriesMissing", undefined, {
      code: "required_accessories_missing",
      missingAccessories: accessoryCheck.missing,
    });
  }

  const hasDurationProduct = [...catalog.values()].some(
    (product) => product.pricingKind === "duration",
  );
  const durationCheck = validateRentalDuration({ window, settings, hasDurationProduct });
  if (!durationCheck.ok) return durationCheck;

  const stockCheck = await preflightStock(db, catalog, items);
  if (!stockCheck.ok) return stockCheck;

  // Whether the pickup day is billed is the store's rule, never the
  // customer's; a marketplace booking, made by the marketplace or through the
  // storefront it links to, bills its pickup day.
  const pickupDayUnbilled =
    !isMarketplaceBooking(input) && storePickupDayUnbilled(items, settings);
  const priced = priceCart({
    catalog,
    lines: items.map((item) => ({ ...item, pickupDayUnbilled })),
  });
  if (!priced.ok) {
    return failReservation("errors.productNotFound");
  }
  const cart = priced.cart;

  // What the checkout asks is re-resolved here, never trusted from the client.
  // Trusted callers (marketplace, phone) are asked nothing.
  const checkoutFields =
    input.source === "online"
      ? await prepareCheckoutCustomerFields({
          storeId: store.id,
          customer: input.customer,
          items,
          customerFields: input.customerFields,
          itemDetails: input.itemDetails,
          profileFields: input.profileFields,
          profileSettings: resolveCustomerProfileSettings(settings?.customerProfile),
          productNameOf: (productId) => catalog.get(productId)?.name ?? "",
        })
      : { ok: true as const, fields: NO_CHECKOUT_CUSTOMER_FIELDS };
  if (!checkoutFields.ok) return checkoutFields;

  // Every product of the cart, required accessories included: each one's
  // delivery mode as stored, whatever the client says.
  const deliveryProducts = await db
    .select({ id: products.id, name: products.name, deliveryMode: products.deliveryMode })
    .from(products)
    .where(and(eq(products.storeId, store.id), inArray(products.id, productIds)));
  const deliveryResult = await resolveDelivery({
    store,
    settings: settings?.delivery,
    delivery: input.delivery,
    products: deliveryProducts,
    subtotal: freeDeliverySubtotal(cart.lines),
  });
  if (!deliveryResult.ok) return deliveryResult;
  const delivery = deliveryResult.delivery;

  if (input.clientAmounts) {
    if (
      input.source === "marketplace" &&
      (differs(input.clientAmounts.subtotal, cart.subtotal) ||
        differs(input.clientAmounts.deposit, cart.totalDeposit) ||
        differs(input.clientAmounts.total, cart.subtotal + delivery.fee))
    ) {
      return failReservation("errors.priceChanged");
    }
    logClientAmountMismatches({
      source: input.source,
      storeId: store.id,
      cart,
      lines: items,
      clientAmounts: input.clientAmounts,
      deliveryFee: delivery.fee,
    });
  }

  let insurance: TulipInsuranceResolution;
  try {
    insurance = await resolveTulipInsurance({
      storeId: store.id,
      customer: input.customer,
      items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      startDate: window.start,
      endDate: window.end,
      tulipInsuranceOptIn: input.tulipInsuranceOptIn,
      fallbackCountry: storeCountry,
      // A test checkout is never insured: Tulip is never asked for it.
      testReservation: input.testMode !== undefined,
    });
  } catch (error) {
    return failReservation(getErrorKey(error, "errors.tulipQuoteFailed"));
  }

  let promo: AppliedPromoCode | null = null;
  if (input.promoCode) {
    const evaluation = await applyPromoCode(db, {
      storeId: store.id,
      code: input.promoCode,
      subtotal: cart.subtotal,
      discountableSubtotal: cart.lines.reduce(
        (sum, line) => sum + (line.promotion ? 0 : line.subtotal),
        0,
      ),
    });
    if (!evaluation.ok) {
      return failReservation(evaluation.error, evaluation.params);
    }
    promo = evaluation;
  }

  const discountAmount = promo?.discountAmount ?? 0;
  const minimumOrderCheck = validateDeliveryMinimumOrder(
    delivery,
    deliveryEligibleSubtotal(cart, promo),
  );
  if (!minimumOrderCheck.ok) return minimumOrderCheck;

  const totals = computeReservationTotals({
    lines: cart.lines,
    insuranceAmount: insurance.amount,
    discountAmount,
    deliveryFee: delivery.fee,
    totalDeposit: cart.totalDeposit,
    taxSettings: settings?.tax,
    // The currency the reservation is written in: the tax and totals in its minor unit.
    currency: normalizeCurrency(settings?.currency),
  });

  return {
    ok: true,
    prepared: {
      store,
      storeCountry,
      window,
      pickupDayUnbilled,
      catalog,
      cart,
      delivery,
      insurance,
      promo,
      totals,
      customerPhone,
      companyIdentity,
      advisorConversation: advisor.conversation,
      checkoutFields: checkoutFields.fields,
    },
  };
};

/**
 * Authoritative amounts for a cart WITHOUT creating anything (phone
 * receptionist). Runs the same validations as a booking.
 */
export const quoteReservation = async (
  request: QuoteReservationRequest,
): Promise<QuoteReservationResult> => {
  try {
    const result = await prepareReservation({
      ...request,
      customer: request.customer ?? EMPTY_CUSTOMER,
      clientAmounts: null,
    });
    if (!result.ok) return result;

    const { totals, store } = result.prepared;
    return {
      ok: true,
      quote: {
        subtotal: totals.subtotal,
        discount: totals.discount,
        deposit: totals.deposit,
        deliveryFee: totals.deliveryFee,
        total: totals.total,
        currency: store.settings?.currency ?? "EUR",
      },
    };
  } catch (error) {
    log.error("reservation", `quote failed: ${describeError(error)}`);
    return failReservation("errors.createReservationError");
  }
};

type WriteResult =
  | {
      ok: true;
      replay: false;
      /** The pending reservation of a previous attempt carries this checkout. */
      reused: boolean;
      reservationId: string;
      reservationNumber: string;
      customerId: string;
      customerEmail: string;
      /** The currency written on the reservation: a reused one keeps its own. */
      currency: string | null;
    }
  | {
      ok: true;
      replay: true;
      reservationId: string;
      reservationNumber: string;
      customerId: string;
      customerEmail: string;
    }
  | ReservationFailure;

/** A checkout always starts pending: payment or the merchant confirms it. */
type ReservationValues = Omit<ReservationInsertValues, "id" | "number" | "status"> & {
  status: "pending";
};
type ReservationItemValues = Omit<typeof reservationItems.$inferInsert, "reservationId">;

/**
 * The pending online reservation a web customer left behind when they backed
 * out of Stripe, as long as it is still theirs to resume: same store, same
 * email, still pending, nothing paid. A stranger's id (or a stale one) is
 * simply ignored and the checkout runs as a fresh booking.
 */
interface ResumableCheckout {
  id: string;
  number: string;
  /** Frozen when the pending reservation was first written. */
  currency: string | null;
  reservation: PendingCheckoutReservation;
  items: (PendingCheckoutItem & { id: string })[];
}

const findResumableCheckout = async (
  storeId: string,
  reservationId: string,
  customerEmail: string,
): Promise<ResumableCheckout | null> => {
  const existing = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.id, reservationId),
      eq(reservations.storeId, storeId),
      eq(reservations.status, "pending"),
      eq(reservations.source, "online"),
      // A test reservation is never taken over by a real checkout.
      excludeTestReservations(),
    ),
    with: {
      customer: { columns: { email: true } },
      items: true,
      payments: { columns: { type: true, status: true } },
    },
  });
  if (!existing) return null;
  if (existing.customer.email.trim().toLowerCase() !== customerEmail.trim().toLowerCase()) {
    return null;
  }
  if (
    existing.payments.some((payment) => payment.type === "rental" && payment.status === "completed")
  ) {
    return null;
  }
  return {
    id: existing.id,
    number: existing.number,
    currency: existing.currency,
    reservation: existing,
    items: existing.items,
  };
};

/** Marketplace replay: the same id already written by a previous attempt. */
const findMarketplaceReplay = async (
  tx: Transaction,
  storeId: string,
  reservationId: string,
): Promise<Extract<WriteResult, { replay: true }> | ReservationFailure | null> => {
  const existing = await tx.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    columns: { id: true, storeId: true, customerId: true, number: true, source: true },
    with: { customer: { columns: { email: true } } },
  });
  if (!existing) return null;
  if (existing.storeId !== storeId || existing.source !== "marketplace") {
    return failReservation("errors.invalidData");
  }
  return {
    ok: true,
    replay: true,
    reservationId: existing.id,
    reservationNumber: existing.number,
    customerId: existing.customerId,
    customerEmail: existing.customer.email,
  };
};

/** The products of the checkout, as read under their locks. */
type LockedProductImages = ReadonlyMap<string, Pick<typeof products.$inferSelect, "images">>;

/**
 * Server-built snapshot, same content the web checkout always stored: the
 * name and the cover image only (no rich-text description in the row). The
 * cover is the locked product's, never the catalog read before the
 * transaction: a photo the product dropped meanwhile may be deleted already.
 */
const buildProductSnapshot = (
  catalog: PricingCatalog,
  lockedProducts: LockedProductImages,
  item: CreateReservationRequest["items"][number],
  choice: LineChoice,
): ProductSnapshot => ({
  name: catalog.get(item.productId)?.name ?? "",
  description: null,
  images: lockedProducts.get(item.productId)?.images?.slice(0, 1) ?? [],
  combinationKey: choice.combinationKey,
  selectedAttributes: choice.selectedAttributes,
});

/** The `reservations` row for this checkout, id and number aside. */
const buildReservationValues = (
  request: CreateReservationRequest,
  prepared: PreparedReservation,
  customerId: string,
): ReservationValues => {
  const { store, delivery, insurance, promo, totals, window } = prepared;
  const outboundLeg = delivery.outboundLeg;
  const returnLeg = delivery.returnLeg;

  return {
    storeId: store.id,
    customerId,
    status: "pending",
    startDate: window.start,
    endDate: window.end,
    pickupDayUnbilled: prepared.pickupDayUnbilled,
    // The zone its days were priced in: a store that changes its own changes no price.
    pricingTimezone: storeTimezone(store.settings?.timezone),
    // The rule the customer was shown, whatever the store changes later.
    lateFeeRule: lateFeeRuleOfBooking(store.settings, request),
    subtotalAmount: totals.subtotal.toFixed(2),
    depositAmount: totals.deposit.toFixed(2),
    totalAmount: totals.total.toFixed(2),
    subtotalExclTax: totals.subtotalExclTax?.toFixed(2) ?? null,
    taxAmount: totals.taxAmount?.toFixed(2) ?? null,
    taxRate: totals.taxRate?.toFixed(2) ?? null,
    // The facts it was priced with (slice 9).
    taxDisplayMode: totals.displayMode,
    customerNotes: request.customerNotes || null,
    source: request.source,
    salesChannel: request.salesChannel ?? null,
    // Frozen at creation: the store can change its currency later (billing contract Q4).
    currency: normalizeCurrency(store.settings?.currency),
    billingSnapshot: buildReservationBillingSnapshot(request.customer, prepared.companyIdentity),
    outboundMethod: outboundLeg?.method || "store",
    returnMethod: returnLeg?.method || "store",
    deliveryOption: delivery.hasAnyDelivery ? "delivery" : "pickup",
    deliveryAddress: delivery.hasOutboundDelivery ? (outboundLeg?.address ?? null) : null,
    deliveryCity: delivery.hasOutboundDelivery ? (outboundLeg?.city ?? null) : null,
    deliveryPostalCode: delivery.hasOutboundDelivery ? (outboundLeg?.postalCode ?? null) : null,
    deliveryCountry: delivery.hasOutboundDelivery ? (outboundLeg?.country ?? null) : null,
    deliveryLatitude: delivery.hasOutboundDelivery
      ? (outboundLeg?.latitude?.toString() ?? null)
      : null,
    deliveryLongitude: delivery.hasOutboundDelivery
      ? (outboundLeg?.longitude?.toString() ?? null)
      : null,
    deliveryDistanceKm: delivery.outboundDistanceKm?.toFixed(3) ?? null,
    deliveryFee: totals.deliveryFee.toFixed(2),
    tulipInsuranceOptIn: insurance.appliedOptIn,
    tulipInsuranceAmount: insurance.amount > 0 ? insurance.amount.toFixed(2) : null,
    promoCodeId: promo?.promoCodeId ?? null,
    discountAmount: totals.discount.toFixed(2),
    promoCodeSnapshot: promo?.snapshot ?? null,
    returnAddress: delivery.hasReturnDelivery ? (returnLeg?.address ?? null) : null,
    returnCity: delivery.hasReturnDelivery ? (returnLeg?.city ?? null) : null,
    returnPostalCode: delivery.hasReturnDelivery ? (returnLeg?.postalCode ?? null) : null,
    returnCountry: delivery.hasReturnDelivery ? (returnLeg?.country ?? null) : null,
    returnLatitude:
      delivery.hasReturnDelivery && returnLeg?.latitude != null
        ? returnLeg.latitude.toString()
        : null,
    returnLongitude:
      delivery.hasReturnDelivery && returnLeg?.longitude != null
        ? returnLeg.longitude.toString()
        : null,
    returnDistanceKm: delivery.returnDistanceKm?.toFixed(3) ?? null,
    deliveryDistanceUnit: delivery.distanceUnit,
    pickupLocationId: delivery.pickupLocation?.locationId ?? null,
    returnLocationId: delivery.returnLocation?.locationId ?? null,
    pickupLocationSnapshot: delivery.pickupLocation?.snapshot ?? null,
    returnLocationSnapshot: delivery.returnLocation?.snapshot ?? null,
  };
};

/** The `reservation_items` rows: one per cart line, plus the insurance line. */
const buildReservationItemValues = (
  request: CreateReservationRequest,
  prepared: PreparedReservation,
  lockedProducts: LockedProductImages,
  choices: LineChoice[],
): ReservationItemValues[] => {
  const { cart, insurance, totals } = prepared;

  const lines = request.items.map((item, index): ReservationItemValues => {
    const line = cart.lines[index];
    const choice = choices[index] ?? { combinationKey: null, selectedAttributes: null };
    const tax = getReservationItemTaxFields(totals, line, index);

    return {
      productId: item.productId,
      isCustomItem: false,
      quantity: item.quantity,
      // Its prices, breakdown (the promotion included, slice 9) and tax figures, as every creator stores them.
      ...catalogueLineValues(prepared.catalog.get(line.productId), line, tax),
      productSnapshot: buildProductSnapshot(prepared.catalog, lockedProducts, item, choice),
      combinationKey: choice.combinationKey,
      selectedAttributes: choice.selectedAttributes,
    };
  });

  if (insurance.amount > 0) {
    const insuranceTax = totals.taxEnabled
      ? totals.taxByLineId.get(INSURANCE_TAX_LINE_ID)
      : undefined;
    lines.push({
      productId: null,
      isCustomItem: true,
      quantity: 1,
      unitPrice: insurance.amount.toFixed(2),
      depositPerUnit: "0.00",
      totalPrice: insurance.amount.toFixed(2),
      taxRate: insuranceTax?.taxRate?.toFixed(2) ?? null,
      taxAmount: insuranceTax?.taxAmount.toFixed(2) ?? null,
      priceExclTax: insuranceTax?.amountExclTax.toFixed(2) ?? null,
      totalExclTax: insuranceTax?.amountExclTax.toFixed(2) ?? null,
      // Insurance carries no VAT, whatever the store's settings.
      taxExempt: true,
      productSnapshot: {
        name: INSURANCE_ITEM_NAME,
        description: null,
        images: [],
      },
    });
  }

  return lines;
};

/**
 * The checkout's legs checked again under the locks (`confirmDelivery`),
 * never from what the checkout read before them: each product's delivery mode
 * as its lock reads it, and the store's delivery settings and coordinates read
 * again while its row is held. A product switched to pickup or delivery, or a
 * store that turned its delivery off, moved, narrowed its radius or changed
 * its tariff or minimum order since the checkout was priced, counts; no route
 * is measured again in the transaction. Exported for its database test.
 */
export const recheckDeliveryUnderLocks = async (
  tx: Transaction,
  {
    storeId,
    ...params
  }: { storeId: string } & Omit<Parameters<typeof confirmDelivery>[0], "store">,
): Promise<{ ok: true } | ReservationFailure> => {
  const [store] = await tx
    .select({ settings: stores.settings, latitude: stores.latitude, longitude: stores.longitude })
    .from(stores)
    .where(eq(stores.id, storeId));
  if (!store) return failReservation("errors.storeNotFound");
  return confirmDelivery({ store, ...params });
};

/**
 * Locks the checkout being resumed and checks it again: still pending, nothing
 * paid. It was read before the transaction, and the webhook may have paid it
 * since. Then this is a fresh booking, and the stock check counts the paid one.
 * A payment claimed later waits for this write. The checkout's products are
 * locked already: the resumed reservation takes the reservation-only lock,
 * which allows no stock move, and none of its own products. Exported for its
 * database test.
 */
export const lockResumableCheckout = async <Checkout extends { id: string }>(
  tx: Transaction,
  owner: ReservationTransaction,
  storeId: string,
  resumable: Checkout | null,
): Promise<(Checkout & { lock: ReservationOnlyLock }) | null> => {
  if (!resumable) return null;
  const lock = await lockReservationOnlyInTransaction(owner, {
    reservationId: resumable.id,
    storeId,
  });
  const [locked] = await tx
    .select({ status: reservations.status })
    .from(reservations)
    .where(and(eq(reservations.id, resumable.id), eq(reservations.storeId, storeId)))
    .for("update");
  if (locked?.status !== "pending") return null;
  // A locking read sees the latest claim, not the transaction's snapshot.
  const [paid] = await tx
    .select({ id: payments.id })
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, resumable.id),
        eq(payments.type, "rental"),
        eq(payments.status, "completed"),
      ),
    )
    .limit(1)
    .for("share");
  return paid ? null : { ...resumable, lock };
};

/**
 * The customer changed their cart after backing out of Stripe: the earlier
 * pending reservation is replaced by the new one, in the same transaction,
 * so it stops holding stock and the owner never sees two open bookings.
 * The caller holds its lock (`lockResumableCheckout`), so it is still pending:
 * a refusal throws and rolls the write back rather than overbook.
 * Returns the Stripe sessions left open, each with the account its payment row
 * names, to expire once the write is safe, and the fee effects to run after
 * commit. Exported for its database test.
 */
export const supersedePendingCheckout = async (
  tx: Transaction,
  lock: ReservationOnlyLock,
  replacementId: string,
): Promise<{ sessions: SupersededSession[]; effects: ReservationBillingEffect[] }> => {
  const change = await changeReservationStatus(tx, {
    lock,
    reservationId: lock.reservationId,
    storeId: lock.storeId,
    to: "cancelled",
    actor: "customer",
    actorUserId: null,
    expectedFrom: "pending",
    activity: {
      metadata: { reason: "superseded", supersededBy: replacementId, source: "online" },
    },
  });
  if (!change.changed) {
    throw new Error(`Could not supersede checkout ${lock.reservationId}: ${change.reason}`);
  }

  const openPayments = await tx
    .select({
      id: payments.id,
      stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
      stripeAccountId: payments.stripeAccountId,
    })
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, lock.reservationId),
        eq(payments.type, "rental"),
        eq(payments.status, "pending"),
        // Money on its way in only: a refund still pending at Stripe is left as it is.
        isPaymentReceiptSql(),
      ),
    );

  if (openPayments.length > 0) {
    await tx
      .update(payments)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        inArray(
          payments.id,
          openPayments.map((payment) => payment.id),
        ),
      );
  }

  return {
    sessions: openPayments.flatMap((payment) =>
      payment.stripeCheckoutSessionId
        ? [{ sessionId: payment.stripeCheckoutSessionId, stripeAccountId: payment.stripeAccountId }]
        : [],
    ),
    effects: change.effects,
  };
};

/** The checkout's per-unit details, written onto the rows of their cart lines. */
const saveCheckoutItemDetails = async (
  tx: Transaction,
  params: {
    storeId: string;
    reservationId: string;
    /** Reservation item id of each cart line, in cart order. */
    itemIdByLine: readonly (string | null)[];
    itemDetails: CheckoutCustomerFields["itemDetails"];
  },
): Promise<void> => {
  await saveReservationItemDetails(tx, {
    storeId: params.storeId,
    reservationId: params.reservationId,
    items: params.itemDetails.flatMap((line) => {
      const reservationItemId = params.itemIdByLine[line.lineIndex];
      return reservationItemId
        ? [
            {
              reservationItemId,
              managedDefinitionIds: line.managedDefinitionIds,
              managesParticipantName: true,
              units: line.units,
            },
          ]
        : [];
    }),
  });
};

/** A superseded checkout's Stripe session, and the account its payment row names. */
interface SupersededSession {
  readonly sessionId: string;
  readonly stripeAccountId: string | null;
}

/**
 * Best effort: a superseded session the customer could still pay is closed, on the
 * account it was created on, even one the store has left since (the store's, for a
 * row that names none). A session not closed is logged with its account: already
 * expired or completed, or left open until Stripe expires it.
 */
const expireCheckoutSessions = (
  storeAccountId: string | null,
  sessions: readonly SupersededSession[],
): void => {
  if (sessions.length === 0) return;
  runAfterResponse(async () => {
    for (const { sessionId, stripeAccountId: recordedAccountId } of sessions) {
      const stripeAccountId = checkoutSessionAccount({ recordedAccountId, storeAccountId });
      if (!stripeAccountId) {
        log.warn({
          checkout: { event: "superseded_session_not_expired", sessionId, reason: "no_account" },
        });
        continue;
      }
      try {
        await getStripe().checkout.sessions.expire(sessionId, { stripeAccount: stripeAccountId });
      } catch (error) {
        log.warn({
          checkout: {
            event: "superseded_session_not_expired",
            sessionId,
            stripeAccountId,
            ...describeWebhookError(error),
          },
        });
      }
    }
  });
};

const writeReservation = async (
  request: CreateReservationRequest,
  prepared: PreparedReservation,
  resumable: ResumableCheckout | null,
): Promise<WriteResult> => {
  const { store, promo, window, checkoutFields } = prepared;
  const settings: StoreSettings | null = store.settings;
  const blockingStatuses = getBlockingReservationStatuses(
    settings?.pendingBlocksAvailability ?? true,
  );
  const turnoverBufferMinutes = settings?.turnoverBufferMinutes ?? 0;
  const supersededSessions: SupersededSession[] = [];
  const effects: ReservationBillingEffect[] = [];

  // The owner entry: READ COMMITTED, and the whole write again on a lost
  // deadlock. It holds no effect: the fees run and the superseded sessions
  // expire after it, once.
  const written = await runReservationTransaction(async (tx, owner): Promise<WriteResult> => {
    // A run that rolled back keeps nothing of what it gathered.
    supersededSessions.length = 0;
    effects.length = 0;
    // The store's row for share first in the lock order: checkouts run
    // alongside one another, but never while an image delete checks the photos
    // records use. A marketplace booking reads under that lock whether the
    // store is still on the marketplace: the owner hiding the store from search
    // engines locks that row too, so the booking either commits first or sees
    // the store hidden.
    let marketplaceBookable = true;
    if (request.source === "marketplace") {
      marketplaceBookable = await lockMarketplaceBookability(tx, store.id);
    } else {
      await shareStoreRow(tx, store.id);
    }
    // Then the products: a marketplace retry then waits for the attempt it
    // races with, and reads its reservation as a replay instead of colliding.
    const lockedProductsById = await lockReservationProducts(
      tx,
      store.id,
      request.items.map((item) => item.productId),
    );

    if (request.reservationId) {
      const replay = await findMarketplaceReplay(tx, store.id, request.reservationId);
      if (replay) return replay;
    }
    if (!marketplaceBookable) return failReservation(MARKETPLACE_CHANNEL_UNPUBLISHED_ERROR);

    const lockedDelivery = await recheckDeliveryUnderLocks(tx, {
      storeId: store.id,
      products: [...lockedProductsById.values()],
      delivery: request.delivery,
      resolved: prepared.delivery,
      subtotal: freeDeliverySubtotal(prepared.cart.lines),
      eligibleSubtotal: deliveryEligibleSubtotal(prepared.cart, promo),
    });
    if (!lockedDelivery.ok) return lockedDelivery;

    // Locked before the stock check: the resumed reservation is either reused
    // or replaced below, so its own hold must not count against this checkout.
    const resumed = await lockResumableCheckout(tx, owner, store.id, resumable);
    const openChoices = request.items.map((item) =>
      openChoiceOf(item, lockedProductsById.get(item.productId)),
    );
    const inventoryResult = await reserveInventory({
      tx,
      storeId: store.id,
      lockedProductsById,
      lines: request.items.map((item, index) => toInventoryLine(item, openChoices[index] ?? null)),
      window,
      turnoverBufferMinutes,
      blockingStatuses,
      excludeReservationId: resumed?.id,
    });
    if (!inventoryResult.ok) return inventoryResult;
    const { resolvedCombinationByLineKey } = inventoryResult.inventory;

    const customer = await upsertCustomer({
      tx,
      storeId: store.id,
      storeCountry: prepared.storeCountry,
      source: request.source,
      customer: request.customer,
      phone: prepared.customerPhone,
      companyIdentity: prepared.companyIdentity,
      isTest: request.testMode !== undefined,
    });
    if (!customer) {
      return failReservation("errors.createCustomerError");
    }

    // A test checkout writes nothing on the owner's own real customer record.
    const savesCustomerValues = request.testMode === undefined || customer.isTest;
    // A signed-in buyer updates their own values; anyone else typing this
    // e-mail only fills what the customer does not hold yet.
    if (savesCustomerValues && checkoutFields.customerDefinitions.length > 0) {
      await saveCustomerFieldValues(tx, {
        storeId: store.id,
        customerId: customer.id,
        values: checkoutFields.customerValues,
        definitions: checkoutFields.customerDefinitions,
        mode: request.customerSignedIn ? "overwrite" : "fillEmpty",
      });
    }
    // Same rule for the native profile fields (birth date, source, links).
    if (savesCustomerValues) {
      await saveCustomerProfileValues(tx, {
        storeId: store.id,
        customerId: customer.id,
        values: checkoutFields.profileValues,
        mode: request.customerSignedIn ? "overwrite" : "fillEmpty",
      });
    }

    const reservationValues = buildReservationValues(request, prepared, customer.id);
    const itemValues = buildReservationItemValues(
      request,
      prepared,
      lockedProductsById,
      request.items.map((item, index) =>
        bookedChoiceOf(
          item,
          openChoices[index] ?? null,
          resolvedCombinationByLineKey.get(getReservationLineKey(item, index)),
        ),
      ),
    );

    // Same cart, same customer, same options: the earlier reservation is the
    // booking. Only what this attempt recorded per unit is written onto it;
    // the caller sends the customer back to pay it.
    if (
      resumed &&
      isSamePendingCheckout(resumed, { reservation: reservationValues, items: itemValues })
    ) {
      await saveCheckoutItemDetails(tx, {
        storeId: store.id,
        reservationId: resumed.id,
        itemIdByLine: matchPendingCheckoutItems(
          resumed.items,
          itemValues.slice(0, request.items.length),
        ),
        itemDetails: checkoutFields.itemDetails,
      });
      return {
        ok: true,
        replay: false,
        reused: true,
        reservationId: resumed.id,
        reservationNumber: resumed.number,
        customerId: customer.id,
        customerEmail: customer.email,
        currency: resumed.currency,
      };
    }

    // Consume the promo under the write: a concurrent checkout that took the
    // last use makes this one fail before anything is written. A test reservation
    // gets the discount and takes no use.
    if (
      promo &&
      request.testMode === undefined &&
      !(await consumePromoCode(tx, promo.promoCodeId))
    ) {
      return failReservation("errors.promoCodeExhausted");
    }

    const reservationId = request.reservationId ?? nanoid();
    const reservationNumber = await generateUniqueReservationNumber({
      storeId: store.id,
      timezone: store.settings?.timezone,
    });

    const inserted = await insertReservation(tx, {
      locale: request.locale ?? null,
      id: reservationId,
      number: reservationNumber,
      ...reservationValues,
      // A second one in the store fails on `reservations_one_test_per_store`.
      ...(request.testMode ? { isTest: true } : {}),
    });
    effects.push(...inserted.effects);

    // Ids are set here so each cart line's unit details can point at its row.
    const itemRows = itemValues.map((item) => ({ ...item, id: nanoid() }));
    for (const item of itemRows) {
      await tx.insert(reservationItems).values({ reservationId, ...item });
    }
    await saveCheckoutItemDetails(tx, {
      storeId: store.id,
      reservationId,
      itemIdByLine: itemRows.slice(0, request.items.length).map((item) => item.id),
      itemDetails: checkoutFields.itemDetails,
    });
    await tx.insert(reservationActivity).values({
      id: nanoid(),
      reservationId,
      activityType: "created",
      description: null,
      metadata: {
        source: request.source,
        status: "pending",
        customerEmail: request.customer.email,
        customerName: `${request.customer.firstName} ${request.customer.lastName}`,
        tulipInsuranceOptIn: prepared.insurance.appliedOptIn,
        tulipInsuranceAmount: prepared.insurance.amount,
        tulipInsuredProductCount: prepared.insurance.insuredProductCount,
        tulipUninsuredProductCount: prepared.insurance.uninsuredProductCount,
        ...(prepared.insurance.quoteUnavailable &&
          prepared.insurance.quoteError && {
            tulipQuoteFallbackError: prepared.insurance.quoteError,
          }),
        ...(prepared.advisorConversation && {
          advisorConversationId: prepared.advisorConversation.id,
        }),
        ...(resumed && { supersedes: resumed.id }),
      },
      // Whole seconds, as a status change stores its row: a failed payment
      // session can cancel this checkout in the same second.
      createdAt: toWholeSeconds(new Date()),
    });

    if (resumed) {
      const replaced = await supersedePendingCheckout(tx, resumed.lock, reservationId);
      supersededSessions.push(...replaced.sessions);
      effects.push(...replaced.effects);
    }

    // Link the advisor conversation to its reservation (conversion). The
    // reservation_id filter keeps the first link authoritative.
    if (prepared.advisorConversation && !prepared.advisorConversation.reservationId) {
      await tx
        .update(aiAdvisorConversations)
        .set({ reservationId, updatedAt: new Date() })
        .where(
          and(
            eq(aiAdvisorConversations.id, prepared.advisorConversation.id),
            isNull(aiAdvisorConversations.reservationId),
          ),
        );
    }

    return {
      ok: true,
      replay: false,
      reused: false,
      reservationId,
      reservationNumber,
      customerId: customer.id,
      customerEmail: customer.email,
      currency: reservationValues.currency ?? null,
    };
  });

  // The transaction committed. A pending insert has no effect; a superseded
  // checkout voids its fees.
  await runReservationEffects(effects);
  if (written.ok) {
    expireCheckoutSessions(store.stripeAccountId, supersededSessions);
  }
  return written;
};

/**
 * The customer's acceptance of the rental terms at checkout, recorded with the
 * contract's PDF as its first version, once the reservation is written. Not
 * recorded, the reservation stays to sign from the customer's account or on a
 * signing link: the checkout goes on.
 */
const signAtCheckout = async (storeId: string, reservationId: string, ip: string | null) => {
  const accepted = await acceptReservationContract({
    reservationId,
    storeId,
    ip,
    method: "checkout",
    documents: signedDocumentsPort,
  }).catch((error: unknown) => {
    log.error(
      "reservation",
      `checkout signature not recorded: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  });
  if (accepted && !accepted.ok) {
    log.error("reservation", `checkout signature not recorded: ${accepted.reason}`);
  }
};

/**
 * Internal reservation pipeline: validate, price from the catalog, write
 * under lock, notify, start the payment. The public server action wraps it
 * with Zod and a fixed `source: "online"`; the marketplace facade and the
 * phone receptionist call it directly with their own source.
 */
export const createReservation = async (
  input: CreateReservationRequest,
): Promise<CreateReservationResult> => {
  // A test checkout (lib/test-reservations) books for the owner who started it:
  // its messages go to the owner's e-mail, whatever the form sent. A demo
  // store's checkout (lib/demo) books with the demo visitor's invented contact.
  const demoStore = !input.testMode && (await isDemoStore(db, input.storeId));
  const request: CreateReservationRequest = input.testMode
    ? { ...input, customer: { ...input.customer, email: input.testMode.ownerEmail } }
    : demoStore
      ? { ...input, customer: withDemoVisitorContact(input.customer) }
      : input;
  try {
    const capabilityFailure = await checkMarketplaceCapability(request);
    if (capabilityFailure) return capabilityFailure;

    const preparation = await prepareReservation({
      ...request,
      clientAmounts: {
        subtotal: request.subtotalAmount,
        deposit: request.depositAmount,
        total: request.totalAmount,
      },
    });
    if (!preparation.ok) return preparation;
    const { prepared } = preparation;
    const { store, totals, insurance, promo, delivery, cart } = prepared;

    // One test reservation per store: the dashboard deletes it before another.
    if (request.testMode && (await findStoreTestReservation(db, store.id))) {
      return failReservation(TEST_RESERVATION_EXISTS_ERROR);
    }

    // The card gate (README §8.4): the booking is written as pending, and its
    // confirmation after payment is never refused, so the start of the booking is.
    // The renter gets the store's contact, never the reason (design §4.7). A test
    // reservation is never billed, and passes.
    if (
      !request.testMode &&
      !demoStore &&
      !(await checkReservationGate(store.id, request.source)).accepts
    ) {
      return failReservation(
        STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
        renterGateRefusalParams(store),
      );
    }

    // A 0 € reservation (complimentary items or 100% discount) requires no
    // Stripe Checkout session and completes cleanly as a non-payment request.
    const effectiveReservationMode =
      request.source === "phone" || totals.total <= 0
        ? "request"
        : getEffectiveReservationMode(store);
    if (effectiveReservationMode === "payment") {
      const currency = store.settings?.currency ?? "EUR";
      const { finalChargeAmount } = getCheckoutChargeAmount({
        total: totals.total,
        depositPercentage: store.settings?.onlinePaymentDepositPercentage ?? 100,
        currency,
      });
      const paymentAmount = validateStripePaymentAmount(finalChargeAmount, currency);
      if (!paymentAmount.ok) {
        return failReservation(
          paymentAmount.error,
          "params" in paymentAmount ? paymentAmount.params : undefined,
        );
      }
    }

    // Only the web checkout resumes an existing pending reservation; a test one
    // never takes over another reservation.
    const resumable =
      request.source === "online" && request.resumeReservationId && !request.testMode && !demoStore
        ? await findResumableCheckout(store.id, request.resumeReservationId, request.customer.email)
        : null;

    const written = await writeReservation(request, prepared, resumable);
    if (!written.ok) return written;

    const base = {
      ok: true as const,
      reservationId: written.reservationId,
      reservationNumber: written.reservationNumber,
      customerId: written.customerId,
      customerEmail: written.customerEmail,
      paymentUrl: null,
      instantAccessUrl: null,
    };

    if (written.replay) {
      return { ...base, idempotentReplay: true };
    }
    // The web checkout requires accepting the rental terms: the customer signs here. A
    // resumed checkout was signed when it was made.
    if (request.source === "online" && !written.reused) {
      await signAtCheckout(store.id, written.reservationId, request.termsAcceptedFromIp ?? null);
    }

    const reservationSummary = {
      id: written.reservationId,
      number: written.reservationNumber,
      startDate: prepared.window.start,
      endDate: prepared.window.end,
      customerNotes: request.customerNotes || null,
      currency: written.currency,
    };
    const created = {
      store,
      reservation: {
        ...reservationSummary,
        lineCount: request.items.length,
        totalQuantity: request.items.reduce((sum, item) => sum + item.quantity, 0),
        source: request.source,
        salesChannel: request.salesChannel ?? null,
      },
      totals,
      delivery,
      insurance: { amount: insurance.amount, optIn: insurance.appliedOptIn },
      promoCodeUsed: promo !== null,
    };

    // Marketplace holds are intentionally silent pending reservations: only
    // their funnel event goes out. Payment confirmation reuses the normal
    // webhook notification and calendar paths.
    if (request.source === "marketplace") {
      captureReservationCreated({ ...created, customerId: written.customerId });
      return { ...base, idempotentReplay: false };
    }

    const customerSummary = {
      id: written.customerId,
      email: request.customer.email,
      firstName: request.customer.firstName,
      lastName: request.customer.lastName,
      phone: prepared.customerPhone,
    };

    // A resumed reservation already ran its creation effects the first time.
    if (!written.reused) {
      await runPostCreationEffects({
        ...created,
        customer: customerSummary,
        test: request.testMode
          ? { ownerUserId: request.testMode.userId, reservationMode: effectiveReservationMode }
          : null,
      });
    }

    // The demo's funnel (lib/demo/demo-analytics.ts): the visitor booked on the storefront.
    if (demoStore && !written.reused && isDemoVerticalKey(store.demoVertical)) {
      await captureDemoEvent({
        event: demoAnalyticsEvents.step,
        vertical: store.demoVertical,
        visitorId: store.id,
        headers: new Headers(),
        properties: { step: "booking_created" },
      });
    }

    let paymentUrl: string | null = null;
    if (effectiveReservationMode === "payment" && (request.testMode || demoStore)) {
      // No Stripe for a test or a demo store: the storefront's simulated payment page.
      paymentUrl = getStorefrontUrl(store.slug, testPaymentPath(written.reservationId));
    } else if (effectiveReservationMode === "payment") {
      if (written.reused) {
        // Back to the same Stripe session when it is still open, otherwise a
        // fresh one for the same charge.
        const resumed = await resumeCheckoutPayment({
          store,
          reservationId: written.reservationId,
        });
        // Found paid, or partly paid since: the customer goes to the reservation,
        // as the return sends them, where it says what remains.
        paymentUrl = resumed.ok
          ? resumed.url
          : resumed.error === "already_paid" || resumed.error === "reservation_changed"
            ? getStorefrontUrl(store.slug, `/account/reservations/${written.reservationId}`)
            : null;
      } else {
        paymentUrl = await startCheckoutPayment({
          store,
          reservation: {
            id: written.reservationId,
            number: written.reservationNumber,
            customerId: written.customerId,
            customerEmail: written.customerEmail,
            customerName: `${request.customer.firstName} ${request.customer.lastName}`,
          },
          lines: cart.lines,
          totals,
          insuranceAmount: insurance.amount,
          locale: request.locale,
        });
      }
    }

    if (effectiveReservationMode === "payment" && paymentUrl === null) {
      await changeSystemReservationStatus(
        {
          reason: "checkout_failed",
          storeId: store.id,
          reservationId: written.reservationId,
          failure: "session_creation_failed",
        },
        runReservationEffects,
      );
      return failReservation("errors.checkoutPaymentFailed");
    }

    if (effectiveReservationMode === "request") {
      await notifyRequestReceived({
        store,
        reservation: reservationSummary,
        customer: customerSummary,
        totals,
      });
    }

    // The owner of a test request lands on it signed in, without a code; so
    // does a demo visitor, who has no inbox the code could reach.
    const instantAccessUrl =
      (request.testMode || demoStore) && effectiveReservationMode === "request"
        ? await createReservationInstantAccessUrl({
            storeId: store.id,
            storeSlug: store.slug,
            customerEmail: written.customerEmail,
            reservationId: written.reservationId,
            ttlMs: INSTANT_ACCESS_SHORT_TTL_MS,
            redirectPath: `/account/reservations/${written.reservationId}?event=requested`,
          })
        : null;

    return { ...base, paymentUrl, instantAccessUrl, idempotentReplay: written.reused };
  } catch (error) {
    // Two test checkouts at once: the second meets the first's row.
    if (request.testMode && isTestReservationConflict(error)) {
      return failReservation(TEST_RESERVATION_EXISTS_ERROR);
    }
    log.error("reservation", `creation failed: ${describeError(error)}`);
    return failReservation("errors.createReservationError");
  }
};
