import {
  type Database,
  type DatabaseOnConnection,
  type StoreStripeAccountStatus,
  type Transaction,
  db,
  excludeDemoStores,
  isPaymentReceiptSql,
  isStripePaymentSql,
  markReservationIds,
  markStore,
  paymentDisputes,
  paymentRefundOperations,
  payments,
  reservationActivity,
  reservations,
  runUnderNamedLock,
  storeMembers,
  storeStripeAccounts,
  stores,
  users,
} from "@louez/db";
import { hasPermission } from "@louez/utils";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  connectAccountParams,
  createOnboardingLink,
  getAccountStatus,
  isPlatformManagedConnectAccount,
  type ConnectAccountStatus,
  type StripeConnectClient,
} from "../adapters/stripe-connect";
import { analyticsEventIdentity, enqueueEffects } from "../platform/effects";
import { apiError, isApiError, platformErrors } from "../platform/errors";
import { logProviderError } from "../platform/sanitize-error";
import type { ApiPorts, UrlsPort } from "../platform/ports";

/**
 * Stripe Connect for a store: open its connected account, send the user to
 * Stripe's hosted onboarding, read the account back. The dashboard's payment
 * settings, the agent's handoffs and their return pages share it; the
 * `account.updated` webhook writes the same columns from Stripe's event.
 *
 * A store has one active account, the one `stores.stripe_account_id` holds, and
 * keeps every account it had in `store_stripe_accounts`. A store on an account the
 * platform manages (Express, Custom) moves to a Standard account of its own without
 * a pause: the new account is onboarded while the active one keeps taking payments
 * (`startConnectAccountMigration`), and becomes the active one in one transaction
 * once Stripe enables its charges (`completeConnectAccountMigration`). The account it
 * leaves is `legacy_refund_only`: its payments, refunds, holds and disputes stay the
 * store's, on the account their rows name, and nothing new is charged on it.
 */

/** What these flows read of the store row. */
export interface ConnectStore {
  id: string;
  userId: string;
  name: string;
  slug: string;
  description: string | null;
  email: string | null;
  phone: string | null;
  settings: { country?: string | null } | null;
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean | null;
}

export const stripeConnectErrors = {
  notConfigured: () =>
    apiError("CONFLICT", "STRIPE_NOT_CONFIGURED", {
      message: "This Louez instance has no Stripe set up, so stores cannot take online payments.",
      i18nKey: "errors.stripeNotConfigured",
    }),
  alreadyConnected: () =>
    apiError("CONFLICT", "STRIPE_ALREADY_CONNECTED", {
      message:
        "The store's Stripe account already takes payments. Read payments_sync_stripe_status for its state.",
      i18nKey: "errors.stripe.alreadyConnected",
    }),
  emailRequired: () =>
    apiError("CONFLICT", "STORE_EMAIL_REQUIRED", {
      message:
        "Stripe needs an email for the account: set the store's contact email (settings_update_store_info) first.",
      i18nKey: "errors.email",
    }),
  noAccount: () =>
    apiError("CONFLICT", "NO_STRIPE_ACCOUNT", {
      message:
        "The store has no Stripe account yet. Start one with payments_start_stripe_onboarding.",
      i18nKey: "errors.noStripeAccount",
    }),
  migrationNotEligible: () =>
    apiError("CONFLICT", "STRIPE_MIGRATION_NOT_ELIGIBLE", {
      message:
        "The store's Stripe account is already its own Standard account: there is no account to move to.",
    }),
  paymentNotInStripe: () =>
    apiError("CONFLICT", "PAYMENT_NOT_IN_STRIPE", {
      message:
        "This payment was not taken through Stripe, or Stripe has no payment for it yet: there is nothing to open there.",
    }),
  unavailable: (i18nKey: string) =>
    apiError("INTERNAL_SERVER_ERROR", "STRIPE_UNAVAILABLE", {
      message: "Stripe did not answer as expected. Try again in a moment.",
      i18nKey,
      retryable: true,
    }),
};

/** The configured client, or STRIPE_NOT_CONFIGURED. */
export function requireConnectClient(ports: Pick<ApiPorts, "stripeConnect">): StripeConnectClient {
  const client = ports.stripeConnect?.() ?? null;
  if (!client) throw stripeConnectErrors.notConfigured();
  return client;
}

/** The store's Connect columns, which are in its billing snapshot. */
export type ConnectColumns = Partial<
  Pick<
    typeof stores.$inferInsert,
    "stripeAccountId" | "stripeChargesEnabled" | "stripeOnboardingComplete"
  >
>;

// --- The store's accounts --------------------------------------------------------

/**
 * Every transaction of a store's accounts runs READ COMMITTED: what it reads after the
 * store's lock (payments, extension attempts, account rows) as committed then, and no
 * gap lock of its writes on a store's account rows blocks another store's.
 */
const CONNECT_TRANSACTION = { isolationLevel: "read committed" } as const;

/**
 * Locks the store's row and reads its active account: the first lock of every write
 * of its Connect accounts, before any plain read.
 */
async function lockConnectStore(
  tx: Transaction,
  storeId: string,
): Promise<{ readonly stripeAccountId: string | null } | null> {
  const [store] = await tx
    .select({ stripeAccountId: stores.stripeAccountId })
    .from(stores)
    .where(eq(stores.id, storeId))
    .for("update");
  return store ?? null;
}

/** Rows locked or named in one statement. */
const NAMING_CHUNK = 500;

const chunksOf = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / NAMING_CHUNK) }, (_, index) =>
    items.slice(index * NAMING_CHUNK, (index + 1) * NAMING_CHUNK),
  );

/** The store's row of the account: stores of one merchant may share an account. */
const storeAccountRow = (storeId: string, accountId: string) =>
  and(eq(storeStripeAccounts.storeId, storeId), eq(storeStripeAccounts.stripeAccountId, accountId));

/**
 * Whether Stripe said the platform lost access to the store's account
 * (`recordConnectAccountDeauthorized`), and no connection made it active again since.
 */
async function isDeauthorized(
  database: Executor | Transaction,
  storeId: string,
  accountId: string,
): Promise<boolean> {
  const [row] = await database
    .select({ deauthorizedAt: storeStripeAccounts.deauthorizedAt })
    .from(storeStripeAccounts)
    .where(storeAccountRow(storeId, accountId));
  return row?.deauthorizedAt != null;
}

/**
 * An extension attempt (apps/web lib/reservations/extension.types.ts) that names no
 * account and still may reach one: open, its session created or not, or with a session
 * whose refund may still be asked.
 */
