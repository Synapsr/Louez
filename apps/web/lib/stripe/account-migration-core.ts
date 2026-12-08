import {
  type ConnectAccountStatus,
  isPlatformManagedConnectAccount,
  type StripeAccountLike,
  type StripeDashboardKind,
} from "@louez/api/adapters/stripe-connect";
import { isApiError } from "@louez/api/platform/errors";
import type {
  ConnectMigrationCompletion,
  KnownConnectAccount,
  LegacyAccountExposure,
  StoreStripeMigrationState,
} from "@louez/api/services/stripe-connect";

import type { ConnectedAccountBalance } from "@/lib/stripe/connected-account-finances";
import { isDismissedFor } from "@/lib/utils/util.dismissal";

// A store on a Stripe account the platform manages (Express, Custom) moving to a Standard
// account of its own (packages/api services/stripe-connect.ts): who the dashboard offers
// it to, when the home's banner shows, and which accounts the store left still show in
// its payment settings. The reads are passed in: account-migration.ts gives the live ones.

/** How long the home's banner stays closed once dismissed. */
export const STRIPE_MIGRATION_BANNER_DISMISS_DAYS = 30;

/** Whether the home's banner closed at `dismissedAt` is still closed at `now`. */
export const isStripeMigrationBannerDismissed = (dismissedAt: Date | null, now: Date): boolean =>
  isDismissedFor(dismissedAt, now, STRIPE_MIGRATION_BANNER_DISMISS_DAYS);

/** What the dashboard offers a store about its own Stripe account. */
export interface StripeAccountMigrationOffer {
  /** The account the store is onboarding already, to resume or to give up; null before. */
  readonly onboardingAccountId: string | null;
}

/**
 * Whether the offer may be shown before anything is read: this instance has Stripe
 * Connect, the store has an active account, and the member manages the settings.
 */
const mayOfferStripeAccountMigration = (input: {
  readonly connectConfigured: boolean;
  readonly activeAccountId: string | null;
  readonly canManageSettings: boolean;
}): boolean => input.connectConfigured && input.activeAccountId !== null && input.canManageSettings;

export interface StripeAccountMigrationOfferDeps {
  /** The account as Stripe states it. Throws when it cannot be read. */
  readonly readAccount: (accountId: string) => Promise<StripeAccountLike>;
  /** The store's move between accounts, as Louez holds it (`getStoreStripeMigrationState`). */
  readonly readState: (
    storeId: string,
  ) => Promise<Pick<StoreStripeMigrationState, "active" | "onboarding">>;
  /** Told when Stripe could not be read: the offer is then not shown. */
  readonly onReadFailed?: (error: unknown) => void;
}

/**
 * The offer to show the member, or null: only where it may be shown
 * (`mayOfferStripeAccountMigration`), on a store whose active account the platform
 * manages (`isPlatformManagedConnectAccount`). The active account and the onboarding are
 * read on one snapshot of the store's accounts, and Stripe is asked about that active
 * account, never one read before: a switch committed meanwhile shows no offer for the
 * account left. A store already on its own Standard account is never offered it, nor one
 * whose active account Stripe deauthorized: a new onboarding replaces that account, and
 * Stripe is not asked. When Stripe cannot be read, nothing is shown.
 */
export async function readStripeAccountMigrationOffer(
  input: {
    readonly storeId: string;
    readonly connectConfigured: boolean;
    readonly activeAccountId: string | null;
    readonly canManageSettings: boolean;
  },
  deps: StripeAccountMigrationOfferDeps,
): Promise<StripeAccountMigrationOffer | null> {
  if (!mayOfferStripeAccountMigration(input)) return null;
  const { active, onboarding } = await deps.readState(input.storeId);
  if (!active || active.deauthorizedAt) return null;
  let account: StripeAccountLike;
  try {
    account = await deps.readAccount(active.accountId);
  } catch (error) {
    deps.onReadFailed?.(error);
    return null;
  }
  if (!isPlatformManagedConnectAccount(account)) return null;
  return { onboardingAccountId: onboarding?.accountId ?? null };
}

