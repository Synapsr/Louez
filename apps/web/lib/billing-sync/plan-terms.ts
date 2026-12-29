import { z } from "zod";

import type { storePlanTerms } from "@louez/db";
import type { Plan, PlanPricing } from "@/lib/plans.shared";
import { currencyMinorFactor, THREE_DECIMAL_CURRENCIES } from "@louez/utils";

const storeId = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const version = z.int().min(1).max(4_294_967_295);
const minor = z.int().min(1).max(9_999_999_999);

export const termsSchema = z
  .object({
    slug: z.enum(["pro", "ultra"]),
    interval: z.enum(["monthly", "yearly"]),
    percentOff: z.int().min(0).max(100),
    months: z.int().min(1).max(120).nullable(),
    quote: z.object({ currency: z.string().regex(/^[A-Z]{3}$/), amountMinor: minor }).nullable(),
  })
  .refine((value) => {
    if (value.percentOff === 100) return value.interval === "monthly" && value.quote === null;
    if (!value.quote || (!value.percentOff && value.months !== null)) return false;
    return value.interval === "monthly" || value.months === null || value.months % 12 === 0;
  });

export const planOfferUpdates = z
  .array(
    z.object({
      storeId,
      version,
      terms: termsSchema.nullable(),
    }),
  )
  .max(100)
  .refine((rows) => new Set(rows.map((row) => row.storeId)).size === rows.length);

export type PlanTerms = z.infer<typeof termsSchema>;
export type PlanUpdate = z.infer<typeof planOfferUpdates>[number];
export type PlanRecord = typeof storePlanTerms.$inferSelect;
export type PlanReceipt = Pick<PlanRecord, "state" | "version"> & {
  startedAt: string | null;
  endsAt: string | null;
};

export function receipt(row: PlanRecord | undefined): PlanReceipt | null {
  return row
    ? {
        version: row.version,
        state: row.state,
        startedAt: row.startedAt?.toISOString() ?? null,
        endsAt: row.endsAt?.toISOString() ?? null,
      }
    : null;
}

export function termEnd(start: Date, months: number | null): Date | null {
  if (months === null) return null;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + months + 1, 0);
  end.setUTCDate(Math.min(start.getUTCDate(), end.getUTCDate()));
  return end;
}

export function accessExpired(
  row: Pick<PlanRecord, "state" | "endsAt"> | null | undefined,
  at: Date,
): boolean {
  return row?.state === "active" && row.endsAt !== null && row.endsAt <= at;
}

export function planPrices(pricing: PlanPricing) {
  const currency = pricing.currency.toUpperCase();
  if (THREE_DECIMAL_CURRENCIES.has(currency)) return [];
  const perUnit = currencyMinorFactor(currency);
  return (["pro", "ultra"] as const).flatMap((slug) => {
    const amounts = pricing.amounts[slug];
    if (!amounts) return [];
    const monthlyMinor = Math.round(amounts.monthly * perUnit);
    const yearlyMinor = Math.round(amounts.yearly * perUnit);
    return minor.safeParse(monthlyMinor).success && minor.safeParse(yearlyMinor).success
      ? [{ currency, slug, monthlyMinor, yearlyMinor }]
      : [];
  });
}

const feature = z.enum([
  "reviewBoosterAutomation",
  "multiStoreDashboard",
  "customDomain",
  "whiteLabel",
  "aiPhone",
  "prioritySupport",
  "phoneSupport",
  "dedicatedManager",
  "onlinePayment",
  "analytics",
  "emailNotifications",
  "customerPortal",
  "reviewBooster",
  "aiAdvisor",
  "apiAccess",
]);
const extras = z
  .array(feature)
  .max(feature.options.length)
  .refine((keys) => new Set(keys).size === keys.length);
const featureSet = z.object({ storeId, extraFeatures: extras });
export const featureUpdates = z
  .array(featureSet)
  .max(100)
  .refine((sets) => new Set(sets.map((set) => set.storeId)).size === sets.length);
export type FeatureUpdate = z.infer<typeof featureSet>;

export function featureInventory(
  plans: { pay_as_you_go: Plan; pro: Plan; ultra: Plan },
  rows: Array<{ storeId: string; feature: string }>,
) {
  const keys = (plan: Plan) => feature.options.filter((key) => plan.features[key] === true);
  const stores = new Map<string, FeatureUpdate["extraFeatures"]>();
  for (const row of rows) {
    const parsed = feature.safeParse(row.feature);
    if (!parsed.success || !storeId.safeParse(row.storeId).success) return null;
    const set = stores.get(row.storeId) ?? [];
    if (set.includes(parsed.data)) return null;
    set.push(parsed.data);
    stores.set(row.storeId, set);
    if (stores.size > 1000) return null;
  }
  return {
    plans: {
      pay_as_you_go: keys(plans.pay_as_you_go),
      pro: keys(plans.pro),
      ultra: keys(plans.ultra),
    },
    stores: Array.from(stores, ([storeId, extraFeatures]) => ({ storeId, extraFeatures })),
  };
}
