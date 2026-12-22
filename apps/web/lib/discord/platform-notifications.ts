/**
 * Platform Admin Notifications
 *
 * Sends real-time notifications to:
 * - Discord: single-line messages to a platform-wide channel (DISCORD_ADMIN_WEBHOOK_URL)
 * - fromHello: engagement events for user analytics and automation (FROMHELLO_API_URL)
 *
 * Both channels are optional and activated independently via environment variables.
 * This is separate from per-store Discord notifications (rich embeds configured
 * per store via discordWebhookUrl in the database).
 *
 * The Louez team reads them: they carry what happened, in which store, and
 * never what a store's renters or team members are (their names, e-mails), nor
 * what a user wrote (an AI prompt). The store owner's own e-mail goes to
 * fromHello only, keyed on their account.
 *
 * A test reservation (packages/db test-reservations.ts) is no business either,
 * but the team still sees it happen: its reservation and payment lines go to
 * Discord tagged `[TEST]`, with no take (it earns Louez nothing), and nothing of
 * it goes to fromHello.
 *
 * All functions are fire-and-forget: they never throw and never block the caller.
 */

import type { AiContentReportNotice } from "@louez/api/contracts/ai-content-reports";
import { db, isDemoStore } from "@louez/db";
import { isDemoOwnerEmail } from "@/lib/demo/constants";
import { storeMembers, stores } from "@louez/db";
import { eq } from "drizzle-orm";
import { getStorefrontUrl } from "@/lib/storefront-url";
import type { SignInMethod } from "@/lib/utils/util.sign-in-method";
import { env } from "@/env";
import { providerSignal } from "@/lib/api/effect-signal";
import {
  type StorePricing,
  louezTakeOnPayment,
  louezTakeOnReservation,
  readStorePricing,
} from "@/lib/billing/louez-take";
import {
  type LouezTake,
  UNKNOWN_PRICING_LABEL,
  formatLouezTake,
  planName,
} from "@/lib/billing/louez-take-core";
import { log } from "@/lib/evlog";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface StoreInfo {
  id: string;
  name: string;
  slug: string;
}

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

/**
 * Check if platform notifications are enabled.
 * Use this to skip expensive work (DB queries, string building) when disabled.
 */
function isEnabled(): boolean {
  return !!env.DISCORD_ADMIN_WEBHOOK_URL;
}

/**
 * Send a plain-text message to the platform admin Discord webhook.
 * Returns immediately if DISCORD_ADMIN_WEBHOOK_URL is not set.
 */
/** Posts to the platform's webhook; throws when Discord did not take it. */
async function sendOrThrow(message: string): Promise<void> {
  if (!env.DISCORD_ADMIN_WEBHOOK_URL) return;
  const res = await fetch(env.DISCORD_ADMIN_WEBHOOK_URL, {
    method: "POST",
    // An outbox sender's abort and timeout (lib/api/effect-signal.ts).
    signal: providerSignal(),
    headers: { "Content-Type": "application/json" },
    // No line pings anyone: a store or product name such as "@everyone" stays text.
    body: JSON.stringify({
      content: message,
      username: "Louez",
      flags: 4,
      allowed_mentions: { parse: [] },
    }),
  });
  if (!res.ok) {
    throw new Error(
      `[Discord] Webhook returned ${res.status}: ${await res.text().catch(() => "")}`,
    );
  }
}

async function send(message: string): Promise<void> {
  try {
    await sendOrThrow(message);
  } catch (error) {
    console.error("[Discord] Webhook failed:", error);
  }
}

// ---------------------------------------------------------------------------
// fromHello event tracking (server-side, fire-and-forget)
// ---------------------------------------------------------------------------

/**
 * Resolve the owner userId for a store. Returns undefined if not found.
 */
async function resolveStoreOwner(storeId: string): Promise<string | undefined> {
  try {
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
      columns: { userId: true },
    });
    return store?.userId;
  } catch {
    return undefined;
  }
}