/**
 * Whether an account the store left still shows in its payment settings: while Louez's
 * rows tie the store to it (money it may still refund, refunds Stripe has not settled,
 * holds, open disputes) or Stripe holds money on it, available or pending, in any
 * currency. A read that failed (null) shows it: money is never hidden for want of a read.
 */
export const isLegacyStripeAccountVisible = (input: {
  readonly exposure: Pick<LegacyAccountExposure, "exposed"> | null;
  readonly balances: readonly ConnectedAccountBalance[] | null;
}): boolean =>
  input.exposure === null ||
  input.exposure.exposed ||
  input.balances === null ||
  input.balances.some((balance) => balance.availableAmount !== 0 || balance.pendingAmount !== 0);

/**
 * What the member may see of an account the store left beyond the store's own payments:
 * `full` when every other store the account belongs to is one they manage the settings
 * of (or none), else `shared`. Its balance and its Stripe space are the whole account's,
 * other stores' money included; a store that only gave up onboarding it has none there.
 */
export type LegacyStripeAccountAccess = "full" | "shared";

export const legacyStripeAccountAccess = (input: {
  readonly storeId: string;
  /** The stores the account belongs to (`findConnectAccounts`). */
  readonly linkedStores: readonly KnownConnectAccount[];
  /** The stores whose settings the member manages. */
  readonly managedStoreIds: ReadonlySet<string>;
}): LegacyStripeAccountAccess =>
  input.linkedStores.every(
    (linked) =>
      linked.storeId === input.storeId ||
      linked.status === "canceled" ||
      input.managedStoreIds.has(linked.storeId),
  )
    ? "full"
    : "shared";

/** An account the store left, as its payment settings show it. */
export interface LegacyStripeAccountView {
  readonly accountId: string;
  /**
   * Other stores the member does not manage share it (`legacyStripeAccountAccess`): its
   * balance and its Stripe space are not shown. The store's own payments on it are still
   * refunded from their reservations.
   */
  readonly shared: boolean;
  /** Its balance by currency; null when Stripe could not tell it, or it is shared. */
  readonly balances: readonly ConnectedAccountBalance[] | null;
  /** The dashboard Stripe gives it; null when it could not be read, or it is shared. */
  readonly dashboardKind: StripeDashboardKind | null;
}

export interface LegacyStripeAccountDeps {
  /** What the member may see of it (`legacyStripeAccountAccess`). */
  readonly readAccess: (accountId: string) => Promise<LegacyStripeAccountAccess>;
  readonly readExposure: (accountId: string) => Promise<Pick<LegacyAccountExposure, "exposed">>;
  /** Throws when Stripe cannot tell it. */
  readonly readBalances: (accountId: string) => Promise<readonly ConnectedAccountBalance[]>;
  /** Throws when Stripe cannot tell it. */
  readonly readDashboardKind: (accountId: string) => Promise<StripeDashboardKind>;
  /** Told of each read that failed. */
  readonly onReadFailed?: (error: unknown) => void;
}

const settledOrNull = <T>(
  result: PromiseSettledResult<T>,
  onFailed?: (error: unknown) => void,
): T | null => {
  if (result.status === "fulfilled") return result.value;
  onFailed?.(result.reason);
  return null;
};

/**
 * The accounts the store left that its payment settings still show
 * (`isLegacyStripeAccountVisible`), in the order given, each read at once. Stripe is
 * asked an account's balance and dashboard only when the member may see them
 * (`legacyStripeAccountAccess`; an access that could not be read is `shared`): a shared
 * account shows while the store's own rows tie it there.
 */