const unnamedExtensionAttemptSql = sql`(
  JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.kind')) = 'rental_extension'
  AND JSON_EXTRACT(${reservationActivity.metadata}, '$.stripeAccountId') IS NULL
  AND (
    JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.status')) = 'checkout'
    OR JSON_EXTRACT(${reservationActivity.metadata}, '$.sessionId') IS NOT NULL
  )
)`;

/**
 * The account the store's refund operations tie each of `paymentIds` to, as the
 * payment they refund or the refund they recorded: the one they name, or null when
 * they name several, and which account took the payment is not known. A payment no
 * operation names is not in the map.
 */
async function refundOperationAccounts(
  tx: Transaction,
  storeId: string,
  paymentIds: readonly string[],
): Promise<Map<string, string | null>> {
  const o = paymentRefundOperations;
  const named = new Map<string, Set<string>>();
  const wanted = new Set(paymentIds);
  for (const ids of chunksOf(paymentIds)) {
    const rows = await tx
      .select({
        paymentId: o.paymentId,
        refundPaymentId: o.refundPaymentId,
        accountId: o.stripeAccountId,
      })
      .from(o)
      .where(
        and(eq(o.storeId, storeId), or(inArray(o.paymentId, ids), inArray(o.refundPaymentId, ids))),
      );
    for (const row of rows) {
      for (const paymentId of [row.paymentId, row.refundPaymentId]) {
        if (!paymentId || !wanted.has(paymentId)) continue;
        const accounts = named.get(paymentId) ?? new Set<string>();
        accounts.add(row.accountId);
        named.set(paymentId, accounts);
      }
    }
  }
  return new Map(
    [...named].map(([paymentId, accounts]) => [
      paymentId,
      accounts.size === 1 ? ([...accounts][0] ?? null) : null,
    ]),
  );
}

/**
 * Keeps `accountId` as an account the store has had: a row for it, `legacy_refund_only`
 * when the store had none. Run under the store's row lock.
 */
async function keepStoreAccount(tx: Transaction, storeId: string, accountId: string) {
  const [row] = await tx
    .select({ id: storeStripeAccounts.id })
    .from(storeStripeAccounts)
    .where(storeAccountRow(storeId, accountId))
    .for("update");
  if (row) return;
  await tx.insert(storeStripeAccounts).values({
    id: nanoid(),
    storeId,
    stripeAccountId: accountId,
    status: "legacy_refund_only",
  });
}

/**
 * Names `accountId`, the store's account until it changes, on what the store took or
 * started on it without naming it: its Stripe payments written before payments kept
 * their account, and its extension attempts written before attempts kept theirs, whose
 * session was created, or is being created, on it. A payment the store's refund
 * operations tie to one account names that one instead, which the store keeps as an
 * account it had; one they tie to several stays unnamed. An attempt's resumption,
 * return, cancellation, refund and reconciliation then reach that account only, and no
 * second session is opened on another. Run under the store's row lock, before the
 * store's account changes. The reservations of those rows are locked first, in id
 * order, then the rows, as every writer of a reservation's payments and history does.
 * The billing snapshot reads the store's account for a payment that names none (apps/web
 * lib/billing-sync/snapshots/reservation-payments.ts): a payment named `accountId` reads
 * the same account after; the reservations of the others are marked.
 */
async function nameLeavingAccount(
  tx: Transaction,
  storeId: string,
  accountId: string,
): Promise<void> {
  const unnamedPayments = await tx
    .select({ id: payments.id, reservationId: payments.reservationId })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(
      and(
        eq(reservations.storeId, storeId),
        isNull(payments.stripeAccountId),
        isStripePaymentSql(),
      ),
    );
  const unnamedAttempts = await tx
    .select({ id: reservationActivity.id, reservationId: reservationActivity.reservationId })
    .from(reservationActivity)
    .innerJoin(reservations, eq(reservations.id, reservationActivity.reservationId))
    .where(
      and(
        eq(reservations.storeId, storeId),
        eq(reservationActivity.activityType, "modified"),
        unnamedExtensionAttemptSql,
      ),
    );
  const reservationIds = [
    ...new Set([...unnamedPayments, ...unnamedAttempts].map((row) => row.reservationId)),
  ].sort();
  for (const ids of chunksOf(reservationIds)) {
    await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(inArray(reservations.id, ids))
      .orderBy(asc(reservations.id))
      .for("update");
  }
  const proven = await refundOperationAccounts(
    tx,
    storeId,
    unnamedPayments.map((row) => row.id),
  );
  const paymentsByAccount = new Map<string, string[]>();
  // The billing snapshot of a payment named another account than the store's, or left
  // unnamed, reads another account than before.
  const remarked = new Set<string>();
  for (const { id, reservationId } of unnamedPayments) {
    const named = proven.has(id) ? proven.get(id) : accountId;
    if (named !== accountId) remarked.add(reservationId);
    if (!named) continue;
    paymentsByAccount.set(named, [...(paymentsByAccount.get(named) ?? []), id]);
  }
  for (const [named, ids] of paymentsByAccount) {
    if (named !== accountId) await keepStoreAccount(tx, storeId, named);
    for (const chunk of chunksOf(ids)) {
      await tx
        .update(payments)
        .set({ stripeAccountId: named })
        .where(and(inArray(payments.id, chunk), isNull(payments.stripeAccountId)));
    }
  }
  await markReservationIds(tx, [...remarked]);
  for (const rows of chunksOf(unnamedAttempts)) {
    await tx
      .update(reservationActivity)
      .set({
        metadata: sql`JSON_SET(${reservationActivity.metadata}, '$.stripeAccountId', ${accountId})`,
      })
      .where(
        and(
          inArray(
            reservationActivity.id,
            rows.map((row) => row.id),
          ),
          unnamedExtensionAttemptSql,
        ),
      );
  }
}

/**
 * Gives the store's account `accountId` the status `status`, adding the store's row
 * for it when it has none. An account made the store's active one by a connection is
 * one the platform reaches: a deauthorization recorded on it before is cleared.
 */
