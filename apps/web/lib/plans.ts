import { ULTRA_INCLUDED_SMS } from "@/lib/sms/sms-topup.constants";
import { env } from "@/env";
import { isBillingEnabled } from "@/lib/billing/mode";
import { PAY_AS_YOU_GO_PLAN, SELF_HOSTED_PLAN, type Plan } from "@/lib/plans.shared";

export {
  DEFAULT_PLAN_CURRENCY,
  PAY_AS_YOU_GO_PLAN,
  SELF_HOSTED_PLAN,
  codePlanPricing,
  findPlanPrice,
  formatPlanPrice,
  getYearlyPrice,
  withExtraFeatures,
  type Currency,
  type Plan,
  type PlanPrices,
  type PlanPricing,
  type StorePlan,
} from "@/lib/plans.shared";

export { SMS_TOPUP_PRICING } from "@/lib/sms/sms-topup.constants";

// ── AI advisor credits ──────────────────────────────────────────────────────
// Every commercial value below is read from env — nothing is hardcoded, so the
// repo never reveals token cost, credit value or margin.

/**
 * Whether the paid AI-credit layer is active. When off (self-host default), the
 * advisor runs on rate-limits only: no metering, no gate, no billing UI. Credits are
 * sold by the platform, so the layer also needs platform billing (LOUEZ_BILLING=cloud).
 */
export function areAiCreditsEnabled(): boolean {
  return (
    isBillingEnabled() && (env.AI_CREDITS_ENABLED === "true" || env.AI_CREDITS_ENABLED === "1")
  );
}

/** Monthly INCLUDED credits per plan slug, parsed from env JSON. `{}` when unset. */
function getAiCreditsMonthlyIncluded(): Record<string, number> {
  const raw = env.AI_CREDIT_MONTHLY_INCLUDED;
  if (!raw) return {};
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [slug, v] of Object.entries(parsed as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) out[slug] = Math.trunc(n);
    }
    return out;
  } catch {
    return {};
  }
}

export interface AiCreditPackage {
  credits: number;
  priceCents: number;
}

/** Credit packs sold via top-up, parsed from env JSON. Empty → top-up unavailable. */
export function getAiCreditPackages(): AiCreditPackage[] {
  const raw = env.AI_CREDIT_PACKAGES;
  if (!raw) return [];
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((p) => ({
        credits: Math.trunc(Number((p as { credits?: unknown })?.credits)),
        priceCents: Math.trunc(Number((p as { priceCents?: unknown })?.priceCents)),
      }))
      .filter(
        (p) =>
          Number.isFinite(p.credits) &&
          p.credits > 0 &&
          Number.isFinite(p.priceCents) &&
          p.priceCents > 0,
      );
  } catch {
    return [];
  }
}

/**
 * Base plan definitions (without Stripe IDs)
 */
const BASE_PLANS: Record<string, Omit<Plan, "stripePrices" | "legacyStripePrices">> = {
  pro: {
    slug: "pro",
    name: "Pro",
    description: "Un coût fixe pour les petites structures.",
    price: 49,
    isPopular: true,
    features: {
      maxProducts: null, // unlimited
      maxReservationsPerMonth: 100,
      maxCustomers: null, // unlimited
      maxCollaborators: 2,
      maxSmsPerMonth: 50,
      aiCreditsPerMonth: 0, // injected from env in getPlans()
      onlinePayment: true,
      analytics: true,
      emailNotifications: true,
      whiteLabel: false,
      customDomain: true,
      prioritySupport: false,
      customerPortal: true,
      reviewBooster: true,
      reviewBoosterAutomation: true,
      aiAdvisor: true,
      aiPhone: false,
      multiStoreDashboard: false,
      apiAccess: true,
      phoneSupport: false,
      dedicatedManager: false,
    },
  },
  ultra: {
    slug: "ultra",
    name: "Ultra",
    description: "La formule complète des loueurs à fort volume.",
    price: 159,
    features: {
      maxProducts: null, // unlimited
      maxReservationsPerMonth: null, // unlimited
      maxCustomers: null, // unlimited
      maxCollaborators: null, // unlimited
      maxSmsPerMonth: ULTRA_INCLUDED_SMS,
      aiCreditsPerMonth: 0, // injected from env in getPlans()
      onlinePayment: true,
      analytics: true,
      emailNotifications: true,
      whiteLabel: true,
      customDomain: true,
      prioritySupport: true,
      customerPortal: true,
      reviewBooster: true,
      reviewBoosterAutomation: true,
      aiAdvisor: true,
      aiPhone: true,
      multiStoreDashboard: true,
      apiAccess: true,
      phoneSupport: true,
      dedicatedManager: false,
    },
  },
};