/** Sends an event to fromHello; throws when it did not take it. */
async function trackFromHelloOrThrow(
  eventName: string,
  properties: Record<string, unknown> = {},
  options?: { externalId?: string; storeId?: string },
): Promise<void> {
  if (!env.FROMHELLO_API_URL || !env.FROMHELLO_API_KEY) return;
  // Resolve externalId: use explicit value, or look up store owner.
  // The store owner's userId (Better Auth) is sent as fromHello's
  // externalId — fromHello find-or-creates a profile keyed on it.
  let externalId = options?.externalId;
  if (!externalId && options?.storeId) {
    externalId = await resolveStoreOwner(options.storeId);
  }
  const res = await fetch(`${env.FROMHELLO_API_URL}/api/events`, {
    method: "POST",
    signal: providerSignal(),
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.FROMHELLO_API_KEY,
    },
    body: JSON.stringify({
      name: eventName,
      source: "api",
      properties,
      ...(externalId && { externalId }),
    }),
  });
  if (!res.ok) throw new Error(`fromHello returned ${res.status}`);
}

async function trackFromHello(
  eventName: string,
  properties: Record<string, unknown> = {},
  options?: { externalId?: string; storeId?: string },
): Promise<void> {
  try {
    await trackFromHelloOrThrow(eventName, properties, options);
  } catch {
    // Fire-and-forget: never block the caller
  }
}

/**
 * Update profile attributes on fromHello, keyed by integrator-supplied
 * externalId. Hits the /by-external/ route, which find-or-creates the
 * profile so the first call from a previously-unknown user still works.
 * Fire-and-forget.
 */
async function setFromHelloProfile(
  externalId: string,
  attributes: Record<string, unknown>,
): Promise<void> {
  if (!env.FROMHELLO_API_URL || !env.FROMHELLO_API_KEY) return;

  try {
    await fetch(
      `${env.FROMHELLO_API_URL}/api/profiles/by-external/${encodeURIComponent(externalId)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.FROMHELLO_API_KEY,
        },
        body: JSON.stringify(attributes),
      },
    );
  } catch {
    // Fire-and-forget
  }
}

/**
 * A name a user chose (a store's, a product's) as Discord shows it: on one
 * line, its markdown escaped, so "](https://…)" can neither end the store's
 * link nor start another, and "<@…>" is no mention. Pings are off for every
 * line besides (`allowed_mentions`).
 */
function discordText(text: string): string {
  return text.replace(/[\r\n]+/g, " ").replace(/[\\`*_~|>#[\]()<]/g, "\\$&");
}

/** Build a Discord markdown link to a store's storefront. */
function storeLink(name: string, slug: string): string {
  return `[${discordText(name)}](${getStorefrontUrl(slug)})`;
}

/** The store's plan or tariff (lib/billing/louez-take.ts); null when it cannot be read. */
async function readPricing(storeId: string): Promise<StorePricing | null> {
  try {
    return await readStorePricing(storeId);
  } catch (error) {
    log.warn({ discord: { event: "store_pricing_unreadable", storeId, error: String(error) } });
    return null;
  }
}

/** The store prefix of most messages: [StoreName](url) [Pro | Ultra | Ancien tarif | 4 %] */
function prefixOf(store: StoreInfo, pricing: StorePricing | null): string {
  return `${storeLink(store.name, store.slug)} [${pricing?.label ?? UNKNOWN_PRICING_LABEL}]`;
}

async function storePrefix(store: StoreInfo): Promise<string> {
  return prefixOf(store, await readPricing(store.id));
}

/**
 * The bold part of a transaction's line: what Louez got or will get from it. A fact
 * it cannot read makes it unknown, never fails the message.
 */
async function takeSuffix(
  storeId: string,
  currency: string,
  read: () => Promise<LouezTake | null>,
): Promise<string> {
  try {
    return formatLouezTake(await read(), currency);
  } catch (error) {
    log.warn({ discord: { event: "louez_take_unreadable", storeId, error: String(error) } });
    return formatLouezTake({ state: "unknown" }, currency);
  }
}

// ---------------------------------------------------------------------------
// Tier 1 — Authentication & Account
// ---------------------------------------------------------------------------

/**
 * The platform's notice that a store went live, on one channel: an outbox
 * sender (packages/api services/launch.ts). Throws when it did not go out;
 * `beforeSend` checks the sender still holds its row.
 */
export async function sendPlatformStoreLaunched(
  channel: "discord" | "fromhello",
  store: StoreInfo,
  beforeSend: () => Promise<void>,
): Promise<{ skipped: string } | undefined> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return { skipped: "demo store" };
  if (channel === "fromhello") {
    if (!env.FROMHELLO_API_URL || !env.FROMHELLO_API_KEY)
      return { skipped: "fromHello is not set up" };
    await beforeSend();
    await trackFromHelloOrThrow(
      "store_created",
      { storeName: store.name, storeSlug: store.slug },
      { storeId: store.id },
    );
    return undefined;
  }
  if (!isEnabled()) return { skipped: "the platform webhook is not set up" };
  const prefix = await storePrefix(store);
  await beforeSend();
  await sendOrThrow(`🏪 ${prefix} completed onboarding`);
  return undefined;
}

export async function notifyUserSignedIn(
  userId: string,
  email: string,
  method: SignInMethod,
): Promise<void> {
  // A demo store's visitor (lib/demo) is no user to announce.
  if (isDemoOwnerEmail(email)) return;
  trackFromHello("user_signed_in", { email, method }, { externalId: userId }).catch(() => {});
  if (!isEnabled()) return;

  // Resolve the user's primary store for context
  const membership = await db.query.storeMembers.findFirst({
    where: eq(storeMembers.userId, userId),
  });

  if (membership) {
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, membership.storeId),
    });
    if (store) {
      const prefix = await storePrefix({ id: store.id, name: store.name, slug: store.slug });
      await send(`🔑 ${prefix} signed in via ${method}`);
      return;
    }
  }

  // No store yet (new user who hasn't completed onboarding): no e-mail in the channel.
  await send(`🔑 an account without a store signed in via ${method}`);
}