async function setAccountStatus(
  tx: Transaction,
  input: {
    readonly storeId: string;
    readonly accountId: string;
    readonly status: StoreStripeAccountStatus;
    readonly now: Date;
  },
): Promise<void> {
  const { storeId, accountId, status, now } = input;
  const [row] = await tx
    .select({
      status: storeStripeAccounts.status,
      deauthorizedAt: storeStripeAccounts.deauthorizedAt,
    })
    .from(storeStripeAccounts)
    .where(storeAccountRow(storeId, accountId))
    .for("update");
  const activated = status === "active" ? { activatedAt: now, deauthorizedAt: null } : {};
  if (!row) {
    await tx.insert(storeStripeAccounts).values({
      id: nanoid(),
      storeId,
      stripeAccountId: accountId,
      status,
      ...activated,
    });
    return;
  }
  // An active account Stripe deauthorized, connected again, is reached again.
  if (row.status === status && (status !== "active" || row.deauthorizedAt === null)) return;
  await tx
    .update(storeStripeAccounts)
    .set({ status, ...activated })
    .where(storeAccountRow(storeId, accountId));
}

/**
 * Gives up every account the store is onboarding to replace its active one, but `kept`:
 * Stripe's later word on them makes none of them active. Run under the store's row lock.
 */
async function giveUpOnboardings(
  tx: Transaction,
  storeId: string,
  kept: string | null,
): Promise<void> {
  await tx
    .update(storeStripeAccounts)
    .set({ status: "canceled" })
    .where(
      and(
        eq(storeStripeAccounts.storeId, storeId),
        eq(storeStripeAccounts.status, "onboarding"),
        kept ? ne(storeStripeAccounts.stripeAccountId, kept) : undefined,
      ),
    );
}

/**
 * Makes `to` the store's active account, under the store's row lock and before
 * `stores.stripe_account_id` is written: the account it leaves (`from`) keeps its
 * Stripe payments and its extensions' open attempts (`nameLeavingAccount`), and is
 * `legacy_refund_only` from then. `to` null leaves the store with no active account.
 * A store whose active account changes gives up any account it was onboarding to
 * replace the one it left, but `to`: that onboarding moved from an account the store
 * no longer holds, and Stripe's later word on it never makes it active.
 */
async function moveActiveAccount(
  tx: Transaction,
  input: {
    readonly storeId: string;
    readonly from: string | null;
    readonly to: string | null;
    readonly now: Date;
  },
): Promise<void> {
  const { storeId, from, to, now } = input;
  const leaving = from !== null && from !== to ? from : null;
  if (leaving) await nameLeavingAccount(tx, storeId, leaving);
  if (from !== to) await giveUpOnboardings(tx, storeId, to);
  // Every other account the store had active is one it leaves.
  await tx
    .update(storeStripeAccounts)
    .set({ status: "legacy_refund_only" })
    .where(
      and(
        eq(storeStripeAccounts.storeId, storeId),
        eq(storeStripeAccounts.status, "active"),
        to ? ne(storeStripeAccounts.stripeAccountId, to) : undefined,
      ),
    );
  if (leaving) {
    await setAccountStatus(tx, { storeId, accountId: leaving, status: "legacy_refund_only", now });
  }
  if (to) await setAccountStatus(tx, { storeId, accountId: to, status: "active", now });
}

/**
 * Writes the store's Connect columns and marks its billing snapshot. The
 * first write that finds charges enabled, from the webhook or a status sync,
 * marks the store's Connect as completed and queues `stripe_connect_completed`
 * in the same transaction: once per store, whatever writes after it (a
 * redelivered event, an account disabled then enabled again, a new account).
 * A write of `stripeAccountId` moves the store's active account
 * (`moveActiveAccount`); null disconnects it. Answers the ids of the rows it
 * queued, for `ports.dispatchEffects`.
 */
export async function writeConnectColumns(
  storeId: string,
  values: ConnectColumns,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    const store = await lockConnectStore(tx, storeId);
    if (!store) return [];
    return writeLockedConnectColumns(tx, storeId, store, values);
  }, CONNECT_TRANSACTION);
}

/** Whether what Stripe said of an account was written on the store (`writeActiveAccountColumns`). */
export type ActiveAccountWrite =
  | { readonly written: true; readonly effectIds: string[] }
  | { readonly written: false };

/**
 * Writes what Stripe said of `accountId` (its charges, its onboarding) on the store's
 * Connect columns, as `writeConnectColumns` does, only while it is the store's active
 * account and Stripe has not said the platform lost access to it, under the store's
 * row lock: what Stripe said of an account the store has left since is not the
 * store's, and an event older than a deauthorization never lets the store charge
 * again. Else nothing is written.
 */
export async function writeActiveAccountColumns(
  storeId: string,
  accountId: string,
  values: Omit<ConnectColumns, "stripeAccountId">,
): Promise<ActiveAccountWrite> {
  return db.transaction(async (tx): Promise<ActiveAccountWrite> => {
    const store = await lockConnectStore(tx, storeId);
    if (store?.stripeAccountId !== accountId) return { written: false };
    if (await isDeauthorized(tx, storeId, accountId)) return { written: false };
    return {
      written: true,
      effectIds: await writeLockedConnectColumns(tx, storeId, store, values),
    };
  }, CONNECT_TRANSACTION);
}

/** `writeConnectColumns`, in a transaction that holds the store's row lock. */
async function writeLockedConnectColumns(
  tx: Transaction,
  storeId: string,
  locked: { readonly stripeAccountId: string | null },
  values: ConnectColumns,
): Promise<string[]> {
  const now = new Date();
  if (values.stripeAccountId !== undefined) {
    await moveActiveAccount(tx, {
      storeId,
      from: locked.stripeAccountId,
      to: values.stripeAccountId,
      now,
    });
  }
  await tx
    .update(stores)
    .set({ ...values, updatedAt: now })
    .where(eq(stores.id, storeId));
  await markStore(tx, storeId);
  if (values.stripeChargesEnabled !== true) return [];

  const [marked] = await tx
    .update(stores)
    .set({ stripeConnectCompletedAt: now })
    .where(and(eq(stores.id, storeId), isNull(stores.stripeConnectCompletedAt)));
  if (marked.affectedRows !== 1) return [];
  const store = await tx.query.stores.findFirst({
    where: eq(stores.id, storeId),
    columns: { userId: true, createdAt: true },
  });
  if (!store) return [];
  return enqueueEffects(tx, storeId, [
    {
      type: "store.lifecycleAnalytics",
      payload: {
        ...analyticsEventIdentity(now),
        event: "stripe_connect_completed",
        ownerUserId: store.userId,
        properties: {
          details_submitted: values.stripeOnboardingComplete === true,
          seconds_since_store_created: Math.max(
            0,
            Math.round((now.getTime() - store.createdAt.getTime()) / 1000),
          ),
        },
      },
    },
  ]);
}

