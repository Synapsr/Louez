import type { MemberRole } from "@louez/utils";

import { isBillingEnabled } from "@/lib/billing/mode";
import { getStorePlan } from "@/lib/plan-limits";

export interface MultiStoreAccessCandidate {
  id: string;
  role: MemberRole | "platform_admin";
}

export interface MultiStoreAccessStorePlan {
  role: MemberRole | "platform_admin";
  /** The store has the view, from its plan or as an extra feature. */
  multiStoreDashboard: boolean;
  /** The store has the view as an extra feature its plan lacks (StorePlan.extraFeatures). */
  extra: boolean;
}

/**
 * How the user may view the consolidated multi-store overview: `included` by a plan,
 * `extra` when only extra features of their stores give it, null when they may not.
 */
export type MultiStoreDashboardAccess = "included" | "extra" | null;

/**
 * Pure entitlement rule for the consolidated multi-store overview (/multi-store):
 * - Always open when platform billing is off (self-hosted) or for platform admins.
 * - On Louez Cloud, requires owning (`role === "owner"`) at least one store that has
 *   `multiStoreDashboard` (Ultra, or as an extra feature). Other stores remain billed
 *   separately, and switching between stores stays open to everyone.
 */
export function multiStoreDashboardAccess(params: {
  billingEnabled: boolean;
  isPlatformAdmin: boolean;
  stores: readonly MultiStoreAccessStorePlan[];
}): MultiStoreDashboardAccess {
  if (!params.billingEnabled || params.isPlatformAdmin) {
    return "included";
  }

  const entitled = params.stores.filter(
    (store) => store.role === "owner" && store.multiStoreDashboard,
  );
  if (entitled.length === 0) return null;
  return entitled.every((store) => store.extra) ? "extra" : "included";
}

/**
 * Server check for how the current user may view consolidated multi-store analytics.
 */
export async function getMultiStoreDashboardAccess(
  stores: readonly MultiStoreAccessCandidate[],
  isPlatformAdmin: boolean,
): Promise<MultiStoreDashboardAccess> {
  const billingEnabled = isBillingEnabled();
  if (!billingEnabled || isPlatformAdmin) {
    return "included";
  }

  const ownedStores = stores.filter((store) => store.role === "owner");
  if (ownedStores.length === 0) {
    return null;
  }

  const plans = await Promise.all(
    ownedStores.map(async (store) => {
      const plan = await getStorePlan(store.id);
      return {
        role: store.role,
        multiStoreDashboard: plan.features.multiStoreDashboard,
        extra: plan.extraFeatures.includes("multiStoreDashboard"),
      };
    }),
  );

  return multiStoreDashboardAccess({
    billingEnabled,
    isPlatformAdmin,
    stores: plans,
  });
}