export async function readVisibleLegacyStripeAccounts(
  accountIds: readonly string[],
  deps: LegacyStripeAccountDeps,
): Promise<LegacyStripeAccountView[]> {
  const views = await Promise.all(
    accountIds.map(async (accountId): Promise<LegacyStripeAccountView | null> => {
      const [access, exposureRead] = await Promise.allSettled([
        deps.readAccess(accountId),
        deps.readExposure(accountId),
      ]);
      const exposure = settledOrNull(exposureRead, deps.onReadFailed);
      if (settledOrNull(access, deps.onReadFailed) !== "full") {
        return exposure === null || exposure.exposed
          ? { accountId, shared: true, balances: null, dashboardKind: null }
          : null;
      }
      const [balances] = await Promise.allSettled([deps.readBalances(accountId)]);
      const view = { exposure, balances: settledOrNull(balances, deps.onReadFailed) };
      if (!isLegacyStripeAccountVisible(view)) return null;
      const [kind] = await Promise.allSettled([deps.readDashboardKind(accountId)]);
      return {
        accountId,
        shared: false,
        balances: view.balances,
        dashboardKind: settledOrNull(kind, deps.onReadFailed),
      };
    }),
  );
  return views.filter((view) => view !== null);
}

/** How recently a store's active account must have been activated for a return to read as its switch. */
export const RECENT_SWITCH_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a return from the onboarding of the store's own account finds the switch done
 * already (the `account.updated` webhook made it first): nothing is onboarding, the store
 * left an account, and its active one took over recently.
 */
export const switchedBeforeReturn = (state: StoreStripeMigrationState, now: Date): boolean =>
  state.onboarding === null &&
  state.legacyAccounts.length > 0 &&
  state.active?.activatedAt != null &&
  now.getTime() - state.active.activatedAt.getTime() < RECENT_SWITCH_MS;

/**
 * The code a failed switch is counted with (`stripe_account_migration_switch_failed`):
 * the API error's code, the database's or the provider's own error code, else
 * `unexpected`. Never a message: it may hold what a person typed.
 */
export function switchFailureReasonCode(error: unknown): string {
  const code: unknown = isApiError(error)
    ? error.data.code
    : error instanceof Error
      ? Reflect.get(error, "code")
      : null;
  return typeof code === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : "unexpected";
}

/**
 * What the member reads back from the onboarding of the store's own account:
 * `switched`, its new payments reach that account (`payoutsEnabled` null when Stripe
 * could not tell it); `onboarding`, the store's active account still takes its payments
 * until Stripe enables the new one's charges; `none`, nothing to say: the onboarding was
 * given up or replaced meanwhile, or is not this store's, or the member may not finish it.
 */
export type StripeMigrationReturn =
  | { readonly kind: "switched"; readonly payoutsEnabled: boolean | null }
  | { readonly kind: "onboarding" }
  | { readonly kind: "none" };

/**
 * The onboarding a return or a refresh from Stripe names (stripe-return.ts), on the store
 * the dashboard has open, and whether the member manages that store's settings.
 */
export interface StripeMigrationAttempt {
  readonly storeId: string;
  readonly canManageSettings: boolean;
  /** The account the URL names; null when it names none. */
  readonly accountId: string | null;
}

export interface StripeMigrationReturnDeps {
  /** The store's move between accounts, on one snapshot (`getStoreStripeMigrationState`). */
  readonly readState: (storeId: string) => Promise<StoreStripeMigrationState>;
  /** The account as Stripe states it now. Throws when it cannot be read. */
  readonly readStatus: (accountId: string) => Promise<ConnectAccountStatus>;
  readonly complete: (input: {
    storeId: string;
    accountId: string;
    status: ConnectAccountStatus;
  }) => Promise<ConnectMigrationCompletion>;
  /** Sends the rows the switch queued (`dispatchApiEffects`). */
  readonly dispatch: (effectIds: readonly string[]) => void;
  /** The switch failed unexpectedly: nothing was written. */
  readonly onSwitchFailed: (error: unknown) => Promise<void>;
  /** Told when Stripe could not be read. */
  readonly onReadFailed?: (error: unknown) => void;
}