const columnsOf = (status: ConnectAccountStatus): ConnectColumns => ({
  stripeChargesEnabled: status.chargesEnabled,
  stripeOnboardingComplete: status.chargesEnabled && status.detailsSubmitted,
});

/** The country a store's account is opened in: its settings', France by default. */
const storeCountry = (store: ConnectStore): string =>
  (store.settings?.country || "FR").toUpperCase();

/** Drizzle on the pool, or on the one connection a named lock holds. */
type Executor = Database | DatabaseOnConnection;

/**
 * Opens a Standard account for the store at Stripe, prefilled with what Louez knows
 * of it. Stripe needs an email: the store's, else its owner's, read on `database`.
 */
async function openStandardAccount(
  database: Executor,
  client: StripeConnectClient,
  store: ConnectStore,
  urls: UrlsPort,
): Promise<string> {
  const owner = await database.query.users.findFirst({
    where: eq(users.id, store.userId),
    columns: { email: true },
  });
  const email = (store.email || owner?.email || "").trim();
  if (!email) throw stripeConnectErrors.emailRequired();

  const account = await client.accounts.create(
    connectAccountParams({
      store: {
        id: store.id,
        name: store.name,
        description: store.description,
        phone: store.phone,
        storefrontUrl: urls.storefront(store.slug, "/"),
      },
      email,
      country: storeCountry(store),
    }),
  );
  return account.id;
}

/** Whether a pending account can still be onboarded for the store: its country is the store's. */
async function fitsStoreCountry(
  client: StripeConnectClient,
  store: ConnectStore,
  accountId: string,
): Promise<boolean> {
  const status = await getAccountStatus(client, accountId);
  return !status.country || status.country.toUpperCase() === storeCountry(store);
}

/**
 * The account to onboard: the store's own while it is not chargeable yet,
 * or a new one. A Stripe account's country cannot change: a pending account
 * opened for another country is left behind, as its identity checks target
 * the wrong country anyway. So is an account the platform lost access to, which
 * Stripe no longer lets it read. An account other stores share is theirs too: its
 * onboarding is refused (PERMISSION_DENIED) to a person who does not manage every one
 * of them (`getConnectAccountAccess`), and no other account is opened in its place.
 */
async function accountToOnboard(
  client: StripeConnectClient,
  store: ConnectStore,
  urls: UrlsPort,
  viewer: ConnectAccountViewer | null,
): Promise<string> {
  if (
    store.stripeAccountId &&
    (await getConnectAccountAccess({
      storeId: store.id,
      accountId: store.stripeAccountId,
      viewer,
    })) !== "full"
  ) {
    throw platformErrors.permissionDenied("manage_settings");
  }
  if (store.stripeAccountId && store.stripeChargesEnabled) {
    throw stripeConnectErrors.alreadyConnected();
  }
  if (
    store.stripeAccountId &&
    !(await isDeauthorized(db, store.id, store.stripeAccountId)) &&
    (await fitsStoreCountry(client, store, store.stripeAccountId))
  ) {
    return store.stripeAccountId;
  }
  const accountId = await openStandardAccount(db, client, store, urls);
  await writeConnectColumns(store.id, { stripeAccountId: accountId });
  return accountId;
}

/**
 * Opens the store's connected account if it needs one, and returns a hosted
 * onboarding link that comes back to `returnUrl` (or `refreshUrl` when the
 * link expired), for `viewer` (`accountToOnboard`). Stripe's failures answer
 * STRIPE_UNAVAILABLE.
 */
export async function startConnectOnboarding(input: {
  client: StripeConnectClient;
  store: ConnectStore;
  urls: UrlsPort;
  viewer: ConnectAccountViewer | null;
  returnUrl: string;
  refreshUrl: string;
}): Promise<{ url: string; accountId: string }> {
  try {
    const accountId = await accountToOnboard(input.client, input.store, input.urls, input.viewer);
    const url = await createOnboardingLink(input.client, accountId, {
      returnUrl: input.returnUrl,
      refreshUrl: input.refreshUrl,
    });
    return { url, accountId };
  } catch (error) {
    if (isConnectError(error)) throw error;
    logProviderError("Stripe onboarding failed", error);
    throw stripeConnectErrors.unavailable("errors.stripe.onboardingFailed");
  }
}

/**
 * Reads the account from Stripe and writes what the store keeps of it:
 * charges enabled, onboarding complete. Payment mode follows by itself
 * (ADR 0004): the storefront takes payments once charges are enabled. Refused with
 * NO_STRIPE_ACCOUNT when the account is not, or no longer, the store's active one, or
 * Stripe deauthorized it (`writeActiveAccountColumns` writes nothing): what Stripe
 * says of it is not the store's, and no caller acts on it.
 */
export async function syncConnectStatus(input: {
  client: StripeConnectClient;
  storeId: string;
  accountId: string | null;
}): Promise<ConnectAccountStatus> {
  if (!input.accountId) throw stripeConnectErrors.noAccount();
  let status: ConnectAccountStatus;
  try {
    status = await getAccountStatus(input.client, input.accountId);
  } catch (error) {
    logProviderError("Stripe status sync failed", error);
    throw stripeConnectErrors.unavailable("errors.stripe.syncFailed");
  }
  const write = await writeActiveAccountColumns(input.storeId, input.accountId, columnsOf(status));
  if (!write.written) throw stripeConnectErrors.noAccount();
  return status;
}

// --- Moving to a Standard account --------------------------------------------------

/** The store's account being onboarded to replace its active one, if any. */
const onboardingAccountOf = async (database: Executor | Transaction, storeId: string) => {
  const [row] = await database
    .select({
      accountId: storeStripeAccounts.stripeAccountId,
      createdAt: storeStripeAccounts.createdAt,
    })
    .from(storeStripeAccounts)
    .where(
      and(eq(storeStripeAccounts.storeId, storeId), eq(storeStripeAccounts.status, "onboarding")),
    )
    .orderBy(desc(storeStripeAccounts.createdAt))
    .limit(1);
  return row ?? null;
};

/** How long a start waits for another start of the same store's move to end. */
const MIGRATION_LOCK_SECONDS = 30;

/**
 * Refuses a start whose store's active account is no longer the one it was asked
 * from, or no longer reached: the store disconnected, or Stripe said the platform lost
 * access to its account (NO_STRIPE_ACCOUNT: a new onboarding replaces it), or the store
 * moved to another account meanwhile (STRIPE_MIGRATION_NOT_ELIGIBLE).
 */