// ---------------------------------------------------------------------------
// Tier 2 — Subscriptions
// ---------------------------------------------------------------------------

export async function notifySubscriptionActivated(
  store: StoreInfo,
  planSlug: string,
  interval: "monthly" | "yearly",
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "subscription_activated",
    { storeName: store.name, plan: planSlug, interval },
    { storeId: store.id },
  ).catch(() => {});
  resolveStoreOwner(store.id)
    .then((userId) => {
      if (userId) setFromHelloProfile(userId, { plan: planSlug, planInterval: interval });
    })
    .catch(() => {});
  if (!isEnabled()) return;
  const link = storeLink(store.name, store.slug);
  await send(
    `⬆️ ${link} [${planName(planSlug)}] subscribed to ${planName(planSlug)} (${interval})`,
  );
}

export async function notifySubscriptionCancelled(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "subscription_cancelled",
    { storeName: store.name, storeSlug: store.slug },
    { storeId: store.id },
  ).catch(() => {});
  resolveStoreOwner(store.id)
    .then((userId) => {
      if (userId) setFromHelloProfile(userId, { plan: "cancelled", planInterval: null });
    })
    .catch(() => {});
  if (!isEnabled()) return;
  // Read after the cancellation: the tag shows the tariff the store is back on.
  const prefix = await storePrefix(store);
  await send(`⬇️ ${prefix} subscription cancelled`);
}

/**
 * A store paid a second plan through another open Checkout: its row keeps the
 * subscription it held, and staff cancel and refund the extra one in Stripe.
 */
export async function notifyExtraPlanSubscription(
  store: StoreInfo,
  keptSubscriptionId: string,
  extraSubscriptionId: string,
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  if (!isEnabled()) return;
  const link = storeLink(store.name, store.slug);
  await send(
    `⚠️ ${link} paid a second plan subscription: ${extraSubscriptionId} is not recorded, the store keeps ${keptSubscriptionId}. Cancel and refund ${extraSubscriptionId} in Stripe.`,
  );
}

