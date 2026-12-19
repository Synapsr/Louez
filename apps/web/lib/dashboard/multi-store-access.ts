import type { MemberRole } from "@louez/utils";

import { isBillingEnabled } from "@/lib/billing/mode";
import { getStorePlan } from "@/lib/plan-limits";

export interface MultiStoreAccessCandidate {
  id: string;
  role: MemberRole | "platform_admin";
}

export interface MultiStoreAccessStorePlan {
  role: MemberRole | "platform_admin";
  multiStoreDashboard: boolean;
}

/**
 * Pure entitlement rule for the consolidated multi-store overview (/multi-store):
 * - Always open when platform billing is off (self-hosted) or for platform admins.
 * - On Louez Cloud, requires owning (`role === "owner"`) at least one store on a plan
 *   that includes `multiStoreDashboard` (Ultra). Other stores remain billed separately,
 *   and switching between stores stays open to everyone.
 */
export function hasMultiStoreDashboardEntitlement(params: {
  billingEnabled: boolean;
  isPlatformAdmin: boolean;
  stores: readonly MultiStoreAccessStorePlan[];
}): boolean {
  if (!params.billingEnabled || params.isPlatformAdmin) {
    return true;
  }

  return params.stores.some(
    (store) => store.role === "owner" && store.multiStoreDashboard,
  );
}

/**
 * Server check for whether the current user may view consolidated multi-store analytics.
 */
export async function canAccessMultiStoreDashboard(
  stores: readonly MultiStoreAccessCandidate[],
  isPlatformAdmin: boolean,
): Promise<boolean> {
  const billingEnabled = isBillingEnabled();
  if (!billingEnabled || isPlatformAdmin) {
    return true;
  }

  const ownedStores = stores.filter((store) => store.role === "owner");
  if (ownedStores.length === 0) {
    return false;
  }

  const plans = await Promise.all(
    ownedStores.map(async (store) => ({
      role: store.role,
      multiStoreDashboard: (await getStorePlan(store.id)).features.multiStoreDashboard,
    })),
  );

  return hasMultiStoreDashboardEntitlement({
    billingEnabled,
    isPlatformAdmin,
    stores: plans,
  });
}