const refuseChangedAccount = (
  current: string | null | undefined,
  expected: string,
  deauthorized: boolean,
) => {
  if (!current) throw stripeConnectErrors.noAccount();
  if (current !== expected) throw stripeConnectErrors.migrationNotEligible();
  if (deauthorized) throw stripeConnectErrors.noAccount();
};

/**
 * The Standard account the store moves to: the one it is onboarding, unless it was
 * opened for another country than the store's, or a new one. A store onboards one
 * account at a time: a new one ends any other onboarding. Starts of one store run one
 * after the other, under a lock of their own across the database, the call that
 * opens the account at Stripe included: two at once open one account, and both answer
 * it. Every read and write of a start runs on the connection that holds that lock.
 * The store's account is read again under the lock, and under the store's row lock
 * before the new account is recorded: a store whose account changed meanwhile (it
 * disconnected, or moved), or whose account Stripe deauthorized meanwhile, records
 * nothing. An account Stripe opened for such a start
 * is never recorded, so the webhook knows nothing of it and ignores its events.
 */
async function migrationAccount(
  client: StripeConnectClient,
  store: ConnectStore & { readonly stripeAccountId: string },
  urls: UrlsPort,
): Promise<{ accountId: string; resumed: boolean }> {
  const activeAccountId = store.stripeAccountId;
  const locked = await runUnderNamedLock(
    `louez:connect-migration:${store.id}`,
    MIGRATION_LOCK_SECONDS,
    async (lockedDb) => {
      const [current] = await lockedDb
        .select({ stripeAccountId: stores.stripeAccountId })
        .from(stores)
        .where(eq(stores.id, store.id));
      refuseChangedAccount(
        current?.stripeAccountId,
        activeAccountId,
        await isDeauthorized(lockedDb, store.id, activeAccountId),
      );
      const pending = await onboardingAccountOf(lockedDb, store.id);
      if (pending && (await fitsStoreCountry(client, store, pending.accountId))) {
        return { accountId: pending.accountId, resumed: true };
      }
      const accountId = await openStandardAccount(lockedDb, client, store, urls);
      await lockedDb.transaction(async (tx) => {
        const lockedStore = await lockConnectStore(tx, store.id);
        refuseChangedAccount(
          lockedStore?.stripeAccountId,
          activeAccountId,
          await isDeauthorized(tx, store.id, activeAccountId),
        );
        await tx
          .update(storeStripeAccounts)
          .set({ status: "canceled" })
          .where(
            and(
              eq(storeStripeAccounts.storeId, store.id),
              eq(storeStripeAccounts.status, "onboarding"),
            ),
          );
        await tx.insert(storeStripeAccounts).values({
          id: nanoid(),
          storeId: store.id,
          stripeAccountId: accountId,
          status: "onboarding",
        });
      }, CONNECT_TRANSACTION);
      return { accountId, resumed: false };
    },
  );
  // Another start of the store's move held it all along: try again in a moment.
  if (!locked.acquired) throw stripeConnectErrors.unavailable("errors.stripe.onboardingFailed");
  return locked.value;
}

/**
 * Starts, or resumes, the store's move from an account the platform manages to a
 * Standard account of its own, and returns a hosted onboarding link for the new
 * account that comes back to the URLs `returnUrls` gives for that account (its return,
 * or its refresh once the link expired): a return names the attempt it ends.
 * The store's active account, its charges and its onboarding are left as they are:
 * the store keeps taking payments on it until the new account can take them. Refused
 * with NO_STRIPE_ACCOUNT without an active account, STRIPE_MIGRATION_NOT_ELIGIBLE when
 * it is already a Standard account of the store's own; Stripe's failures answer
 * STRIPE_UNAVAILABLE.
 */
export async function startConnectAccountMigration(input: {
  client: StripeConnectClient;
  store: ConnectStore;
  urls: UrlsPort;
  returnUrls: (accountId: string) => { returnUrl: string; refreshUrl: string };
}): Promise<{ url: string; accountId: string; resumed: boolean }> {
  const { client, store } = input;
  const activeAccountId = store.stripeAccountId;
  if (!activeAccountId) throw stripeConnectErrors.noAccount();
  // An account the platform lost access to is replaced by a new onboarding, not moved from.
  if (await isDeauthorized(db, store.id, activeAccountId)) throw stripeConnectErrors.noAccount();
  try {
    const active = await client.accounts.retrieve(activeAccountId);
    if (!isPlatformManagedConnectAccount(active)) throw stripeConnectErrors.migrationNotEligible();
    const { accountId, resumed } = await migrationAccount(
      client,
      { ...store, stripeAccountId: activeAccountId },
      input.urls,
    );
    const url = await createOnboardingLink(client, accountId, input.returnUrls(accountId));
    return { url, accountId, resumed };
  } catch (error) {
    if (isConnectError(error)) throw error;
    logProviderError("Stripe account migration failed", error);
    throw stripeConnectErrors.unavailable("errors.stripe.onboardingFailed");
  }
}

export type ConnectMigrationCompletion =
  | {
      readonly switched: true;
      /** The account the store left. */
      readonly previousAccountId: string;
      readonly newAccountId: string;
      /** When the store started onboarding the new account. */
      readonly startedAt: Date;
      readonly payoutsEnabled: boolean;
      /** Rows queued by the switch, for `ports.dispatchEffects`. */
      readonly effectIds: string[];
    }
  /** The account is the store's active one already: an earlier call switched. */
  | { readonly switched: false; readonly alreadyActive: true }
  | {
      readonly switched: false;
      /**
       * `not_onboarding`: the store is not onboarding that account (none, given up,
       * or another store's), or holds no active account it would replace, or one Stripe
       * deauthorized.
       * `charges_not_enabled`: Stripe does not let it take payments yet.
       */
      readonly reason: "not_onboarding" | "charges_not_enabled";
    };

/** Whole days from `from` to `to`, never negative. */
const daysBetween = (from: Date, to: Date): number =>
  Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86_400_000));

/**
 * Makes the account the store is onboarding its active one, once Stripe enables its
 * charges (`status`, as Stripe states the account). One transaction, under the
 * store's row lock: the store's Stripe payments that name no account are given the
 * account they were taken on, the store's active account becomes
 * `legacy_refund_only`, the new one `active`, and the store's Connect columns name
 * it. The same transaction queues `stripe_account_migration_completed` on the owner
 * and the owner's e-mail about the switch: whoever switches (the return from
 * Stripe's onboarding or the `account.updated` webhook), they are queued once. Until
 * charges are enabled, nothing is written and the active account keeps taking
 * payments. Idempotent: a second call answers `alreadyActive` and queues nothing.
 */
