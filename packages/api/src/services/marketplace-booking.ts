import { STORE_NOT_ACCEPTING_RESERVATIONS_ERROR, supportedLocales } from "@louez/types";
import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";

import {
  STORE_NOT_ACCEPTING_RESERVATIONS,
  changeReservationStatus,
  customers,
  db,
  isUnsettledCheckoutSession,
  marketplaceBookingAttempts,
  payments,
  reservationItems,
  reservations,
  isReservationChangeBusyError,
  reservationStatusChangeMovesStock,
  runReservationChangeByStatus,
  runReservationOnlyChange,
  stores,
} from "@louez/db";
import type {
  ReservationBillingEffect,
  ReservationEffectRunner,
  ReservationOnlyLock,
  Transaction,
} from "@louez/db";
import type { Rate, StoreSettings } from "@louez/types";
import {
  calculateSeasonalAwarePrice,
  isPaymentReceipt,
  normalizeCurrency,
  toAbsoluteUrl,
  type PricingMode,
} from "@louez/utils";
import type { BookingCheckoutInput, BookingHoldInput, BookingQuoteInput } from "@louez/validations";
import { paymentCollectorOf } from "@louez/payments/collector";

import { getStorefrontAvailability } from "./availability";
import { resolveStorefrontCart } from "./cart";
import { ApiServiceError } from "./errors";
import {
  isMarketplaceBookable,
  loadMarketplaceBookingStore,
  MARKETPLACE_CHANNEL_UNPUBLISHED_ERROR,
} from "./marketplace-availability";
import { linesAtFault, type ReservationFailureDetails } from "./reservation-failure";

const QUOTE_TTL_MS = 10 * 60 * 1000;
const HOLD_TTL_MS = 15 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const QUOTE_TOKEN_HMAC_PREFIX = "louez.quote-token.v1.";
const encoder = new TextEncoder();

const quoteTokenPayloadSchema = z.object({
  version: z.literal(1),
  storeId: z.string().length(21),
  startAt: z.iso.datetime({ offset: true }),
  endAt: z.iso.datetime({ offset: true }),
  locale: z.enum(supportedLocales),
  expiresAt: z.iso.datetime({ offset: true }),
  currency: z.string().length(3),
  lines: z.array(
    z.object({
      productId: z.string().length(21),
      name: z.string(),
      imageUrl: z.string().nullable(),
      quantity: z.number().int().positive(),
      attributes: z.record(z.string(), z.string()),
      unitPrice: z.number().nonnegative(),
      lineTotal: z.number().nonnegative(),
      depositPerUnit: z.number().nonnegative(),
    }),
  ),
  subtotal: z.number().nonnegative(),
  deposit: z.number().nonnegative(),
  total: z.number().nonnegative(),
});

type QuoteTokenPayload = z.infer<typeof quoteTokenPayloadSchema>;

type BookingStatus = "pending_payment" | "confirmed" | "cancelled" | "completed" | "expired";

interface BookingCursor {
  id: string;
  updatedAt: Date;
}

interface MarketplaceUnavailableReason {
  productId: string;
  code: string;
}

interface MarketplaceReservationInput {
  reservationId: string;
  storeId: string;
  customer: BookingHoldInput["customer"];
  locale: QuoteTokenPayload["locale"];
  startAt: string;
  endAt: string;
  items: QuoteTokenPayload["lines"];
  subtotal: number;
  deposit: number;
  total: number;
}

type MarketplaceReservationResult =
  | {
      success: true;
      reservationId: string;
      customerId: string;
    }
  | {
      success: false;
      error: string;
      errorParams?: Record<string, string | number>;
      /** The products the failure is due to, when it names them. */
      details?: ReservationFailureDetails;
    };

export interface MarketplaceHoldAdapter {
  createReservation: (input: MarketplaceReservationInput) => Promise<MarketplaceReservationResult>;
  auditIdentityConflict?: (conflict: {
    bookingAttemptId: string;
    customerId: string;
    existingMarketplaceUserId: string;
    receivedMarketplaceUserId: string;
    storeId: string;
  }) => void;
}

export interface MarketplaceCheckoutAdapter {
  createCheckout: (input: {
    cancelUrl: string;
    customerId: string;
    reservationId: string;
    storeSlug: string;
    successUrl: string;
  }) => Promise<
    | {
        success: true;
        checkoutUrl: string;
        expiresAt: Date;
        sessionId: string;
      }
    | { success: false; error: string; errorParams?: Record<string, string | number> }
  >;
  getCheckout: (
    stripeAccountId: string,
    sessionId: string,
  ) => Promise<{
    expiresAt: Date;
    paymentStatus: string;
    status: string | null;
    url: string | null;
  }>;
}

export interface MarketplaceCancellationAdapter {
  /** Runs the cancellation's fee effects, right after its commit. */
  runReservationEffects: ReservationEffectRunner;
  /**
   * Cancels the booking's open payments and expires their sessions, each on the account
   * its payment names, the store's (`storeStripeAccountId`) for one that names none.
   */
  releasePendingPayments: (params: {
    reservationId: string;
    storeStripeAccountId: string | null;
  }) => Promise<void>;
  runCancellationSideEffects: (reservationId: string) => Promise<void>;
}

export interface BookingSnapshot {
  id: string;
  bookingAttemptId: string;
  storeId: string;
  status: BookingStatus;
  bookingNumber: string;
  startAt: string;
  endAt: string;
  currency: string;
  totalAmount: string;
  depositAmount: string;
  customerEmail: string;
  marketplaceUserId: string | null;
  items: Array<{
    productId: string;
    name: string;
    imageUrl: string | null;
    quantity: number;
    unitPrice: string;
  }>;
  manageUrl: string;
  updatedAt: string;
}

type BookingUrlBuilder = (storeSlug: string, path: string) => string;

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new ApiServiceError("BAD_REQUEST", "errors.invalidData");
  }
  return limit;
}

function encodeCursor(cursor: BookingCursor): string {
  return Buffer.from(`${cursor.updatedAt.toISOString()}|${cursor.id}`, "utf8").toString(
    "base64url",
  );
}