/**
 * Sync the store owner's payment-method status to their fromHello profile as the
 * `hasPaymentMethod` attribute. Drives activation journeys (e.g. an email nudge to a
 * pay-as-you-go owner to add a card and "lock" their offer). Fire-and-forget: never
 * throws or blocks the caller; no-op if the owner can't be resolved or fromHello is off.
 */
export async function syncStorePaymentMethodStatus(
  storeId: string,
  hasPaymentMethod: boolean,
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, storeId)) return;
  const userId = await resolveStoreOwner(storeId);
  if (!userId) return;
  await setFromHelloProfile(userId, { hasPaymentMethod });
}

// ---------------------------------------------------------------------------
// Tier 3 — Reservations
// ---------------------------------------------------------------------------

/** Whether a reservation's line is about a test reservation (packages/db test-reservations.ts). */
interface TestReservationFlag {
  isTest?: boolean;
}

/** The tag that opens a test reservation's line, right after its emoji. */
const TEST_TAG = "[TEST] ";

const testTag = (isTest: boolean | undefined): string => (isTest ? TEST_TAG : "");

interface NewReservation extends TestReservationFlag {
  /** The reservation's id, to read what Louez gets from it. */
  id: string;
  number: string;
  totalAmount: number;
  currency?: string;
}

/** A new reservation, as the platform hears of it: the fromHello event and the Discord line. */
const newReservationEvent = {
  properties: (store: StoreInfo, reservation: NewReservation) => ({
    storeName: store.name,
    reservationNumber: reservation.number,
    totalAmount: reservation.totalAmount,
    currency: reservation.currency || "EUR",
  }),
  line: (prefix: string, reservation: NewReservation, take: string) =>
    `📦 ${testTag(reservation.isTest)}${prefix} new reservation #${reservation.number} — ${reservation.totalAmount.toFixed(2)} ${(reservation.currency || "EUR").toUpperCase()}${take}`,
};

/**
 * The Discord line of a new reservation, with what Louez will get from it: nothing
 * for a test one, whose take is not even read.
 */
async function newReservationLine(store: StoreInfo, reservation: NewReservation): Promise<string> {
  const pricing = await readPricing(store.id);
  if (reservation.isTest)
    return newReservationEvent.line(prefixOf(store, pricing), reservation, "");
  const take = await takeSuffix(store.id, reservation.currency || "EUR", async () =>
    pricing ? louezTakeOnReservation(store.id, reservation.id, pricing) : { state: "unknown" },
  );
  return newReservationEvent.line(prefixOf(store, pricing), reservation, take);
}

export async function notifyNewReservation(
  store: StoreInfo,
  reservation: NewReservation,
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  if (!reservation.isTest) {
    trackFromHello("reservation_created", newReservationEvent.properties(store, reservation), {
      storeId: store.id,
    }).catch(() => {});
  }
  if (!isEnabled()) return;
  await send(await newReservationLine(store, reservation));
}

/**
 * One platform channel of a new reservation, for an outbox row (packages/api
 * platform/effects.ts): throws when it did not go out, and answers `skipped`
 * when the channel is not set up here, or is fromHello for a test reservation.
 * `beforeSend` runs right before the call.
 */
export async function sendPlatformReservationCreated(
  channel: "discord" | "fromhello",
  store: StoreInfo,
  reservation: NewReservation,
  beforeSend: () => Promise<void>,
): Promise<{ skipped: string } | undefined> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return { skipped: "demo store" };
  if (channel === "fromhello") {
    if (reservation.isTest) return { skipped: "test reservation" };
    if (!env.FROMHELLO_API_URL || !env.FROMHELLO_API_KEY)
      return { skipped: "fromHello is not set up" };
    await beforeSend();
    await trackFromHelloOrThrow(
      "reservation_created",
      newReservationEvent.properties(store, reservation),
      {
        storeId: store.id,
      },
    );
    return undefined;
  }
  if (!isEnabled()) return { skipped: "the platform webhook is not set up" };
  const line = await newReservationLine(store, reservation);
  await beforeSend();
  await sendOrThrow(line);
  return undefined;
}

type ReservationStatusKind = "confirmed" | "rejected" | "cancelled" | "picked_up" | "completed";

