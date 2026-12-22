import {
  createAccountDashboardUrl,
  createDashboardUrl,
  type StripeConnectClient,
} from "../adapters/stripe-connect";
import {
  stripeAccountErrors,
  type StripeAccountMigrationSurface,
} from "../contracts/stripe-account";
import { platformErrors } from "../platform/errors";
import type { ApiEventStore, ApiPorts } from "../platform/ports";
import type { StripeAccountPort } from "../platform/ports/stripe-account";
import { logProviderError } from "../platform/sanitize-error";
import {
  type ConnectAccountViewer,
  type ConnectMigrationCancellation,
  type ConnectStore,
  cancelConnectAccountMigration,
  dismissStripeMigrationBanner,
  getConnectAccountAccess,
  getStoreStripeMigrationState,
  requireConnectClient,
  startConnectAccountMigration,
  startConnectOnboarding,
  stripeConnectErrors,
  writeConnectColumns,
} from "./stripe-connect";

/**
 * The store's Stripe account from the dashboard: its onboarding, its dashboard, its
 * disconnection, and its move to a Standard account of the store's own
 * (./stripe-connect.ts holds the rules). The browser goes to Stripe directly.
 */
export interface StripeAccountCaller {
  store: ConnectStore;
  viewer: ConnectAccountViewer;
  /** The store as the app's effects name it. */
  eventStore: ApiEventStore;
  /** Whether the request comes from the Louez app, whose way back from Stripe differs. */
  nativeApp: boolean;
  ports: ApiPorts;
  /** Where Stripe comes back, which the app decides (`ApiPorts.stripeAccount`). */
  returns: StripeAccountPort;
}

/** A Stripe account id, as the browser sends it back. */
const MAX_ACCOUNT_ID_LENGTH = 255;

const requestedAccount = (accountId: string): string | null => {
  const trimmed = accountId.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_ACCOUNT_ID_LENGTH ? trimmed : null;
};

const accountChanged = ({ ports, eventStore }: StripeAccountCaller) =>
  ports.afterCommit({ type: "store.stripeAccountChanged", store: eventStore });

/** Counts one of the move's steps on the member, and revalidates the pages that show it. */
const migrationStep = (
  { ports, eventStore, viewer }: StripeAccountCaller,
  step: "started" | "resumed" | "canceled" | "prompt_dismissed",
  surface?: StripeAccountMigrationSurface,
) =>
  ports.afterCommit({
    type: "store.stripeMigrationStep",
    store: eventStore,
    userId: viewer.userId,
    step,
    ...(surface ? { surface } : {}),
  });

/** Opens the store's Standard account if it needs one, and Stripe's onboarding for it. */
export async function openStripeOnboarding(
  caller: StripeAccountCaller,
  next: string | undefined,
): Promise<{ url: string }> {
  const { ports, store, viewer, nativeApp, returns } = caller;
  const { url } = await startConnectOnboarding({
    client: requireConnectClient(ports),
    store,
    urls: ports.urls,
    viewer,
    ...returns.onboardingReturnUrls({ next, nativeApp }),
  });
  accountChanged(caller);
  return { url };
}

/** The page Stripe gives for an account, or `errors.stripe.dashboardLinkFailed`. */
async function dashboardPage(
  caller: StripeAccountCaller,
  open: (client: StripeConnectClient) => Promise<string | null>,
): Promise<{ url: string }> {
  let url: string | null = null;
  try {
    url = await open(requireConnectClient(caller.ports));
  } catch (error) {
    logProviderError("Stripe dashboard link error", error);
  }
  if (!url) throw stripeConnectErrors.unavailable("errors.stripe.dashboardLinkFailed");
  return { url };
}

/** The account's dashboard is the whole account's: only for who manages every store it belongs to. */
async function assertWholeAccount({ store, viewer }: StripeAccountCaller, accountId: string) {
  if ((await getConnectAccountAccess({ storeId: store.id, accountId, viewer })) !== "full") {
    throw platformErrors.permissionDenied("manage_settings");
  }
}