/**
 * The return from the onboarding of the store's own account, for the onboarding the URL
 * names only: a member who does not manage the store's settings, a URL that names no
 * account, or one that names an onboarding given up, replaced, or another store's, reads
 * nothing and switches nothing. While the store onboards that account, it is read from
 * Stripe and switched to once its charges are enabled (`completeConnectAccountMigration`,
 * which queues the owner's e-mail and the completed event, once, whoever switches). When
 * the `account.updated` webhook switched to it first, it is the store's active account
 * since moments ago: the same news, never an error. A failed switch, or a Stripe that
 * cannot be read, reads as still onboarding: the active account keeps taking payments.
 */
export async function resolveStripeMigrationReturn(
  input: StripeMigrationAttempt & { readonly now: Date },
  deps: StripeMigrationReturnDeps,
): Promise<StripeMigrationReturn> {
  const { storeId, accountId } = input;
  if (!input.canManageSettings || !accountId) return { kind: "none" };
  const state = await deps.readState(storeId);
  if (state.onboarding?.accountId === accountId) {
    let status: ConnectAccountStatus;
    try {
      status = await deps.readStatus(accountId);
    } catch (error) {
      deps.onReadFailed?.(error);
      return { kind: "onboarding" };
    }
    let completion: ConnectMigrationCompletion;
    try {
      completion = await deps.complete({ storeId, accountId, status });
    } catch (error) {
      await deps.onSwitchFailed(error);
      return { kind: "onboarding" };
    }
    if (completion.switched) {
      deps.dispatch(completion.effectIds);
      return { kind: "switched", payoutsEnabled: status.payoutsEnabled };
    }
    if ("alreadyActive" in completion) {
      return { kind: "switched", payoutsEnabled: status.payoutsEnabled };
    }
    return completion.reason === "charges_not_enabled" ? { kind: "onboarding" } : { kind: "none" };
  }
  if (state.active?.accountId !== accountId || !switchedBeforeReturn(state, input.now)) {
    return { kind: "none" };
  }
  try {
    return { kind: "switched", payoutsEnabled: (await deps.readStatus(accountId)).payoutsEnabled };
  } catch (error) {
    deps.onReadFailed?.(error);
    return { kind: "switched", payoutsEnabled: null };
  }
}

/**
 * The refresh of an onboarding link that expired: `link`, Stripe's new link for it;
 * `none`, nothing to refresh (see `resolveStripeMigrationRefresh`); `failed`, Stripe
 * made no link.
 */
export type StripeMigrationRefresh =
  | { readonly kind: "link"; readonly url: string }
  | { readonly kind: "none" }
  | { readonly kind: "failed" };

export interface StripeMigrationRefreshDeps {
  readonly readState: (storeId: string) => Promise<Pick<StoreStripeMigrationState, "onboarding">>;
  /** A new onboarding link for the account, coming back to its own URLs. Throws on failure. */
  readonly createLink: (accountId: string) => Promise<string>;
  /** Told when Stripe made no link. */
  readonly onLinkFailed?: (error: unknown) => void;
}

/**
 * A new onboarding link for the onboarding the URL names, and only while the store, which
 * the dashboard has open, still onboards it, for a member who manages its settings: never
 * a link for another store's onboarding, nor one given up or replaced since.
 */
export async function resolveStripeMigrationRefresh(
  input: StripeMigrationAttempt,
  deps: StripeMigrationRefreshDeps,
): Promise<StripeMigrationRefresh> {
  const { accountId } = input;
  if (!input.canManageSettings || !accountId) return { kind: "none" };
  const { onboarding } = await deps.readState(input.storeId);
  if (onboarding?.accountId !== accountId) return { kind: "none" };
  try {
    return { kind: "link", url: await deps.createLink(accountId) };
  } catch (error) {
    deps.onLinkFailed?.(error);
    return { kind: "failed" };
  }
}