/** A reservation's status change, as the platform hears of it: the fromHello event and the Discord line. */
const reservationStatusEvents: Record<
  ReservationStatusKind,
  {
    event: string;
    properties: (input: ReservationStatusEvent) => Record<string, unknown>;
    line: (prefix: string, input: ReservationStatusEvent) => string;
  }
> = {
  confirmed: {
    event: "reservation_confirmed",
    properties: ({ store, number }) => ({ storeName: store.name, reservationNumber: number }),
    line: (prefix, { number, isTest }) =>
      `✅ ${testTag(isTest)}${prefix} reservation #${number} confirmed`,
  },
  rejected: {
    event: "reservation_rejected",
    properties: ({ store, number }) => ({ storeName: store.name, reservationNumber: number }),
    line: (prefix, { number, isTest }) =>
      `🚫 ${testTag(isTest)}${prefix} reservation #${number} rejected`,
  },
  cancelled: {
    event: "reservation_cancelled",
    properties: ({ store, number }) => ({ storeName: store.name, reservationNumber: number }),
    line: (prefix, { number, isTest }) =>
      `❌ ${testTag(isTest)}${prefix} reservation #${number} cancelled`,
  },
  picked_up: {
    event: "equipment_picked_up",
    properties: ({ store, number }) => ({ storeName: store.name, reservationNumber: number }),
    line: (prefix, { number, isTest }) =>
      `📤 ${testTag(isTest)}${prefix} equipment picked up for #${number}`,
  },
  completed: {
    event: "reservation_completed",
    properties: ({ store, number, totalAmount, currency }) => ({
      storeName: store.name,
      reservationNumber: number,
      totalAmount,
      currency: (currency || "EUR").toUpperCase(),
    }),
    line: (prefix, { number, totalAmount, currency, isTest }) =>
      `🏁 ${testTag(isTest)}${prefix} reservation #${number} completed — ${(totalAmount ?? 0).toFixed(2)} ${(currency || "EUR").toUpperCase()}`,
  },
};

interface ReservationStatusEvent extends TestReservationFlag {
  store: StoreInfo;
  number: string;
  totalAmount?: number;
  currency?: string;
}

function notifyReservationStatus(kind: ReservationStatusKind, input: ReservationStatusEvent) {
  const event = reservationStatusEvents[kind];
  if (!input.isTest) {
    trackFromHello(event.event, event.properties(input), { storeId: input.store.id }).catch(
      () => {},
    );
  }
  if (!isEnabled()) return Promise.resolve();
  return storePrefix(input.store).then((prefix) => send(event.line(prefix, input)));
}

/**
 * One platform channel of a reservation's status change, for an outbox row
 * (packages/api platform/effects.ts): throws when it did not go out, and
 * answers `skipped` when the channel is not set up here, or is fromHello for a
 * test reservation. `beforeSend` runs right before the call.
 */
export async function sendPlatformReservationStatus(
  channel: "discord" | "fromhello",
  kind: ReservationStatusKind,
  input: ReservationStatusEvent,
  beforeSend: () => Promise<void>,
): Promise<{ skipped: string } | undefined> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, input.store.id)) return { skipped: "demo store" };
  const event = reservationStatusEvents[kind];
  if (channel === "fromhello") {
    if (input.isTest) return { skipped: "test reservation" };
    if (!env.FROMHELLO_API_URL || !env.FROMHELLO_API_KEY)
      return { skipped: "fromHello is not set up" };
    await beforeSend();
    await trackFromHelloOrThrow(event.event, event.properties(input), { storeId: input.store.id });
    return undefined;
  }
  if (!isEnabled()) return { skipped: "the platform webhook is not set up" };
  const prefix = await storePrefix(input.store);
  await beforeSend();
  await sendOrThrow(event.line(prefix, input));
  return undefined;
}

export async function notifyReservationConfirmed(
  store: StoreInfo,
  reservationNumber: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  await notifyReservationStatus("confirmed", { store, number: reservationNumber, isTest });
}