export function getPayAsYouGoPlan(): Plan {
  return { ...PAY_AS_YOU_GO_PLAN };
}

export function getSelfHostedPlan(): Plan {
  return { ...SELF_HOSTED_PLAN };
}

/**
 * Get all active plans with Stripe price IDs injected at runtime
 * This ensures env vars are read at request time, not build time
 */
export function getPlans(): Plan[] {
  // Monthly included AI credits are injected here from env, never hardcoded.
  const aiMonthly = getAiCreditsMonthlyIncluded();
  return [
    {
      ...BASE_PLANS.pro,
      features: {
        ...BASE_PLANS.pro.features,
        aiCreditsPerMonth: aiMonthly.pro ?? 0,
      },
      // In EUR, with an amount per other currency (Stripe's currency_options).
      stripePrices: {
        monthly: env.STRIPE_PRICE_PRO_MONTHLY,
        yearly: env.STRIPE_PRICE_PRO_YEARLY,
      },
      // The USD prices sold before: they still bill USD subscriptions.
      legacyStripePrices: {
        usd: {
          monthly: env.STRIPE_PRICE_PRO_MONTHLY_USD,
          yearly: env.STRIPE_PRICE_PRO_YEARLY_USD,
        },
      },
    },
    {
      ...BASE_PLANS.ultra,
      features: {
        ...BASE_PLANS.ultra.features,
        aiCreditsPerMonth: aiMonthly.ultra ?? 0,
      },
      // In EUR, with an amount per other currency (Stripe's currency_options).
      stripePrices: {
        monthly: env.STRIPE_PRICE_ULTRA_MONTHLY,
        yearly: env.STRIPE_PRICE_ULTRA_YEARLY,
      },
      // The USD prices sold before: they still bill USD subscriptions.
      legacyStripePrices: {
        usd: {
          monthly: env.STRIPE_PRICE_ULTRA_MONTHLY_USD,
          yearly: env.STRIPE_PRICE_ULTRA_YEARLY_USD,
        },
      },
    },
  ];
}

/**
 * Get a plan by slug with Stripe price IDs
 */
export function getPlan(slug: string): Plan | undefined {
  return getPlans().find((p) => p.slug === slug);
}

/**
 * Default plan for stores with no usable subscription (e.g. uninitialized, cancelled,
 * or unknown slug). The free tier no longer exists, so the floor is pay-as-you-go:
 * the store keeps working with no monthly fee and is billed per rental instead.
 */
export function getDefaultPlan(): Plan {
  return getPayAsYouGoPlan();
}

/**
 * The paid plans as the AI-credit surfaces sell them (name and monthly
 * included credits), cheapest first. Empty when the credit layer is off.
 */
export function getAiCreditsOffers(): { slug: string; name: string; monthlyCredits: number }[] {
  if (!areAiCreditsEnabled()) return [];
  return getPlans()
    .filter((plan) => plan.features.aiCreditsPerMonth !== null)
    .sort((a, b) => a.price - b.price)
    .map((plan) => ({
      slug: plan.slug,
      name: plan.name,
      monthlyCredits: plan.features.aiCreditsPerMonth ?? 0,
    }));
}
