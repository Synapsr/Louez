import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, markStore, storePlanTerms, type Transaction } from "@louez/db";
import { isBillingEnabled } from "@/lib/billing/mode";
import { accessExpired, termEnd, termsSchema, type PlanTerms } from "@/lib/billing-sync/plan-terms";

/** Everything displayed in Louez comes from the current store's terms. */
export async function visiblePlanTerms(storeId: string, now = new Date()) {
  if (!isBillingEnabled()) return null;
  const row = await db.query.storePlanTerms.findFirst({
    where: eq(storePlanTerms.storeId, storeId),
    columns: { storeId: true, terms: true, version: true, state: true, endsAt: true },
  });
  if (
    !row ||
    row.storeId !== storeId ||
    row.state === "blocked" ||
    row.state === "ended" ||
    accessExpired(row, now) ||
    (row.state === "accepted" && row.endsAt && row.endsAt <= now)
  )
    return null;
  const terms = termsSchema.safeParse(row.terms).data;
  if (!terms) return null;
  return {
    ...terms,
    version: row.version,
    state: row.state,
    endsAt: row.endsAt?.toISOString() ?? null,
  };
}

export type VisiblePlanTerms = NonNullable<Awaited<ReturnType<typeof visiblePlanTerms>>>;

export type CheckoutTerms = {
  terms: PlanTerms;
  version: number;
  checkoutId: string | null;
};

/** Reserve the reviewed version before leaving for Stripe. No remote call holds a row lock. */
export async function reservePlanTerms(input: {
  storeId: string;
  planSlug: string;
  interval: "monthly" | "yearly";
  currency: string;
  expectedVersion?: number;
  until: Date;
}): Promise<CheckoutTerms | "changed" | null> {
  const { storeId, planSlug, interval, expectedVersion } = input;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(storePlanTerms)
      .where(eq(storePlanTerms.storeId, storeId))
      .for("update");
    if (!row || row.storeId !== storeId || ["blocked", "ended", "accepted"].includes(row.state))
      return expectedVersion === undefined ? null : "changed";
    const terms = termsSchema.safeParse(row.terms).data;
    if (!terms || row.state === "active" || !terms.quote) return "changed";
    if (terms.slug !== planSlug || terms.interval !== interval)
      return expectedVersion === undefined && row.state === "available" ? null : "changed";
    if (row.version !== expectedVersion || terms.quote.currency !== input.currency.toUpperCase())
      return "changed";
    if (row.state === "checkout") {
      return row.checkoutId
        ? { terms, version: row.version, checkoutId: row.checkoutId }
        : "changed";
    }
    await tx
      .update(storePlanTerms)
      .set({ state: "checkout", checkoutUntil: input.until, checkoutId: null })
      .where(eq(storePlanTerms.storeId, storeId));
    await markStore(tx, storeId);
    return { terms, version: row.version, checkoutId: null };
  });
}

/** An abandoned session is reusable only after Stripe expires it. */
export async function rememberPlanCheckout(
  storeId: string,
  version: number,
  checkoutId: string | null,
) {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .update(storePlanTerms)
      .set(checkoutId ? { checkoutId } : { state: "available", checkoutUntil: null })
      .where(
        and(
          eq(storePlanTerms.storeId, storeId),
          eq(storePlanTerms.version, version),
          eq(storePlanTerms.state, "checkout"),
          isNull(storePlanTerms.checkoutId),
        ),
      );
    if (result.affectedRows) await markStore(tx, storeId);
    return result.affectedRows === 1;
  });
}

/** Called within the subscription transaction, before the store is marked for relay. */
export async function recordPaidPlan(
  tx: Transaction,
  storeId: string,
  version: string | undefined,
  at: Date,
  planSlug: string,
) {
  const [row] = await tx
    .select()
    .from(storePlanTerms)
    .where(
      and(
        eq(storePlanTerms.storeId, storeId),
        inArray(storePlanTerms.state, ["available", "checkout", "active"]),
      ),
    )
    .for("update");
  if (!row) return;
  const terms = termsSchema.safeParse(row.terms).data;
  const applied =
    terms?.quote &&
    terms.slug === planSlug &&
    String(row.version) === version &&
    row.state === "checkout";
  await tx
    .update(storePlanTerms)
    .set({
      state: applied ? "accepted" : "blocked",
      startedAt: applied ? at : null,
      endsAt: applied && terms ? termEnd(at, terms.months) : null,
      checkoutId: null,
      checkoutUntil: null,
    })
    .where(eq(storePlanTerms.storeId, storeId));
}

/** Called under the subscription lock. A later plan must not inherit the previous offer. */
export async function endPlanTerms(
  tx: Transaction,
  storeId: string,
  planSlug: string,
  interval?: "monthly" | "yearly",
) {
  const [row] = await tx
    .select()
    .from(storePlanTerms)
    .where(
      and(
        eq(storePlanTerms.storeId, storeId),
        inArray(storePlanTerms.state, ["active", "accepted"]),
      ),
    )
    .for("update");
  if (!row) return;
  const terms = termsSchema.safeParse(row.terms).data;
  if (terms?.slug === planSlug && (!interval || terms.interval === interval)) return;
  await tx
    .update(storePlanTerms)
    .set({ state: "ended", checkoutId: null, checkoutUntil: null })
    .where(eq(storePlanTerms.storeId, storeId));
}

/** The access check applies immediately even if the next sync has not run yet. */
export async function effectiveSubscription<
  T extends {
    storeId: string;
    billingMode: string;
    stripeSubscriptionId: string | null;
    planSlug: string;
  },
>(row: T) {
  if (row.billingMode !== "subscription" || row.stripeSubscriptionId) return row;
  const term = await db.query.storePlanTerms.findFirst({
    where: eq(storePlanTerms.storeId, row.storeId),
    columns: { state: true, endsAt: true },
  });
  return accessExpired(term, new Date())
    ? { ...row, planSlug: "pay_as_you_go", billingMode: "pay_as_you_go" as const }
    : row;
}