export async function notifyReservationRejected(
  store: StoreInfo,
  reservationNumber: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  await notifyReservationStatus("rejected", { store, number: reservationNumber, isTest });
}

export async function notifyReservationCancelled(
  store: StoreInfo,
  reservationNumber: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  await notifyReservationStatus("cancelled", { store, number: reservationNumber, isTest });
}

export async function notifyEquipmentPickedUp(
  store: StoreInfo,
  reservationNumber: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  await notifyReservationStatus("picked_up", { store, number: reservationNumber, isTest });
}

export async function notifyReservationCompleted(
  store: StoreInfo,
  reservationNumber: string,
  totalAmount: number,
  currency?: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  await notifyReservationStatus("completed", {
    store,
    number: reservationNumber,
    totalAmount,
    currency,
    isTest,
  });
}

// ---------------------------------------------------------------------------
// Tier 4 — Payments
// ---------------------------------------------------------------------------

export async function notifyPaymentReceived(
  store: StoreInfo,
  reservationNumber: string,
  amount: number,
  currency: string | undefined,
  /** The payment's row, to read what Louez got or will get from it. */
  paymentId: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  const cur = (currency || "EUR").toUpperCase();
  if (!isTest) {
    trackFromHello(
      "payment_received",
      { storeName: store.name, reservationNumber, amount, currency: cur },
      { storeId: store.id },
    ).catch(() => {});
  }
  if (!isEnabled()) return;
  const pricing = await readPricing(store.id);
  const formatted = amount.toFixed(2);
  // A test reservation's payment earns Louez nothing: its take is not even read.
  const take = isTest
    ? ""
    : await takeSuffix(store.id, cur, async () =>
        pricing ? louezTakeOnPayment(store.id, paymentId, cur, pricing) : { state: "unknown" },
      );
  await send(
    `💰 ${testTag(isTest)}${prefixOf(store, pricing)} payment received for #${reservationNumber} — ${formatted} ${cur}${take}`,
  );
}

export async function notifyPaymentFailed(
  store: StoreInfo,
  reservationNumber: string,
  { isTest }: TestReservationFlag = {},
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  if (!isTest) {
    trackFromHello(
      "payment_failed",
      { storeName: store.name, reservationNumber },
      { storeId: store.id },
    ).catch(() => {});
  }
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`⚠️ ${testTag(isTest)}${prefix} payment failed for #${reservationNumber}`);
}

// ---------------------------------------------------------------------------
// Tier 5 — Store Management
// ---------------------------------------------------------------------------

export async function notifyProductCreated(store: StoreInfo, productName: string): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "product_created",
    { storeName: store.name, productName },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`🏷️ ${prefix} new product: ${discordText(productName)}`);
}

export async function notifyProductUpdated(store: StoreInfo, productName: string): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "product_updated",
    { storeName: store.name, productName },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`📝 ${prefix} updated product: ${discordText(productName)}`);
}

/** A store's new customer: the fact only, never who the renter is. */
export async function notifyCustomerCreated(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello("customer_created", { storeName: store.name }, { storeId: store.id }).catch(
    () => {},
  );
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`👤 ${prefix} new customer`);
}

/** A store's team invitation: the fact only, never who was invited. */
export async function notifyTeamMemberInvited(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello("team_member_invited", { storeName: store.name }, { storeId: store.id }).catch(
    () => {},
  );
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`👥 ${prefix} invited a team member`);
}

export async function notifyStripeConnected(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "stripe_connected",
    { storeName: store.name, storeSlug: store.slug },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`💳 ${prefix} connected Stripe account`);
}

export async function notifyStoreSettingsUpdated(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "settings_updated",
    { storeName: store.name, storeSlug: store.slug },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`⚙️ ${prefix} updated store settings`);
}

export async function notifyNotificationSettingsUpdated(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "notification_settings_updated",
    { storeName: store.name, storeSlug: store.slug },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`🔔 ${prefix} updated notification settings`);
}

export async function notifySmsCreditsTopup(store: StoreInfo, quantity: number): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello(
    "sms_credits_purchased",
    { storeName: store.name, quantity },
    { storeId: store.id },
  ).catch(() => {});
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`📱 ${prefix} purchased ${quantity} SMS credits`);
}