/** The dashboard of the store's account: an Express login link, or Stripe's own for a Standard one. */
export async function openStripeDashboard(caller: StripeAccountCaller): Promise<{ url: string }> {
  const accountId = caller.store.stripeAccountId;
  if (!accountId) throw stripeConnectErrors.noAccount();
  await assertWholeAccount(caller, accountId);
  return dashboardPage(caller, (client) => createDashboardUrl(client, accountId));
}

/** Unlinks the store's Stripe account, which stays as it is at Stripe. */
export async function disconnectStripeAccount(caller: StripeAccountCaller): Promise<void> {
  await writeConnectColumns(caller.store.id, {
    stripeAccountId: null,
    stripeChargesEnabled: false,
    stripeOnboardingComplete: false,
  });
  accountChanged(caller);
}

const assertStoreShown = (caller: StripeAccountCaller, storeId: string) => {
  if (storeId !== caller.store.id) throw stripeAccountErrors.activeStoreChanged();
};

/**
 * Starts, or resumes, the store's move to a Standard account of its own, and opens
 * Stripe's onboarding for it. `storeId` is the store the page showed: when the dashboard
 * has another open since (another tab switched it), nothing is asked of Stripe.
 */
export async function openStripeMigration(
  caller: StripeAccountCaller,
  input: { storeId: string; surface: StripeAccountMigrationSurface },
): Promise<{ url: string }> {
  assertStoreShown(caller, input.storeId);
  const { ports, store, nativeApp, returns } = caller;
  const { url, resumed } = await startConnectAccountMigration({
    client: requireConnectClient(ports),
    store,
    urls: ports.urls,
    returnUrls: (accountId) =>
      returns.migrationReturnUrls({ storeId: store.id, accountId, nativeApp }),
  });
  migrationStep(caller, resumed ? "resumed" : "started", input.surface);
  return { url };
}

/**
 * Gives up the store's move to `accountId`, the onboarding the page showed, and answers
 * what it found (`ConnectMigrationCancellation`): when the store switched to the account
 * first, or the onboarding was given up or replaced already, nothing is canceled.
 */
export async function cancelStripeMigration(
  caller: StripeAccountCaller,
  accountId: string,
): Promise<{ outcome: ConnectMigrationCancellation }> {
  const requested = requestedAccount(accountId);
  const outcome = requested
    ? await cancelConnectAccountMigration({ storeId: caller.store.id, accountId: requested })
    : "gone";
  if (outcome === "canceled") migrationStep(caller, "canceled");
  else accountChanged(caller);
  return { outcome };
}

/** Closes the home's banner for 30 days, for `storeId`, the store the page showed. */
export async function dismissStripeMigrationOffer(
  caller: StripeAccountCaller,
  storeId: string,
): Promise<void> {
  assertStoreShown(caller, storeId);
  await dismissStripeMigrationBanner({ storeId: caller.store.id });
  migrationStep(caller, "prompt_dismissed", "dashboard_banner");
}

/**
 * The Stripe space of an account the store left, for its refunds and balance: only such an
 * account, and only for who manages every other store it belongs to. An account Stripe
 * gives no dashboard has none to open.
 */
export async function openLegacyStripeDashboard(
  caller: StripeAccountCaller,
  accountId: string,
): Promise<{ url: string }> {
  const requested = requestedAccount(accountId);
  const { legacyAccounts } = await getStoreStripeMigrationState({ storeId: caller.store.id });
  if (!requested || !legacyAccounts.some((account) => account.accountId === requested)) {
    throw stripeConnectErrors.noAccount();
  }
  await assertWholeAccount(caller, requested);
  return dashboardPage(caller, (client) =>
    createAccountDashboardUrl(client, requested, {
      livemode: caller.returns.livemode(),
    }),
  );
}