function decodeCursor(value: string | undefined): BookingCursor | null {
  if (!value) return null;

  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const separatorIndex = decoded.lastIndexOf("|");
    if (separatorIndex < 1) throw new Error("Invalid cursor");

    const updatedAt = new Date(decoded.slice(0, separatorIndex));
    const id = decoded.slice(separatorIndex + 1);
    if (Number.isNaN(updatedAt.getTime()) || id.length !== 21) {
      throw new Error("Invalid cursor");
    }

    return { id, updatedAt };
  } catch {
    throw new ApiServiceError("BAD_REQUEST", "errors.invalidData");
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacHex(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return bytesToHex(new Uint8Array(signature));
}

async function timingSafeEqual(left: string, right: string): Promise<boolean> {
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const leftBytes = new Uint8Array(leftDigest);
  const rightBytes = new Uint8Array(rightDigest);
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < leftBytes.length; index += 1) {
    difference |= leftBytes[index] ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

async function createQuoteToken(payload: QuoteTokenPayload, secret: string): Promise<string> {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = await hmacHex(`${QUOTE_TOKEN_HMAC_PREFIX}${encodedPayload}`, secret);
  return `${encodedPayload}.${signature}`;
}

async function readQuoteToken(
  quoteToken: string,
  secret: string,
  options?: { allowExpired?: boolean },
): Promise<QuoteTokenPayload> {
  const separatorIndex = quoteToken.lastIndexOf(".");
  if (separatorIndex < 1) {
    throw new ApiServiceError("BAD_REQUEST", "invalid_quote");
  }

  const encodedPayload = quoteToken.slice(0, separatorIndex);
  const providedSignature = quoteToken.slice(separatorIndex + 1).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedSignature)) {
    throw new ApiServiceError("BAD_REQUEST", "invalid_quote");
  }

  const expectedSignature = await hmacHex(`${QUOTE_TOKEN_HMAC_PREFIX}${encodedPayload}`, secret);
  if (!(await timingSafeEqual(expectedSignature, providedSignature))) {
    throw new ApiServiceError("BAD_REQUEST", "invalid_quote");
  }

  try {
    const parsed = quoteTokenPayloadSchema.safeParse(
      JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")),
    );
    if (!parsed.success) {
      throw new Error("Invalid quote payload");
    }
    if (!options?.allowExpired && new Date(parsed.data.expiresAt) <= new Date()) {
      throw new ApiServiceError("BAD_REQUEST", "quote_expired");
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof ApiServiceError) throw error;
    throw new ApiServiceError("BAD_REQUEST", "invalid_quote");
  }
}

function unavailable(reasons: MarketplaceUnavailableReason[]): never {
  throw new ApiServiceError("BAD_REQUEST", "unavailable", reasons);
}

function uniqueReasons(reasons: MarketplaceUnavailableReason[]): MarketplaceUnavailableReason[] {
  return [
    ...new Map(reasons.map((reason) => [`${reason.productId}:${reason.code}`, reason])).values(),
  ];
}

function getDurationReasons(params: {
  endAt: string;
  productIds: string[];
  settings: StoreSettings | null;
  startAt: string;
}): MarketplaceUnavailableReason[] {
  const durationMinutes =
    (new Date(params.endAt).getTime() - new Date(params.startAt).getTime()) / 60_000;
  const minMinutes = params.settings?.minRentalMinutes ?? 60;
  const maxMinutes = params.settings?.maxRentalMinutes;
  const reasons: MarketplaceUnavailableReason[] = [];

  if (minMinutes > 0 && durationMinutes < minMinutes) {
    reasons.push(
      ...params.productIds.map((productId) => ({
        productId,
        code: "min_duration",
      })),
    );
  }
  if (maxMinutes != null && durationMinutes > maxMinutes) {
    reasons.push(
      ...params.productIds.map((productId) => ({
        productId,
        code: "max_duration",
      })),
    );
  }

  return reasons;
}