export async function completeConnectAccountMigration(input: {
  storeId: string;
  accountId: string;
  status: ConnectAccountStatus;
}): Promise<ConnectMigrationCompletion> {
  const { storeId, accountId, status } = input;
  return db.transaction(async (tx): Promise<ConnectMigrationCompletion> => {
    const store = await lockConnectStore(tx, storeId);
    if (!store) return { switched: false, reason: "not_onboarding" };
    if (store.stripeAccountId === accountId) return { switched: false, alreadyActive: true };
    // A store that disconnected, or whose account Stripe deauthorized, has no account to
    // move from: it connects again through its own onboarding, never by an account it
    // was moving to.
    if (
      store.stripeAccountId === null ||
      (await isDeauthorized(tx, storeId, store.stripeAccountId))
    ) {
      return { switched: false, reason: "not_onboarding" };
    }
    const [row] = await tx
      .select({ status: storeStripeAccounts.status, createdAt: storeStripeAccounts.createdAt })
      .from(storeStripeAccounts)
      .where(storeAccountRow(storeId, accountId));
    if (row?.status !== "onboarding") return { switched: false, reason: "not_onboarding" };
    if (!status.chargesEnabled) return { switched: false, reason: "charges_not_enabled" };

    const connectEffectIds = await writeLockedConnectColumns(tx, storeId, store, {
      stripeAccountId: accountId,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: status.detailsSubmitted,
    });
    const switchEffectIds = await enqueueMigrationCompleted(tx, {
      storeId,
      startedAt: row.createdAt,
      payoutsEnabled: status.payoutsEnabled,
    });
    return {
      switched: true,
      previousAccountId: store.stripeAccountId,
      newAccountId: accountId,
      startedAt: row.createdAt,
      payoutsEnabled: status.payoutsEnabled,
      effectIds: [...connectEffectIds, ...switchEffectIds],
    };
  }, CONNECT_TRANSACTION);
}

/**
 * Queues, in the switch's own transaction, `stripe_account_migration_completed` on the
 * store's owner (how many days the onboarding took, whether Stripe pays the new account
 * out yet: no person, no amount) and the owner's e-mail about it.
 */
async function enqueueMigrationCompleted(
  tx: Transaction,
  input: { readonly storeId: string; readonly startedAt: Date; readonly payoutsEnabled: boolean },
): Promise<string[]> {
  const owner = await tx.query.stores.findFirst({
    where: eq(stores.id, input.storeId),
    columns: { userId: true },
  });
  if (!owner) return [];
  const now = new Date();
  return enqueueEffects(tx, input.storeId, [
    {
      type: "store.lifecycleAnalytics",
      payload: {
        ...analyticsEventIdentity(now),
        event: "stripe_account_migration_completed",
        ownerUserId: owner.userId,
        properties: {
          // The end of the move's funnel, counted with its other events
          // (docs/analytics/stripe-account-migration.md).
          feature: "stripe_account_migration",
          days_since_started: daysBetween(input.startedAt, now),
          payouts_enabled: input.payoutsEnabled,
        },
      },
    },
    {
      type: "store.stripeAccountMigratedEmail",
      payload: { payoutsEnabled: input.payoutsEnabled },
    },
  ]);
}

/**
 * What giving up an onboarding found, under the store's row lock: `canceled`, it was
 * under way and is given up; `switched`, Stripe enabled the account first and the store
 * switched to it; `gone`, it was given up or replaced already, or is not the store's.
 */
export type ConnectMigrationCancellation = "canceled" | "switched" | "gone";

/**
 * Gives up the store's move to `accountId`, the account it is onboarding: that account
 * is `canceled`, and only it. Its active account, its charges and its onboarding are left
 * as they are. An onboarding another start replaced, or a switch the return from Stripe
 * or the webhook made first, is never given up in its place.
 */
export async function cancelConnectAccountMigration(input: {
  storeId: string;
  accountId: string;
}): Promise<ConnectMigrationCancellation> {
  return db.transaction(async (tx): Promise<ConnectMigrationCancellation> => {
    const store = await lockConnectStore(tx, input.storeId);
    if (!store) return "gone";
    if (store.stripeAccountId === input.accountId) return "switched";
    const [row] = await tx
      .select({ status: storeStripeAccounts.status })
      .from(storeStripeAccounts)
      .where(storeAccountRow(input.storeId, input.accountId))
      .for("update");
    if (row?.status !== "onboarding") return "gone";
    await tx
      .update(storeStripeAccounts)
      .set({ status: "canceled" })
      .where(storeAccountRow(input.storeId, input.accountId));
    return "canceled";
  }, CONNECT_TRANSACTION);
}

export interface StoreStripeMigrationState {
  /**
   * The store's active account, since when it takes its payments, and when Stripe said
   * the platform lost access to it (`recordConnectAccountDeauthorized`), if any.
   */
  active: { accountId: string; activatedAt: Date | null; deauthorizedAt: Date | null } | null;
  /** The account the store is onboarding to replace its active one, if any. */
  onboarding: { accountId: string; createdAt: Date } | null;
  /** The accounts the store left, newest first. */
  legacyAccounts: Array<{
    accountId: string;
    activatedAt: Date | null;
    deauthorizedAt: Date | null;
  }>;
}

/** The store's move between accounts, as Louez holds it. */
export async function getStoreStripeMigrationState(input: {
  storeId: string;
}): Promise<StoreStripeMigrationState> {
  // All three reads on one snapshot, taken when the transaction starts, whatever the
  // server's default isolation: a webhook that switches accounts meanwhile is not seen.
  return db.transaction(
    async (tx) => {
      const [active] = await tx
        .select({
          accountId: storeStripeAccounts.stripeAccountId,
          activatedAt: storeStripeAccounts.activatedAt,
          deauthorizedAt: storeStripeAccounts.deauthorizedAt,
        })
        .from(storeStripeAccounts)
        .innerJoin(
          stores,
          and(
            eq(stores.id, storeStripeAccounts.storeId),
            eq(stores.stripeAccountId, storeStripeAccounts.stripeAccountId),
          ),
        )
        .where(eq(storeStripeAccounts.storeId, input.storeId))
        .limit(1);
      const legacy = await tx
        .select({
          accountId: storeStripeAccounts.stripeAccountId,
          activatedAt: storeStripeAccounts.activatedAt,
          deauthorizedAt: storeStripeAccounts.deauthorizedAt,
        })
        .from(storeStripeAccounts)
        .where(
          and(
            eq(storeStripeAccounts.storeId, input.storeId),
            eq(storeStripeAccounts.status, "legacy_refund_only"),
          ),
        )
        .orderBy(desc(storeStripeAccounts.updatedAt), asc(storeStripeAccounts.id));
      return {
        active: active ?? null,
        onboarding: await onboardingAccountOf(tx, input.storeId),
        legacyAccounts: legacy,
      };
    },
    { isolationLevel: "repeatable read", withConsistentSnapshot: true },
  );
}

