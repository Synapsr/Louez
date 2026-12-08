import {
  type ConnectAccountStatus,
  isPlatformManagedConnectAccount,
  type StripeAccountLike,
  type StripeDashboardKind,
} from "@louez/api/adapters/stripe-connect";
import { isApiError } from "@louez/api/platform/errors";
import type {
  ConnectMigrationCompletion,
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
  /** The store is onboarding its own account already: to resume, or to give up. */
  readonly onboarding: boolean;
}

/**
 * Whether the offer may be shown before Stripe is asked: this instance has Stripe
 * Connect, the store has an active account, and the member manages the settings.
 */
export const mayOfferStripeAccountMigration = (input: {
  readonly connectConfigured: boolean;
  readonly activeAccountId: string | null;
  readonly canManageSettings: boolean;
}): input is typeof input & { readonly activeAccountId: string } =>
  input.connectConfigured && input.activeAccountId !== null && input.canManageSettings;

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
 * manages (`isPlatformManagedConnectAccount`). A store already on its own Standard
 * account is never offered it, nor one whose active account Stripe deauthorized: a new
 * onboarding replaces that account, and Stripe is not asked. When Stripe cannot be read,
 * nothing is shown.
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
  const state = await deps.readState(input.storeId);
  if (state.active?.deauthorizedAt) return null;
  let account: StripeAccountLike;
  try {
    account = await deps.readAccount(input.activeAccountId);
  } catch (error) {
    deps.onReadFailed?.(error);
    return null;
  }
  if (!isPlatformManagedConnectAccount(account)) return null;
  return { onboarding: state.onboarding !== null };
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

/** An account the store left, as its payment settings show it. */
export interface LegacyStripeAccountView {
  readonly accountId: string;
  /** Its balance by currency; null when Stripe could not tell it. */
  readonly balances: readonly ConnectedAccountBalance[] | null;
  /** The dashboard Stripe gives it; null when it could not be read. */
  readonly dashboardKind: StripeDashboardKind | null;
}

export interface LegacyStripeAccountDeps {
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
 * (`isLegacyStripeAccountVisible`), in the order given, each read at once.
 */
export async function readVisibleLegacyStripeAccounts(
  accountIds: readonly string[],
  deps: LegacyStripeAccountDeps,
): Promise<LegacyStripeAccountView[]> {
  const views = await Promise.all(
    accountIds.map(async (accountId): Promise<LegacyStripeAccountView | null> => {
      const [exposure, balances] = await Promise.allSettled([
        deps.readExposure(accountId),
        deps.readBalances(accountId),
      ]);
      const view = {
        exposure: settledOrNull(exposure, deps.onReadFailed),
        balances: settledOrNull(balances, deps.onReadFailed),
      };
      if (!isLegacyStripeAccountVisible(view)) return null;
      const [kind] = await Promise.allSettled([deps.readDashboardKind(accountId)]);
      return {
        accountId,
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
 * until Stripe enables the new one's charges; `none`, nothing to say (given up meanwhile).
 */
export type StripeMigrationReturn =
  | { readonly kind: "switched"; readonly payoutsEnabled: boolean | null }
  | { readonly kind: "onboarding" }
  | { readonly kind: "none" };

export interface StripeMigrationReturnDeps {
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
 * The return from the onboarding of the store's own account. While the store onboards
 * it, the account is read from Stripe and switched to once its charges are enabled
 * (`completeConnectAccountMigration`, which queues the owner's e-mail and the completed
 * event, once, whoever switches). When the `account.updated` webhook switched first,
 * nothing is onboarding any more and the store's active account took over moments ago:
 * the same news, never an error. A failed switch, or a Stripe that cannot be read, reads
 * as still onboarding: the active account keeps taking payments.
 */
export async function resolveStripeMigrationReturn(
  input: {
    readonly storeId: string;
    readonly state: StoreStripeMigrationState;
    readonly now: Date;
  },
  deps: StripeMigrationReturnDeps,
): Promise<StripeMigrationReturn> {
  const { storeId, state } = input;
  const onboarding = state.onboarding;
  if (onboarding) {
    let status: ConnectAccountStatus;
    try {
      status = await deps.readStatus(onboarding.accountId);
    } catch (error) {
      deps.onReadFailed?.(error);
      return { kind: "onboarding" };
    }
    let completion: ConnectMigrationCompletion;
    try {
      completion = await deps.complete({ storeId, accountId: onboarding.accountId, status });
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
  if (!state.active || !switchedBeforeReturn(state, input.now)) return { kind: "none" };
  try {
    return {
      kind: "switched",
      payoutsEnabled: (await deps.readStatus(state.active.accountId)).payoutsEnabled,
    };
  } catch (error) {
    deps.onReadFailed?.(error);
    return { kind: "switched", payoutsEnabled: null };
  }
}