export async function quoteMarketplaceBooking(params: {
  input: BookingQuoteInput;
  mediaBaseUrl: string;
  runReservationEffects: ReservationEffectRunner;
  secret: string;
}): Promise<{
  quoteToken: string;
  expiresAt: string;
  currency: string;
  country: string;
  lines: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  subtotal: string;
  deposit: string;
  total: string;
}> {
  await expireMarketplaceBookingAttempts({
    storeId: params.input.storeId,
    runReservationEffects: params.runReservationEffects,
  });

  const store = await loadMarketplaceBookingStore(params.input.storeId);

  const productIds = params.input.items.map((item) => item.productId);
  if (!isMarketplaceBookable(store)) {
    unavailable(
      productIds.map((productId) => ({
        productId,
        code: "channel_unpublished",
      })),
    );
  }

  const availability = await getStorefrontAvailability({
    storeSlug: store.slug,
    startDate: params.input.startAt,
    endDate: params.input.endAt,
    productIds: [...new Set(productIds)],
  });
  const reasons = getDurationReasons({
    startAt: params.input.startAt,
    endAt: params.input.endAt,
    productIds,
    settings: store.settings,
  });
  if (availability.businessHoursValidation?.valid === false) {
    reasons.push(...productIds.map((productId) => ({ productId, code: "closed" })));
  }
  if (availability.advanceNoticeValidation?.valid === false) {
    reasons.push(
      ...productIds.map((productId) => ({
        productId,
        code: "advance_notice",
      })),
    );
  }

  const requestedQuantityByProduct = new Map<string, number>();
  for (const item of params.input.items) {
    requestedQuantityByProduct.set(
      item.productId,
      (requestedQuantityByProduct.get(item.productId) ?? 0) + item.quantity,
    );
  }
  for (const [productId, requestedQuantity] of requestedQuantityByProduct) {
    const productAvailability = availability.products.find(
      (product) => product.productId === productId,
    );
    if (
      productAvailability?.availableQuantity !== null &&
      productAvailability !== undefined &&
      requestedQuantity > productAvailability.availableQuantity
    ) {
      reasons.push({ productId, code: "out_of_stock" });
    }
  }

  const cart = await resolveStorefrontCart({
    storeSlug: store.slug,
    lines: params.input.items.map((item, index) => ({
      lineId: index.toString(),
      productId: item.productId,
      quantity: item.quantity,
      startDate: params.input.startAt,
      endDate: params.input.endAt,
      ...(item.attributes ? { selectedAttributes: item.attributes } : {}),
    })),
  });

  for (const line of cart.lines) {
    if (line.status === "unavailable") {
      reasons.push({
        productId: line.productId,
        code: line.reason === "insufficient_stock" ? "out_of_stock" : "product_inactive",
      });
    }
  }

  if (reasons.length > 0) unavailable(uniqueReasons(reasons));

  const resolvedLines = cart.lines.filter(
    (line): line is Extract<typeof line, { status: "resolved" }> => line.status === "resolved",
  );
  const tokenLines: QuoteTokenPayload["lines"] = resolvedLines.map((line) => {
    const sourceItem = params.input.items[Number(line.lineId)];
    if (!sourceItem) {
      throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
    }
    const baseTiers = line.pricingTiers.map((tier) => ({
      id: tier.id,
      minDuration: tier.minDuration,
      discountPercent: tier.discountPercent,
      displayOrder: 0,
    }));
    const baseRates: Rate[] = line.pricingTiers.flatMap((tier, index) =>
      tier.period !== null && tier.price !== null
        ? [
            {
              id: tier.id,
              period: tier.period,
              price: tier.price,
              displayOrder: index,
            },
          ]
        : [],
    );
    const priced = calculateSeasonalAwarePrice(
      {
        timezone: store.settings?.timezone,
        basePrice: line.price,
        basePeriodMinutes: line.basePeriodMinutes,
        deposit: line.deposit,
        pricingMode: line.productPricingMode as PricingMode,
        enforceStrictTiers: line.enforceStrictTiers,
        tiers: baseTiers,
        rates: baseRates,
      },
      line.seasonalPricings ?? [],
      params.input.startAt,
      params.input.endAt,
      sourceItem.quantity,
    );

    return {
      productId: line.productId,
      name: line.productName,
      imageUrl:
        line.productImage === null ? null : toAbsoluteUrl(line.productImage, params.mediaBaseUrl),
      quantity: sourceItem.quantity,
      attributes: sourceItem.attributes ?? {},
      unitPrice: priced.subtotal / sourceItem.quantity,
      lineTotal: priced.subtotal,
      depositPerUnit: priced.deposit / sourceItem.quantity,
    };
  });
  const subtotal = tokenLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const deposit = tokenLines.reduce((sum, line) => sum + line.depositPerUnit * line.quantity, 0);
  const total = subtotal;
  const currency = store.settings?.currency ?? "EUR";
  const country = store.settings?.country ?? "FR";
  const expiresAt = new Date(Date.now() + QUOTE_TTL_MS).toISOString();
  const payload: QuoteTokenPayload = {
    version: 1,
    storeId: store.id,
    startAt: params.input.startAt,
    endAt: params.input.endAt,
    locale: params.input.locale,
    expiresAt,
    currency,
    lines: tokenLines,
    subtotal,
    deposit,
    total,
  };

  return {
    quoteToken: await createQuoteToken(payload, params.secret),
    expiresAt,
    currency,
    country,
    lines: tokenLines.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unitPrice: line.unitPrice.toFixed(2),
      lineTotal: line.lineTotal.toFixed(2),
    })),
    subtotal: subtotal.toFixed(2),
    deposit: deposit.toFixed(2),
    total: total.toFixed(2),
  };
}

function reasonFromReservationError(error: string): string {
  switch (error) {
    case "errors.businessHoursViolation":
      return "closed";
    case "errors.advanceNoticeViolation":
      return "advance_notice";
    case "errors.minRentalDurationViolation":
      return "min_duration";
    case "errors.maxRentalDurationViolation":
      return "max_duration";
    case "errors.productUnavailable":
      return "product_inactive";
    case "errors.priceChanged":
      return "price_changed";
    case "errors.insufficientStock":
    case "errors.productNoLongerAvailable":
      return "out_of_stock";
    case MARKETPLACE_CHANNEL_UNPUBLISHED_ERROR:
      return "channel_unpublished";
    default:
      return "reservation_failed";
  }
}

async function bridgeMarketplaceCustomer(params: {
  adapter: MarketplaceHoldAdapter;
  bookingAttemptId: string;
  holdId: string;
  marketplaceUserId: string | undefined;
  storeId: string;
}): Promise<void> {
  if (!params.marketplaceUserId) return;

  const reservation = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.id, params.holdId),
      eq(reservations.storeId, params.storeId),
      eq(reservations.source, "marketplace"),
    ),
    columns: { customerId: true },
  });
  if (!reservation?.customerId) {
    throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
  }

  await db
    .update(customers)
    .set({ marketplaceUserId: params.marketplaceUserId, updatedAt: new Date() })
    .where(
      and(
        eq(customers.id, reservation.customerId),
        eq(customers.storeId, params.storeId),
        isNull(customers.marketplaceUserId),
      ),
    );
  const customer = await db.query.customers.findFirst({
    where: and(eq(customers.id, reservation.customerId), eq(customers.storeId, params.storeId)),
    columns: { marketplaceUserId: true },
  });
  if (customer?.marketplaceUserId === params.marketplaceUserId) return;
  if (!customer?.marketplaceUserId) {
    throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
  }

  params.adapter.auditIdentityConflict?.({
    bookingAttemptId: params.bookingAttemptId,
    customerId: reservation.customerId,
    existingMarketplaceUserId: customer.marketplaceUserId,
    receivedMarketplaceUserId: params.marketplaceUserId,
    storeId: params.storeId,
  });
}