/**
 * Closes the home's banner that offers the store its own Stripe account, for the whole
 * store, from `now`: it comes back 30 days later while the store is still on an account
 * the platform manages. The payment settings keep offering it.
 */
export async function dismissStripeMigrationBanner(input: {
  storeId: string;
  now?: Date;
}): Promise<void> {
  await db
    .update(stores)
    .set({ stripeMigrationBannerDismissedAt: input.now ?? new Date() })
    .where(eq(stores.id, input.storeId));
}

/**
 * What still ties the store to an account it left, as Louez's rows say it: money
 * Stripe could still refund, refunds Stripe has not settled, deposit holds that may
 * still be captured or released, disputes still open. Stripe's own balance of the
 * account is not read here.
 */
export interface LegacyAccountExposure {
  /** A Stripe payment of the store on the account, completed, with an amount left. */
  refundablePayments: boolean;
  /** A refund asked on the account that Stripe has not settled. */
  openRefunds: boolean;
  /** A deposit hold on the account, pending or authorized. */
  activeDepositHolds: boolean;
  /** A dispute of a payment on the account, still open. */
  openDisputes: boolean;
  /** Any of the above. */
  exposed: boolean;
}

/** Whether a query finds a row. */
const found = async (query: Promise<readonly unknown[]>) => (await query).length > 0;

export async function getLegacyAccountDbExposure(input: {
  storeId: string;
  accountId: string;
}): Promise<LegacyAccountExposure> {
  const { storeId, accountId } = input;
  const storePaymentOnAccount = (...conditions: Parameters<typeof and>) =>
    db
      .select({ id: payments.id })
      .from(payments)
      .innerJoin(reservations, eq(reservations.id, payments.reservationId))
      .where(
        and(
          eq(reservations.storeId, storeId),
          eq(payments.stripeAccountId, accountId),
          ...conditions,
        ),
      )
      .limit(1);

  const [refundablePayments, openRefunds, activeDepositHolds, openDisputes] = await Promise.all([
    // A Stripe payment's row is netted by its refunds (apps/web
    // lib/reservations/stripe-refund-writes.ts), and none is refunded by hand.
    found(
      storePaymentOnAccount(
        eq(payments.status, "completed"),
        ne(payments.type, "deposit_hold"),
        isPaymentReceiptSql(),
        sql`${payments.amount} > 0`,
      ),
    ),
    found(
      db
        .select({ id: paymentRefundOperations.id })
        .from(paymentRefundOperations)
        .where(
          and(
            eq(paymentRefundOperations.storeId, storeId),
            eq(paymentRefundOperations.stripeAccountId, accountId),
            inArray(paymentRefundOperations.status, ["requested", "unresolved", "pending"]),
          ),
        )
        .limit(1),
    ),
    found(
      storePaymentOnAccount(
        eq(payments.type, "deposit_hold"),
        inArray(payments.status, ["pending", "authorized"]),
      ),
    ),
    found(
      db
        .select({ id: paymentDisputes.id })
        .from(paymentDisputes)
        .innerJoin(payments, eq(payments.id, paymentDisputes.paymentId))
        .innerJoin(reservations, eq(reservations.id, payments.reservationId))
        .where(
          and(
            eq(reservations.storeId, storeId),
            eq(payments.stripeAccountId, accountId),
            eq(paymentDisputes.status, "open"),
          ),
        )
        .limit(1),
    ),
  ]);
  return {
    refundablePayments,
    openRefunds,
    activeDepositHolds,
    openDisputes,
    exposed: refundablePayments || openRefunds || activeDepositHolds || openDisputes,
  };
}

// --- Stripe's word on an account ----------------------------------------------------

/** A Connect account Louez knows, and what it is to a store. */
export interface KnownConnectAccount {
  readonly storeId: string;
  readonly status: StoreStripeAccountStatus;
}

/** What an account is to a store whose row names it but that does not hold it. */
const rowStatus = (status: StoreStripeAccountStatus): StoreStripeAccountStatus =>
  // An account the store no longer holds is one it left.
  status === "active" ? "legacy_refund_only" : status;

/**
 * The stores a Connect account belongs to, and what it is to each: `active` for a store
 * that holds it, else its row's status. Stores of one merchant may share an account.
 * Empty for an account no store holds and no row names.
 */
export async function findConnectAccounts(accountId: string): Promise<KnownConnectAccount[]> {
  const holding = await db
    .select({ storeId: stores.id })
    .from(stores)
    .where(eq(stores.stripeAccountId, accountId))
    .orderBy(asc(stores.id));
  const rows = await db
    .select({ storeId: storeStripeAccounts.storeId, status: storeStripeAccounts.status })
    .from(storeStripeAccounts)
    .where(eq(storeStripeAccounts.stripeAccountId, accountId))
    .orderBy(asc(storeStripeAccounts.storeId));
  const holders = new Set(holding.map((store) => store.storeId));
  return [
    ...holding.map(({ storeId }) => ({ storeId, status: "active" as const })),
    ...rows
      .filter((row) => !holders.has(row.storeId))
      .map((row) => ({ storeId: row.storeId, status: rowStatus(row.status) })),
  ];
}

/**
 * What a member of `storeId` may see of a Connect account beyond the store's own payments
 * on it: its balance, payouts and dashboard are the whole account's, the money of every
 * store it belongs to included. An account no other store shares (but a store that only
 * gave up onboarding it, `canceled`, nothing taken there) is the store's own: `full`. A
 * shared one is `full` only for a person who manages the settings of every store it
 * belongs to but those, `storeId` included (`managedStoreIds`); else `shared`.
 */
export type ConnectAccountAccess = "full" | "shared";

/** The stores an account is shared with besides `storeId`: none that only gave up onboarding it. */
const sharingStoresOf = (storeId: string, linkedStores: readonly KnownConnectAccount[]) =>
  linkedStores.filter((linked) => linked.storeId !== storeId && linked.status !== "canceled");

