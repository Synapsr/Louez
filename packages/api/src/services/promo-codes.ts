import { db, promoCodes } from "@louez/db";
import { and, eq, ne, sql } from "drizzle-orm";

import { promoCodeErrors, type PromoCodeInput } from "../contracts/promo-codes";

/**
 * The store's promo codes, written from the dashboard. What a cart gets from
 * one is services/promo.ts.
 */

/** Refuses a code another promo code of the store already has, whatever the case. */
async function requireFreeCode(storeId: string, code: string, exceptId?: string) {
  const existing = await db.query.promoCodes.findFirst({
    columns: { id: true },
    where: and(
      eq(promoCodes.storeId, storeId),
      sql`UPPER(${promoCodes.code}) = ${code}`,
      exceptId === undefined ? undefined : ne(promoCodes.id, exceptId),
    ),
  });
  if (existing) throw promoCodeErrors.duplicate(code);
}

const columnsOf = (input: PromoCodeInput, code: string) => ({
  code,
  description: input.description || null,
  type: input.type,
  value: input.value.toFixed(2),
  minimumAmount: input.minimumAmount?.toFixed(2) ?? null,
  maxUsageCount: input.maxUsageCount,
  startsAt: input.startsAt,
  expiresAt: input.expiresAt,
  isActive: input.isActive,
});

const ofStore = (storeId: string, id: string) =>
  and(eq(promoCodes.id, id), eq(promoCodes.storeId, storeId));

export async function createPromoCode(
  storeId: string,
  input: PromoCodeInput,
): Promise<{ id: string }> {
  const code = input.code.toUpperCase();
  await requireFreeCode(storeId, code);
  const [created] = await db
    .insert(promoCodes)
    .values({ storeId, ...columnsOf(input, code) })
    .$returningId();
  return { id: created.id };
}

export async function updatePromoCode(storeId: string, id: string, input: PromoCodeInput) {
  const code = input.code.toUpperCase();
  await requireFreeCode(storeId, code, id);
  await db
    .update(promoCodes)
    .set({ ...columnsOf(input, code), updatedAt: new Date() })
    .where(ofStore(storeId, id));
}

/** Turns a code off when it is on, on when it is off. */
export async function togglePromoCode(storeId: string, id: string) {
  const promoCode = await db.query.promoCodes.findFirst({
    columns: { isActive: true },
    where: ofStore(storeId, id),
  });
  if (!promoCode) throw promoCodeErrors.notFound(id);
  await db
    .update(promoCodes)
    .set({ isActive: !promoCode.isActive, updatedAt: new Date() })
    .where(ofStore(storeId, id));
}

export async function deletePromoCode(storeId: string, id: string) {
  await db.delete(promoCodes).where(ofStore(storeId, id));
}
