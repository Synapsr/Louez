import "server-only";

import { getDashboardKind } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";
import {
  findConnectAccounts,
  getLegacyAccountDbExposure,
  getStoreStripeMigrationState,
} from "@louez/api/services/stripe-connect";
import { hasPermission, type MemberRole } from "@louez/utils";

import { apiPorts } from "@/lib/api/ports";
import { getUserStores } from "@/lib/store-context";
import { isConnectConfigured } from "@/lib/stripe/client";
import { getConnectedAccountBalances } from "@/lib/stripe/connected-account-finances";

import {
  type LegacyStripeAccountAccess,
  type LegacyStripeAccountView,
  type StripeAccountMigrationOffer,
  legacyStripeAccountAccess,
  readStripeAccountMigrationOffer,
  readVisibleLegacyStripeAccounts,
} from "./account-migration-core";

// The live reads of a store's move to its own Stripe account (account-migration-core.ts
// holds the rules; lib/product-analytics/stripe-account-migration.ts counts its steps).

/**
 * What the dashboard offers the member about the store's own Stripe account, read from
 * Stripe now; null when it offers nothing, or when Stripe cannot be read.
 */
export function getStripeAccountMigrationOffer(store: {
  readonly id: string;
  readonly stripeAccountId: string | null;
  readonly role: MemberRole;
}): Promise<StripeAccountMigrationOffer | null> {
  const client = apiPorts.stripeConnect?.() ?? null;
  return readStripeAccountMigrationOffer(
    {
      storeId: store.id,
      connectConfigured: isConnectConfigured() && client !== null,
      activeAccountId: store.stripeAccountId,
      canManageSettings: hasPermission(store.role, "manage_settings"),
    },
    {
      readAccount: async (accountId) => {
        if (!client) throw new Error("Stripe Connect is not configured.");
        return client.accounts.retrieve(accountId);
      },
      readState: (storeId) => getStoreStripeMigrationState({ storeId }),
      onReadFailed: (error) => logProviderError("Stripe account read failed", error),
    },
  );
}

/** The stores whose settings the signed-in member manages. */
async function managedStoreIds(): Promise<Set<string>> {
  const stores = await getUserStores();
  return new Set(
    stores.filter((store) => hasPermission(store.role, "manage_settings")).map((store) => store.id),
  );
}

/**
 * What the signed-in member may see of an account the store left beyond the store's own
 * payments (`legacyStripeAccountAccess`): read now, from the stores the account belongs to
 * and the stores whose settings the member manages.
 */
export async function getLegacyStripeAccountAccess(
  storeId: string,
  accountId: string,
  managed?: ReadonlySet<string>,
): Promise<LegacyStripeAccountAccess> {
  const [linkedStores, managedStores] = await Promise.all([
    findConnectAccounts(accountId),
    managed ?? managedStoreIds(),
  ]);
  return legacyStripeAccountAccess({ storeId, linkedStores, managedStoreIds: managedStores });
}

/** The accounts the store left that its payment settings still show, read now. */
export async function getVisibleLegacyStripeAccounts(
  storeId: string,
): Promise<LegacyStripeAccountView[]> {
  const client = apiPorts.stripeConnect?.() ?? null;
  if (!client || !isConnectConfigured()) return [];
  const { legacyAccounts } = await getStoreStripeMigrationState({ storeId });
  if (legacyAccounts.length === 0) return [];
  const managed = await managedStoreIds();
  return readVisibleLegacyStripeAccounts(
    legacyAccounts.map((account) => account.accountId),
    {
      readAccess: (accountId) => getLegacyStripeAccountAccess(storeId, accountId, managed),
      readExposure: (accountId) => getLegacyAccountDbExposure({ storeId, accountId }),
      readBalances: getConnectedAccountBalances,
      readDashboardKind: (accountId) => getDashboardKind(client, accountId),
      onReadFailed: (error) => logProviderError("Legacy Stripe account read failed", error),
    },
  );
}