// ---------------------------------------------------------------------------
// Tier 6 — AI Chat
// ---------------------------------------------------------------------------

/** A new AI conversation: the fact only, never what the user wrote. */
export async function notifyAiChatStarted(store: StoreInfo): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return;
  trackFromHello("ai_chat_started", { storeName: store.name }, { storeId: store.id }).catch(
    () => {},
  );
  if (!isEnabled()) return;
  const prefix = await storePrefix(store);
  await send(`🤖 ${prefix} new AI conversation`);
}

export async function notifyAiRateLimitHit(
  storeId: string,
  userId: string,
  window: "minute" | "hour" | "day",
  count: number,
  limit: number,
): Promise<void> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, storeId)) return;
  trackFromHello(
    "ai_rate_limit_hit",
    { window, count, limit },
    { externalId: userId, storeId },
  ).catch(() => {});
  if (!isEnabled()) return;

  try {
    const store = await db.query.stores.findFirst({
      where: eq(stores.id, storeId),
      columns: { id: true, name: true, slug: true },
    });
    if (!store) return;

    const user = await db.query.storeMembers.findFirst({
      where: eq(storeMembers.userId, userId),
      columns: { userId: true },
    });

    const prefix = await storePrefix(store);
    await send(
      `🤖 ${prefix} AI rate limit hit — ${count}/${limit} per ${window} (user ${user?.userId ?? userId})`,
    );
  } catch (error) {
    console.error("[Discord] AI rate limit notification failed:", error);
  }
}

/**
 * A member reported AI-generated content (lib/ai/content-report-effects.ts):
 * that a report came in, where and why, and its id, which the report's e-mail
 * quotes. Never what the AI said nor what the member wrote. Throws when
 * Discord did not take it, for the outbox to retry.
 */
export async function sendAiContentReported(
  notice: AiContentReportNotice,
  beforeSend: () => Promise<void>,
): Promise<{ skipped: string } | undefined> {
  if (!isEnabled()) return { skipped: "the platform webhook is not set up" };
  const prefix = await storePrefix(notice.store);
  await beforeSend();
  await sendOrThrow(
    `🚩 ${prefix} AI content reported: ${notice.surface}, ${notice.reason} (report ${notice.reportId})`,
  );
  return undefined;
}

// ---------------------------------------------------------------------------
// Billing service sync
// ---------------------------------------------------------------------------

/**
 * A billing sync alert (lib/billing-sync/alerts.ts), which already limits each kind
 * to one message an hour. The message holds ids and counts, never personal data.
 */
export async function notifyBillingAlert(kind: string, message: string): Promise<void> {
  if (!isEnabled()) return;
  // Discord refuses messages over 2,000 characters.
  const text = message.length > 1800 ? `${message.slice(0, 1800)}…` : message;
  await send(`🧾 Billing sync alert (${kind}): ${text}`);
}

// ---------------------------------------------------------------------------
// Integration requests
// ---------------------------------------------------------------------------

/**
 * A store asked for an integration Louez does not have yet (Settings →
 * Integrations). What the user typed is quoted, mentions neutralised.
 */
/** Whether the request reached the team's channel (false when off, a demo store, or failed). */
export async function notifyIntegrationRequested(
  store: StoreInfo,
  tool: string,
  usage?: string,
): Promise<boolean> {
  // A demo store (lib/demo) is no business to report.
  if (await isDemoStore(db, store.id)) return false;
  if (!isEnabled()) return false;
  const quote = (text: string, max: number) =>
    (text.length > max ? `${text.slice(0, max)}…` : text).replaceAll("@", "@​");
  const prefix = await storePrefix(store);
  const detail = usage ? ` — "${quote(usage, 400)}"` : "";
  try {
    await sendOrThrow(`🧩 ${prefix} integration request: **${quote(tool, 120)}**${detail}`);
    return true;
  } catch (error) {
    console.error("[Discord] Webhook failed:", error);
    return false;
  }
}
