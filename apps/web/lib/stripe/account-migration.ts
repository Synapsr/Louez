import "server-only";

import { getDashboardKind } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";
import {
  type ConnectAccountAccess,
  type ConnectAccountViewer,
  getConnectAccountAccess,
  getLegacyAccountDbExposure,
  getStoreStripeMigrationState,
} from "@louez/api/services/stripe-connect";
import { hasPermission, type MemberRole } from "@louez/utils";

import { apiPorts } from "@/lib/api/ports";
import { auth } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { isConnectConfigured } from "@/lib/stripe/client";
import { getConnectedAccountBalances } from "@/lib/stripe/connected-account-finances";

import {
  type LegacyStripeAccountView,
  type StripeAccountMigrationOffer,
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

/** The signed-in person, as a Stripe account's rule reads them; null when nobody is. */
export async function signedInConnectViewer(): Promise<ConnectAccountViewer | null> {
  const session = await auth();
  const userId = session?.user?.id;
  return userId ? { userId, platformAdmin: isPlatformAdmin(session.user.email) } : null;
}

/**
 * What the signed-in member may see of a Stripe account of the store beyond the store's
 * own payments on it (packages/api services/stripe-connect.ts `getConnectAccountAccess`,
 * the one rule every whole-account view asks), read now.
 */
export async function getStripeAccountAccess(
  storeId: string,
  accountId: string,
  viewer?: ConnectAccountViewer | null,
): Promise<ConnectAccountAccess> {
  return getConnectAccountAccess({
    storeId,
    accountId,
    viewer: viewer === undefined ? await signedInConnectViewer() : viewer,
  });
}

/** The accounts the store left that its payment settings still show, read now. */
export async function getVisibleLegacyStripeAccounts(
  storeId: string,
): Promise<LegacyStripeAccountView[]> {
  const client = apiPorts.stripeConnect?.() ?? null;
  if (!client || !isConnectConfigured()) return [];
  const { legacyAccounts } = await getStoreStripeMigrationState({ storeId });
  return readVisibleLegacyStripeAccounts(
    legacyAccounts.map((account) => account.accountId),
    {
      readAccess: (accountId) => getStripeAccountAccess(storeId, accountId),
      readExposure: (accountId) => getLegacyAccountDbExposure({ storeId, accountId }),
      readBalances: getConnectedAccountBalances,
      readDashboardKind: (accountId) => getDashboardKind(client, accountId),
      onReadFailed: (error) => logProviderError("Legacy Stripe account read failed", error),
    },
  );
}