export async function holdMarketplaceBooking(params: {
  adapter: MarketplaceHoldAdapter;
  input: BookingHoldInput;
  runReservationEffects: ReservationEffectRunner;
  secret: string;
}): Promise<{ holdId: string; expiresAt: string }> {
  const quote = await readQuoteToken(params.input.quoteToken, params.secret, {
    allowExpired: true,
  });
  const quoteTokenHash = await sha256Hex(params.input.quoteToken);
  const replay = await db.query.marketplaceBookingAttempts.findFirst({
    where: eq(marketplaceBookingAttempts.bookingAttemptId, params.input.bookingAttemptId),
    columns: {
      expiresAt: true,
      holdId: true,
      quoteTokenHash: true,
      status: true,
      storeId: true,
    },
  });
  if (replay) {
    if (replay.storeId !== quote.storeId || replay.quoteTokenHash !== quoteTokenHash) {
      throw new ApiServiceError("BAD_REQUEST", "idempotency_conflict");
    }
    if (
      replay.holdId &&
      (replay.status === "confirmed" ||
        (["holding", "checkout_pending"].includes(replay.status) && replay.expiresAt > new Date()))
    ) {
      await bridgeMarketplaceCustomer({
        adapter: params.adapter,
        bookingAttemptId: params.input.bookingAttemptId,
        holdId: replay.holdId,
        marketplaceUserId: params.input.customer.marketplaceUserId,
        storeId: quote.storeId,
      });
      return { holdId: replay.holdId, expiresAt: replay.expiresAt.toISOString() };
    }
    if (replay.expiresAt <= new Date()) {
      if (replay.holdId) {
        const expired = { reservationId: replay.holdId, storeId: replay.storeId };
        // Still busy after every run: the attempt stays live and lapsed, so the
        // expiry pass of the next marketplace quote for the store, read of the
        // booking or list of bookings expires it. Nothing else runs it.
        const effects = await runReservationOnlyChange(expired, expireAttempt).catch(
          (error: unknown) => {
            if (isReservationChangeBusyError(error)) return [];
            throw error;
          },
        );
        await params.runReservationEffects(effects);
      }
      throw new ApiServiceError("BAD_REQUEST", "hold_expired");
    }
  }
  if (new Date(quote.expiresAt) <= new Date()) {
    throw new ApiServiceError("BAD_REQUEST", "quote_expired");
  }
  const generatedId = nanoid();
  const expiresAt = new Date(Date.now() + HOLD_TTL_MS);

  await db
    .insert(marketplaceBookingAttempts)
    .values({
      id: generatedId,
      bookingAttemptId: params.input.bookingAttemptId,
      storeId: quote.storeId,
      quoteTokenHash,
      holdId: generatedId,
      reservationId: generatedId,
      status: "creating_hold",
      expiresAt,
      updatedAt: new Date(),
    })
    .onDuplicateKeyUpdate({
      set: {
        bookingAttemptId: sql`${marketplaceBookingAttempts.bookingAttemptId}`,
      },
    });

  const hold = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${marketplaceBookingAttempts} WHERE ${marketplaceBookingAttempts.bookingAttemptId} = ${params.input.bookingAttemptId} FOR UPDATE`,
    );
    const attempt = await tx.query.marketplaceBookingAttempts.findFirst({
      where: eq(marketplaceBookingAttempts.bookingAttemptId, params.input.bookingAttemptId),
    });
    if (!attempt?.holdId || !attempt.reservationId) {
      throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
    }
    if (attempt.storeId !== quote.storeId || attempt.quoteTokenHash !== quoteTokenHash) {
      throw new ApiServiceError("BAD_REQUEST", "idempotency_conflict");
    }

    if (["holding", "checkout_pending", "confirmed"].includes(attempt.status)) {
      return {
        holdId: attempt.holdId,
        expiresAt: attempt.expiresAt.toISOString(),
      };
    }
    if (attempt.expiresAt <= new Date()) {
      // The next expiry pass cancels the booking. Doing it here would take the
      // reservation lock after the attempt row, the reverse of the expiry pass.
      throw new ApiServiceError("BAD_REQUEST", "hold_expired");
    }

    const result = await params.adapter.createReservation({
      reservationId: attempt.reservationId,
      storeId: quote.storeId,
      customer: params.input.customer,
      locale: quote.locale,
      startAt: quote.startAt,
      endAt: quote.endAt,
      items: quote.lines,
      subtotal: quote.subtotal,
      deposit: quote.deposit,
      total: quote.total,
    });

    if (!result.success) {
      if (
        result.error === "errors.paymentAmountTooSmall" ||
        result.error === "errors.invalidAmount"
      ) {
        throw new ApiServiceError("BAD_REQUEST", result.error, result.errorParams);
      }
      // The card gate (README §8.4): the route answers 409 with this code. The attempt
      // stays `creating_hold`, so a retry of it asks the gate again.
      if (result.error === STORE_NOT_ACCEPTING_RESERVATIONS_ERROR) {
        throw new ApiServiceError("BAD_REQUEST", STORE_NOT_ACCEPTING_RESERVATIONS);
      }
      await tx
        .update(marketplaceBookingAttempts)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(marketplaceBookingAttempts.id, attempt.id));
      unavailable(
        linesAtFault(quote.lines, result.details).map((line) => ({
          productId: line.productId,
          code: reasonFromReservationError(result.error),
        })),
      );
    }

    if (result.reservationId !== attempt.reservationId) {
      throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
    }

    await tx
      .update(marketplaceBookingAttempts)
      .set({ status: "holding", updatedAt: new Date() })
      .where(eq(marketplaceBookingAttempts.id, attempt.id));

    return {
      holdId: attempt.holdId,
      expiresAt: attempt.expiresAt.toISOString(),
    };
  });

  await bridgeMarketplaceCustomer({
    adapter: params.adapter,
    bookingAttemptId: params.input.bookingAttemptId,
    holdId: hold.holdId,
    marketplaceUserId: params.input.customer.marketplaceUserId,
    storeId: quote.storeId,
  });

  return hold;
}

export async function checkoutMarketplaceBooking(params: {
  adapter: MarketplaceCheckoutAdapter;
  input: BookingCheckoutInput;
}): Promise<{ checkoutUrl: string; reservationId: string }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${marketplaceBookingAttempts} WHERE ${marketplaceBookingAttempts.bookingAttemptId} = ${params.input.bookingAttemptId} FOR UPDATE`,
    );
    const attempt = await tx.query.marketplaceBookingAttempts.findFirst({
      where: and(
        eq(marketplaceBookingAttempts.bookingAttemptId, params.input.bookingAttemptId),
        eq(marketplaceBookingAttempts.holdId, params.input.holdId),
      ),
    });
    if (!attempt?.reservationId) {
      throw new ApiServiceError("NOT_FOUND", "hold_not_found");
    }
    if (attempt.expiresAt <= new Date()) {
      // The next expiry pass cancels the booking. Doing it here would take the
      // reservation lock after the attempt row, the reverse of the expiry pass.
      throw new ApiServiceError("BAD_REQUEST", "hold_expired");
    }

    const reservation = await tx.query.reservations.findFirst({
      where: and(
        eq(reservations.id, attempt.reservationId),
        eq(reservations.storeId, attempt.storeId),
        eq(reservations.source, "marketplace"),
      ),
      columns: {
        id: true,
        customerId: true,
        status: true,
      },
      with: {
        items: { columns: { productId: true } },
        store: {
          columns: {
            slug: true,
            stripeAccountId: true,
            stripeChargesEnabled: true,
            paymentProcessor: true,
          },
        },
        payments: {
          columns: {
            id: true,
            method: true,
            status: true,
            stripeAccountId: true,
            checkoutSessionId: true,
            type: true,
          },
        },
      },
    });
    if (!reservation) {
      throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
    }
    if (reservation.status !== "pending") {
      throw new ApiServiceError("BAD_REQUEST", "checkout_not_available");
    }

    const pendingPayment = reservation.payments.find(
      (payment) =>
        payment.type === "rental" &&
        payment.method === "stripe" &&
        payment.status === "pending" &&
        payment.checkoutSessionId,
    );
    if (
      reservation.payments.some(
        (payment) => payment.type === "rental" && payment.status === "completed",
      )
    ) {
      await tx
        .update(marketplaceBookingAttempts)
        .set({ status: "confirmed", updatedAt: new Date() })
        .where(eq(marketplaceBookingAttempts.id, attempt.id));
      throw new ApiServiceError("BAD_REQUEST", "already_paid");
    }
    // The open session is read on the account it was created on, even one the store has
    // left, or disconnected from, since: the customer pays it there.
    const sessionAccount = pendingPayment?.stripeAccountId ?? reservation.store.stripeAccountId;
    if (pendingPayment?.checkoutSessionId && sessionAccount) {
      const session = await params.adapter.getCheckout(
        sessionAccount,
        pendingPayment.checkoutSessionId,
      );
      if (session.status === "open" && session.url && session.expiresAt > new Date()) {
        await tx
          .update(marketplaceBookingAttempts)
          .set({
            status: "checkout_pending",
            expiresAt: session.expiresAt,
            updatedAt: new Date(),
          })
          .where(eq(marketplaceBookingAttempts.id, attempt.id));
        return {
          checkoutUrl: session.url,
          reservationId: reservation.id,
        };
      }
      if (session.paymentStatus === "paid") {
        await tx
          .update(marketplaceBookingAttempts)
          .set({ status: "confirmed", updatedAt: new Date() })
          .where(eq(marketplaceBookingAttempts.id, attempt.id));
        throw new ApiServiceError("BAD_REQUEST", "already_paid");
      }
    }

    // A new payment is taken on the store's account, which must take payments.
    const collector = paymentCollectorOf(reservation.store);
    if (collector?.kind !== "stripe_connect") {
      throw new ApiServiceError("BAD_REQUEST", "payment_unavailable");
    }
    // A new payment starts only while the store is on the marketplace: a hold made
    // before its owner hid it from search engines, or before its channel stopped,
    // is not paid from here.
    if (!isMarketplaceBookable(await loadMarketplaceBookingStore(attempt.storeId))) {
      unavailable(
        reservation.items.flatMap((item) =>
          item.productId ? [{ productId: item.productId, code: "channel_unpublished" }] : [],
        ),
      );
    }

    const checkout = await params.adapter.createCheckout({
      reservationId: reservation.id,
      customerId: reservation.customerId,
      storeSlug: reservation.store.slug,
      successUrl: params.input.successUrl,
      cancelUrl: params.input.cancelUrl,
    });
    if (!checkout.success) {
      throw new ApiServiceError("BAD_REQUEST", checkout.error, checkout.errorParams);
    }

    await tx
      .update(marketplaceBookingAttempts)
      .set({
        status: "checkout_pending",
        expiresAt: checkout.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(marketplaceBookingAttempts.id, attempt.id));

    return {
      checkoutUrl: checkout.checkoutUrl,
      reservationId: reservation.id,
    };
  });
}