export const connectAccountAccessOf = (input: {
  readonly storeId: string;
  /** The stores the account belongs to (`findConnectAccounts`). */
  readonly linkedStores: readonly KnownConnectAccount[];
  readonly managedStoreIds: ReadonlySet<string>;
}): ConnectAccountAccess => {
  const sharing = sharingStoresOf(input.storeId, input.linkedStores);
  if (sharing.length === 0) return "full";
  return [input.storeId, ...sharing.map((linked) => linked.storeId)].every((id) =>
    input.managedStoreIds.has(id),
  )
    ? "full"
    : "shared";
};

/**
 * Who asks to see a Connect account whole: a signed-in person, and whether they are
 * platform staff (`isPlatformAdmin`, for what they do in their own session), who open
 * every store but a demo one (apps/web lib/store-context.ts `getUserStores`,
 * platform/actor.ts).
 */
export interface ConnectAccountViewer {
  readonly userId: string;
  readonly platformAdmin: boolean;
}

/**
 * `connectAccountAccessOf` for `viewer` (null: nobody signed in, who manages no store),
 * read now: the stores the account belongs to, and those of them whose settings the
 * viewer manages with the role the dashboard gives them there. Platform staff open every
 * store but a demo one: their own role where they are a member, else `platform_admin`; a
 * demo store is never theirs. Anyone else manages only where their own role allows it.
 * Every place that shows a whole account (its balance and payouts, its Stripe dashboard, a
 * payment's Stripe link, a refund's view of the balance), the store's active account as
 * much as one it left, asks this one rule.
 */
export async function getConnectAccountAccess(input: {
  storeId: string;
  accountId: string;
  viewer: ConnectAccountViewer | null;
}): Promise<ConnectAccountAccess> {
  const linkedStores = await findConnectAccounts(input.accountId);
  const sharing = sharingStoresOf(input.storeId, linkedStores);
  if (sharing.length === 0) return "full";
  const { viewer } = input;
  if (!viewer) return "shared";
  const storeIds = [input.storeId, ...sharing.map((linked) => linked.storeId)];
  const [memberships, staffStoreRows] = await Promise.all([
    db
      .select({ storeId: storeMembers.storeId, role: storeMembers.role })
      .from(storeMembers)
      .where(and(eq(storeMembers.userId, viewer.userId), inArray(storeMembers.storeId, storeIds))),
    viewer.platformAdmin
      ? db
          .select({ id: stores.id })
          .from(stores)
          .where(and(inArray(stores.id, storeIds), excludeDemoStores()))
      : Promise.resolve(null),
  ]);
  const roles = new Map(memberships.map((member) => [member.storeId, member.role]));
  const staffStores = staffStoreRows ? new Set(staffStoreRows.map((store) => store.id)) : null;
  const managedStoreIds = new Set(
    storeIds.filter((id) => {
      if (staffStores && !staffStores.has(id)) return false;
      const role = roles.get(id) ?? (staffStores ? "platform_admin" : null);
      return role !== null && hasPermission(role, "manage_settings");
    }),
  );
  return connectAccountAccessOf({ storeId: input.storeId, linkedStores, managedStoreIds });
}

/**
 * Stripe said the platform lost access to the account, for each store it belongs to
 * (`findConnectAccounts`). A store's active account stops taking charges, and the
 * store gives up any account it was onboarding to replace it, as a disconnection does;
 * an account it was onboarding is given up; an account it left keeps its status. Each
 * records when. A store's active account is left named, and nothing else of it
 * changes. Answers what the account was to each store; empty for an account Louez does
 * not know.
 */
export async function recordConnectAccountDeauthorized(
  accountId: string,
): Promise<KnownConnectAccount[]> {
  const deauthorized: KnownConnectAccount[] = [];
  for (const known of await findConnectAccounts(accountId)) {
    const recorded = await deauthorizeStoreAccount(known.storeId, accountId);
    if (recorded) deauthorized.push(recorded);
  }
  return deauthorized;
}

/** `recordConnectAccountDeauthorized` for one store, under its row lock. */
function deauthorizeStoreAccount(
  storeId: string,
  accountId: string,
): Promise<KnownConnectAccount | null> {
  return db.transaction(async (tx): Promise<KnownConnectAccount | null> => {
    const now = new Date();
    const store = await lockConnectStore(tx, storeId);
    if (!store) return null;
    const [row] = await tx
      .select({
        status: storeStripeAccounts.status,
        deauthorizedAt: storeStripeAccounts.deauthorizedAt,
      })
      .from(storeStripeAccounts)
      .where(storeAccountRow(storeId, accountId))
      .for("update");
    if (store.stripeAccountId === accountId) {
      await writeLockedConnectColumns(tx, storeId, store, {
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      // Recorded on the store's row of the account, made when it has none: a write of
      // what Stripe said of it before (`writeActiveAccountColumns`), and a move from it,
      // then find it deauthorized.
      if (!row) {
        await tx.insert(storeStripeAccounts).values({
          id: nanoid(),
          storeId,
          stripeAccountId: accountId,
          status: "active",
          deauthorizedAt: now,
        });
      } else if (!row.deauthorizedAt) {
        await tx
          .update(storeStripeAccounts)
          .set({ deauthorizedAt: now })
          .where(storeAccountRow(storeId, accountId));
      }
      await giveUpOnboardings(tx, storeId, null);
      return { storeId, status: "active" };
    }
    if (!row) return null;
    const status = rowStatus(row.status);
    await tx
      .update(storeStripeAccounts)
      .set({
        status: status === "onboarding" ? "canceled" : status,
        deauthorizedAt: row.deauthorizedAt ?? now,
      })
      .where(storeAccountRow(storeId, accountId));
    return { storeId, status };
  }, CONNECT_TRANSACTION);
}

const CONNECT_CODES = new Set([
  "STRIPE_NOT_CONFIGURED",
  "STRIPE_ALREADY_CONNECTED",
  "STRIPE_MIGRATION_NOT_ELIGIBLE",
  "STORE_EMAIL_REQUIRED",
  "NO_STRIPE_ACCOUNT",
  "STRIPE_UNAVAILABLE",
  // An account other stores share, whose onboarding the person may not take (`accountToOnboard`).
  "PERMISSION_DENIED",
]);

const isConnectError = (error: unknown): boolean =>
  isApiError(error) && CONNECT_CODES.has(error.data.code);
