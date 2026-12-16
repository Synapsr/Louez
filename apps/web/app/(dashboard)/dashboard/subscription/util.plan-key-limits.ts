import type { PlanFeatures } from "@louez/types";

/** Translates `dashboard.settings.subscription.plans.features.*`. */
type FeaturesTranslator = (key: string, values?: Record<string, number>) => string;

/**
 * A plan's limits as the plan cards list them: products, rentals and customers
 * (unlimited or capped), then team members, SMS and the monthly AI credits when the
 * plan has them. Shared by the plans grid and the pay-as-you-go page's plan cards.
 */
export const planKeyLimits = (
  features: Pick<
    PlanFeatures,
    | "maxProducts"
    | "maxReservationsPerMonth"
    | "maxCustomers"
    | "maxCollaborators"
    | "maxSmsPerMonth"
    | "aiCreditsPerMonth"
  >,
  t: FeaturesTranslator,
  aiCreditsEnabled: boolean,
): string[] => {
  const list: string[] = [];
  list.push(
    features.maxProducts === null
      ? t("plans.features.unlimitedProducts")
      : t("plans.features.maxProducts", { count: features.maxProducts }),
  );
  list.push(
    features.maxReservationsPerMonth === null
      ? t("plans.features.unlimitedReservations")
      : t("plans.features.maxReservations", { count: features.maxReservationsPerMonth }),
  );
  list.push(
    features.maxCustomers === null
      ? t("plans.features.unlimitedCustomers")
      : t("plans.features.maxCustomers", { count: features.maxCustomers }),
  );
  if (features.maxCollaborators !== null && features.maxCollaborators > 0) {
    list.push(t("plans.features.collaborators", { count: features.maxCollaborators }));
  }
  if (features.maxSmsPerMonth !== null && features.maxSmsPerMonth > 0) {
    list.push(t("plans.features.smsPerMonth", { count: features.maxSmsPerMonth }));
  }
  // AI credits included every month, where the platform sells credits.
  if (aiCreditsEnabled && features.aiCreditsPerMonth) {
    list.push(t("plans.features.aiCreditsPerMonth", { count: features.aiCreditsPerMonth }));
  }
  return list;
};