function bookingStatus(params: {
  attemptStatus: string;
  expiresAt: Date;
  reservationStatus: string;
}): BookingStatus {
  if (["expired", "failed"].includes(params.attemptStatus)) {
    return "expired";
  }
  if (["cancelled", "rejected", "declined"].includes(params.reservationStatus)) {
    return "cancelled";
  }
  if (params.reservationStatus === "completed") return "completed";
  if (["confirmed", "ongoing"].includes(params.reservationStatus)) {
    return "confirmed";
  }
  if (params.expiresAt <= new Date() && params.attemptStatus !== "confirmed") {
    return "expired";
  }
  return "pending_payment";
}

type BookingRow = {
  id: string;
  attemptStatus: string;
  bookingAttemptId: string;
  bookingNumber: string;
  /** The reservation's currency; null for one made before it had its own. */
  currency: string | null;
  customerEmail: string;
  depositAmount: string;
  endAt: Date;
  expiresAt: Date;
  marketplaceUserId: string | null;
  reservationStatus: string;
  startAt: Date;
  storeId: string;
  storeSettings: StoreSettings | null;
  storeSlug: string;
  totalAmount: string;
  updatedAt: Date;
};

async function snapshotsFromRows(
  rows: BookingRow[],
  getCanonicalUrl: BookingUrlBuilder,
  mediaBaseUrl: string,
): Promise<BookingSnapshot[]> {
  if (rows.length === 0) return [];
  const itemRows = await db
    .select({
      reservationId: reservationItems.reservationId,
      productId: reservationItems.productId,
      productSnapshot: reservationItems.productSnapshot,
      quantity: reservationItems.quantity,
      unitPrice: reservationItems.unitPrice,
    })
    .from(reservationItems)
    .where(
      inArray(
        reservationItems.reservationId,
        rows.map((row) => row.id),
      ),
    );
  const itemsByReservation = new Map<string, BookingSnapshot["items"]>();
  for (const item of itemRows) {
    if (!item.productId) continue;
    const current = itemsByReservation.get(item.reservationId) ?? [];
    const imageUrl = item.productSnapshot.images[0] ?? null;
    current.push({
      productId: item.productId,
      name: item.productSnapshot.name,
      imageUrl: imageUrl === null ? null : toAbsoluteUrl(imageUrl, mediaBaseUrl),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    });
    itemsByReservation.set(item.reservationId, current);
  }

  return rows.map((row) => ({
    id: row.id,
    bookingAttemptId: row.bookingAttemptId,
    storeId: row.storeId,
    status: bookingStatus({
      attemptStatus: row.attemptStatus,
      expiresAt: row.expiresAt,
      reservationStatus: row.reservationStatus,
    }),
    bookingNumber: row.bookingNumber,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    // The booking's own currency, frozen when it was made; the store's for an older one.
    currency: normalizeCurrency(row.currency, normalizeCurrency(row.storeSettings?.currency)),
    totalAmount: row.totalAmount,
    depositAmount: row.depositAmount,
    customerEmail: row.customerEmail,
    marketplaceUserId: row.marketplaceUserId,
    items: itemsByReservation.get(row.id) ?? [],
    manageUrl: getCanonicalUrl(
      row.storeSlug,
      `/account/reservations/${row.id}?channel=marketplace`,
    ),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

const bookingUpdatedAt =
  sql<Date>`greatest(${reservations.updatedAt}, ${marketplaceBookingAttempts.updatedAt})`.mapWith(
    reservations.updatedAt,
  );

function bookingSelection() {
  return {
    id: reservations.id,
    attemptStatus: marketplaceBookingAttempts.status,
    bookingAttemptId: marketplaceBookingAttempts.bookingAttemptId,
    bookingNumber: reservations.number,
    currency: reservations.currency,
    customerEmail: customers.email,
    depositAmount: reservations.depositAmount,
    endAt: reservations.endDate,
    expiresAt: marketplaceBookingAttempts.expiresAt,
    marketplaceUserId: customers.marketplaceUserId,
    reservationStatus: reservations.status,
    startAt: reservations.startDate,
    storeId: reservations.storeId,
    storeSettings: stores.settings,
    storeSlug: stores.slug,
    totalAmount: reservations.totalAmount,
    updatedAt: bookingUpdatedAt,
  };
}

export async function getMarketplaceBooking(params: {
  getCanonicalUrl: BookingUrlBuilder;
  mediaBaseUrl: string;
  reservationId: string;
  runReservationEffects: ReservationEffectRunner;
}): Promise<BookingSnapshot> {
  await expireMarketplaceBookingAttempts({
    reservationId: params.reservationId,
    runReservationEffects: params.runReservationEffects,
  });
  const row = await db
    .select(bookingSelection())
    .from(reservations)
    .innerJoin(
      marketplaceBookingAttempts,
      eq(marketplaceBookingAttempts.reservationId, reservations.id),
    )
    .innerJoin(customers, eq(customers.id, reservations.customerId))
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .where(and(eq(reservations.id, params.reservationId), eq(reservations.source, "marketplace")))
    .limit(1)
    .then((rows) => rows[0]);
  if (!row) {
    throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
  }

  const [snapshot] = await snapshotsFromRows([row], params.getCanonicalUrl, params.mediaBaseUrl);
  if (!snapshot) {
    throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError");
  }
  return snapshot;
}

export async function listMarketplaceBookings(params: {
  cursor?: string;
  getCanonicalUrl: BookingUrlBuilder;
  limit?: number;
  mediaBaseUrl: string;
  runReservationEffects: ReservationEffectRunner;
}): Promise<{ data: BookingSnapshot[]; nextCursor: string | null }> {
  await expireMarketplaceBookingAttempts({ runReservationEffects: params.runReservationEffects });
  const limit = normalizeLimit(params.limit);
  const cursor = decodeCursor(params.cursor);
  const cursorCondition = cursor
    ? or(
        gt(bookingUpdatedAt, cursor.updatedAt),
        and(eq(bookingUpdatedAt, cursor.updatedAt), gt(reservations.id, cursor.id)),
      )
    : undefined;
  const rows = await db
    .select(bookingSelection())
    .from(reservations)
    .innerJoin(
      marketplaceBookingAttempts,
      eq(marketplaceBookingAttempts.reservationId, reservations.id),
    )
    .innerJoin(customers, eq(customers.id, reservations.customerId))
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .where(and(eq(reservations.source, "marketplace"), cursorCondition))
    .orderBy(asc(bookingUpdatedAt), asc(reservations.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows.at(-1);

  return {
    data: await snapshotsFromRows(pageRows, params.getCanonicalUrl, params.mediaBaseUrl),
    nextCursor: hasMore && last ? encodeCursor({ id: last.id, updatedAt: last.updatedAt }) : null,
  };
}

export async function cancelMarketplaceBooking(params: {
  adapter: MarketplaceCancellationAdapter;
  getCanonicalUrl: BookingUrlBuilder;
  mediaBaseUrl: string;
  reservationId: string;
}): Promise<BookingSnapshot> {
  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, params.reservationId), eq(reservations.source, "marketplace")),
    columns: {
      id: true,
      status: true,
      storeId: true,
    },
    with: {
      store: { columns: { stripeAccountId: true } },
    },
  });
  if (!reservation) {
    throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
  }
  const notCancellable = () =>
    new ApiServiceError("BAD_REQUEST", "not_cancellable", { reason: "reservation_status" });
  if (["cancelled", "completed", "rejected", "declined"].includes(reservation.status)) {
    throw notCancellable();
  }

  // A confirmed or ongoing booking gets its stock back: the owner entry locks
  // its products, then the booking (DL-12). A pending one gives back nothing
  // and takes the booking's lock alone, as before the owner entry: a hold
  // retry holds the attempt row while its checkout waits for the products,
  // and this cancellation, which then waits for that row, must not hold them.
  // The status under the lock is the one the lock was chosen for; the helper
  // restocks and logs the activity. The effects run once, after it.
  const effects = await runReservationChangeByStatus(
    { reservationId: reservation.id, storeId: reservation.storeId },
    (status) => reservationStatusChangeMovesStock(status, "cancelled"),
    async (tx, lock, status) => {
      const change = await changeReservationStatus(tx, {
        lock,
        reservationId: reservation.id,
        storeId: reservation.storeId,
        to: "cancelled",
        actor: "marketplace",
        actorUserId: null,
        expectedFrom: status ?? undefined,
        activity: { metadata: { source: "marketplace" } },
      });
      if (!change.changed) {
        if (change.reason === "not_found") {
          throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
        }
        // Cancelled or finished since the read above.
        throw notCancellable();
      }
      await tx
        .update(marketplaceBookingAttempts)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(marketplaceBookingAttempts.reservationId, reservation.id));
      return change.effects;
    },
  );

  await params.adapter.runReservationEffects(effects);
  await params.adapter.releasePendingPayments({
    reservationId: reservation.id,
    storeStripeAccountId: reservation.store.stripeAccountId,
  });
  await params.adapter.runCancellationSideEffects(reservation.id);

  return getMarketplaceBooking({
    reservationId: reservation.id,
    getCanonicalUrl: params.getCanonicalUrl,
    mediaBaseUrl: params.mediaBaseUrl,
    runReservationEffects: params.adapter.runReservationEffects,
  });
}

/**
 * Expires the attempt and cancels its booking while it is still pending. Returns
 * the fee effects; the caller runs them after commit.
 */
async function expireAttempt(
  tx: Transaction,
  lock: ReservationOnlyLock,
): Promise<ReservationBillingEffect[]> {
  // The reservation lock first, then the attempt row, as the cancel takes them.
  // The checkout never asks for the reservation lock while it holds the attempt:
  // its adapter tells the payment session so (`callerHoldsMarketplaceAttempt`),
  // and the session then runs its writes without that lock (the attempt the
  // checkout holds serialises them against this expiry, which takes it too).
  // A pending booking gives back no stock: the reservation's lock is enough.
  const change = await changeReservationStatus(tx, {
    lock,
    reservationId: lock.reservationId,
    storeId: lock.storeId,
    to: "cancelled",
    actor: "system",
    actorUserId: null,
    // The graph also allows confirmed → cancelled: a paid booking outlives its attempt.
    expectedFrom: "pending",
    activity: { metadata: { reason: "expired", source: "marketplace" } },
  });
  const now = new Date();
  await tx
    .update(marketplaceBookingAttempts)
    .set({ status: "expired", expiresAt: now, updatedAt: now })
    .where(eq(marketplaceBookingAttempts.reservationId, lock.reservationId));
  return change.changed ? change.effects : [];
}

export async function expireMarketplaceBookingAttempts(params: {
  reservationId?: string;
  runReservationEffects: ReservationEffectRunner;
  storeId?: string;
}): Promise<void> {
  const conditions = [
    inArray(marketplaceBookingAttempts.status, ["creating_hold", "holding", "checkout_pending"]),
    lte(marketplaceBookingAttempts.expiresAt, new Date()),
  ];
  if (params.reservationId) {
    conditions.push(eq(marketplaceBookingAttempts.reservationId, params.reservationId));
  }
  if (params.storeId) {
    conditions.push(eq(marketplaceBookingAttempts.storeId, params.storeId));
  }
  const expired = await db
    .select({
      reservationId: marketplaceBookingAttempts.reservationId,
      storeId: marketplaceBookingAttempts.storeId,
    })
    .from(marketplaceBookingAttempts)
    .where(and(...conditions));

  for (const { reservationId, storeId } of expired) {
    if (!reservationId) continue;
    let effects: ReservationBillingEffect[];
    try {
      effects = await runReservationOnlyChange({ reservationId, storeId }, expireAttempt);
    } catch (error) {
      // Still busy after every run: the attempt stays live and lapsed, so the
      // next marketplace quote for the store, read of the booking or list of
      // bookings runs this pass again and expires it. Nothing else runs it.
      if (isReservationChangeBusyError(error)) continue;
      throw error;
    }
    await params.runReservationEffects(effects);
  }
}

export async function confirmMarketplaceBookingAttempt(reservationId: string): Promise<void> {
  await db
    .update(marketplaceBookingAttempts)
    .set({ status: "confirmed", updatedAt: new Date() })
    .where(eq(marketplaceBookingAttempts.reservationId, reservationId));
}

/**
 * What the failure of a booking's checkout did: the attempt failed and the
 * booking cancelled; nothing, because money may be, or has been, taken for it;
 * or nothing to fail (no attempt `checkout_pending`, or no pending booking).
 */
export type MarketplaceAttemptFailure = "failed" | "payment_in_progress" | "not_failable";

/**
 * Whether money may be, or has been, taken for the booking: a rental payment
 * completed (a refund row excepted) or still pending, or a rental session Stripe
 * has not said is over (`isUnsettledCheckoutSession`).
 */
async function hasRentalMoneyInFlight(tx: Transaction, reservationId: string): Promise<boolean> {
  const rows = await tx
    .select({
      type: payments.type,
      status: payments.status,
      refundOfPaymentId: payments.refundOfPaymentId,
      stripeRefundId: payments.stripeRefundId,
      stripePaymentIntentId: payments.stripePaymentIntentId,
      checkoutSessionId: payments.checkoutSessionId,
      sessionSettledAt: payments.sessionSettledAt,
    })
    .from(payments)
    .where(and(eq(payments.reservationId, reservationId), eq(payments.type, "rental")));
  // A refund row is no money taken, whether still pending at Stripe or completed.
  return rows.some(
    (row) =>
      (row.status === "pending" && isPaymentReceipt(row)) ||
      isUnsettledCheckoutSession(row) ||
      (row.status === "completed" && isPaymentReceipt(row)),
  );
}

/**
 * Fails the booking's attempt and cancels the booking, once its checkout's
 * session is over. Under the reservation's lock, then the attempt's, it reads the
 * booking's rental payments: while one is completed or open, or a session of the
 * rental may still be paid (another door's, or a delivery of an earlier expiry
 * arriving after a new session opened), it writes nothing and answers
 * `payment_in_progress`; the booking's own completion or its later expiry
 * settles it.
 */
export async function failMarketplaceBookingAttempt(
  reservationId: string,
  runReservationEffects: ReservationEffectRunner,
): Promise<MarketplaceAttemptFailure> {
  // The store scopes the lock; the attempt and the booking are read again under it.
  const scope = await db.query.marketplaceBookingAttempts.findFirst({
    where: eq(marketplaceBookingAttempts.reservationId, reservationId),
    columns: { storeId: true },
  });
  if (!scope) return "not_failable";
  // Still busy after every run: it throws, the webhook answers non-2xx, and
  // Stripe sends the event again, whose delivery runs this again: the attempt
  // is still `checkout_pending`.
  const outcome = await runReservationOnlyChange(
    { reservationId, storeId: scope.storeId },
    async (
      tx,
      lock,
    ): Promise<{ result: MarketplaceAttemptFailure; effects: ReservationBillingEffect[] }> => {
      // The attempt's row locked after the reservation's, as the expiry takes
      // them: a checkout that holds it may be installing a new session, which the
      // payments read below then sees.
      const [attempt] = await tx
        .select({
          reservationId: marketplaceBookingAttempts.reservationId,
          status: marketplaceBookingAttempts.status,
        })
        .from(marketplaceBookingAttempts)
        .where(eq(marketplaceBookingAttempts.reservationId, reservationId))
        .for("update");
      const reservation = await tx.query.reservations.findFirst({
        where: and(
          eq(reservations.id, reservationId),
          eq(reservations.source, "marketplace"),
          eq(reservations.status, "pending"),
        ),
        columns: { id: true },
      });
      if (!attempt?.reservationId || attempt.status !== "checkout_pending" || !reservation) {
        return { result: "not_failable", effects: [] };
      }
      if (await hasRentalMoneyInFlight(tx, reservationId)) {
        return { result: "payment_in_progress", effects: [] };
      }
      return { result: "failed", effects: await expireAttempt(tx, lock) };
    },
  );
  await runReservationEffects(outcome.effects);
  return outcome.result;
}

/**
 * Contract download and signature follow the raw Louez reservation status, not
 * the derived marketplace status: `ongoing` maps to marketplace `confirmed`.
 */
const CONTRACT_READY_RESERVATION_STATUSES = ["confirmed", "ongoing", "completed"];

export interface BookingPaymentView {
  id: string;
  type: string;
  method: string;
  status: string;
  amount: string;
  currency: string;
  paidAt: string | null;
  createdAt: string;
}

/**
 * Superset of {@link BookingSnapshot} served by `/bookings/[id]/detail`.
 * Additive by contract: the marketplace parses it with a non-strict schema, so
 * new fields can land here without a lockstep client release.
 */
export interface BookingDetailSnapshot extends BookingSnapshot {
  createdAt: string;
  subtotalAmount: string;
  timezone: string;
  pickedUpAt: string | null;
  returnedAt: string | null;
  contract: {
    available: boolean;
    signedAt: string | null;
  };
  amountPaid: string;
  payments: BookingPaymentView[];
}

export async function getMarketplaceBookingDetail(params: {
  getCanonicalUrl: BookingUrlBuilder;
  mediaBaseUrl: string;
  reservationId: string;
  runReservationEffects: ReservationEffectRunner;
}): Promise<BookingDetailSnapshot> {
  const snapshot = await getMarketplaceBooking(params);

  const extra = await db
    .select({
      createdAt: reservations.createdAt,
      subtotalAmount: reservations.subtotalAmount,
      reservationStatus: reservations.status,
      pickedUpAt: reservations.pickedUpAt,
      returnedAt: reservations.returnedAt,
      signedAt: reservations.signedAt,
      storeSettings: stores.settings,
    })
    .from(reservations)
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .where(eq(reservations.id, params.reservationId))
    .limit(1)
    .then((rows) => rows[0]);
  if (!extra) {
    throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
  }

  const paymentRows = await db
    .select({
      id: payments.id,
      type: payments.type,
      method: payments.method,
      status: payments.status,
      amount: payments.amount,
      currency: payments.currency,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(eq(payments.reservationId, params.reservationId))
    .orderBy(asc(payments.createdAt), asc(payments.id));

  const amountPaid = paymentRows
    .filter((payment) => payment.status === "completed")
    .reduce((sum, payment) => sum + Number.parseFloat(payment.amount), 0);

  return {
    ...snapshot,
    createdAt: extra.createdAt.toISOString(),
    subtotalAmount: extra.subtotalAmount,
    timezone: extra.storeSettings?.timezone ?? "Europe/Paris",
    pickedUpAt: extra.pickedUpAt?.toISOString() ?? null,
    returnedAt: extra.returnedAt?.toISOString() ?? null,
    contract: {
      available: CONTRACT_READY_RESERVATION_STATUSES.includes(extra.reservationStatus),
      signedAt: extra.signedAt?.toISOString() ?? null,
    },
    amountPaid: amountPaid.toFixed(2),
    payments: paymentRows.map((payment) => ({
      id: payment.id,
      type: payment.type,
      method: payment.method,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency ?? snapshot.currency,
      paidAt: payment.paidAt?.toISOString() ?? null,
      createdAt: payment.createdAt.toISOString(),
    })),
  };
}

/**
 * Marketplace-scoped reservation lookup shared by the contract, sign and
 * access-link routes: the HMAC channel may only ever touch reservations it
 * created (`source = "marketplace"`).
 */
export async function getMarketplaceReservationContext(reservationId: string): Promise<{
  id: string;
  storeId: string;
  storeSlug: string;
  customerId: string;
  customerEmail: string;
  reservationStatus: string;
  signedAt: Date | null;
  contractAvailable: boolean;
}> {
  const row = await db
    .select({
      id: reservations.id,
      storeId: reservations.storeId,
      storeSlug: stores.slug,
      customerId: reservations.customerId,
      customerEmail: customers.email,
      reservationStatus: reservations.status,
      signedAt: reservations.signedAt,
    })
    .from(reservations)
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .innerJoin(customers, eq(customers.id, reservations.customerId))
    .where(and(eq(reservations.id, reservationId), eq(reservations.source, "marketplace")))
    .limit(1)
    .then((rows) => rows[0]);
  if (!row) {
    throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
  }
  return {
    ...row,
    contractAvailable: CONTRACT_READY_RESERVATION_STATUSES.includes(row.reservationStatus),
  };
}
