import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";

import { aiErrors, type SearchVoiceNumbersOutput } from "@louez/api/contracts/ai";
import { db, storePhoneNumbers, stores } from "@louez/db";
import { isPossibleE164PhoneNumber } from "@louez/validations";

import { env } from "@/env";
import { isVoiceAgentConfigured } from "@/lib/ai/phone/eligibility";
import {
  addOneMonthClamped,
  applyNumberRentalDebit,
  hasNumberRentalFunds,
  isNumberRentalEnabled,
} from "@/lib/ai/phone/number-billing";
import {
  releaseNumberBinding,
  switchVoiceAgentOffWithoutNumber,
} from "@/lib/ai/phone/number-release";
import { log } from "@/lib/evlog";
import { getStorePlan } from "@/lib/plan-limits";
import type { Plan } from "@/lib/plans";
import { getVoiceProvider } from "@/lib/voice/client";
import { supportsAreaCodeFilter } from "@/lib/voice/number-filter";

/**
 * The voice agent's number, behind the `ai` procedures (`ports.ai`,
 * lib/api/ai-port.ts), which check who calls and refuse a demo store, and a
 * rental from the Louez app.
 */

/**
 * Provisioning spends money on the operator's telephony account, so it takes a
 * plan that includes the voice agent, and an operator who fully configured the
 * feature (telephony + AI). Answers the plan.
 */
async function requireVoiceAgent(storeId: string): Promise<Plan> {
  const plan = await getStorePlan(storeId);
  if (!plan.features.aiPhone) throw aiErrors.featureNotInPlan();
  if (!isVoiceAgentConfigured()) throw aiErrors.telephonyNotConfigured();
  return plan;
}

/** Statuses that make a number binding count as "taken" for a store. */
const HELD_STATUSES = ["active", "pending"] as const;

/**
 * Atomically reserve the store's single number slot for `phoneNumber`, inserting
 * a `pending` row. Serialized per store by a row lock on `stores`, so concurrent
 * provisions can't each pass the one-number check and double-spend. Returns the
 * reserved row id.
 */
async function reserveNumberSlot(storeId: string, phoneNumber: string): Promise<string> {
  return db.transaction(async (tx) => {
    // Serialize all provisioning for this store on the (always-present) store row.
    await tx.execute(sql`SELECT id FROM ${stores} WHERE id = ${storeId} FOR UPDATE`);

    const held = await tx.query.storePhoneNumbers.findFirst({
      where: and(
        eq(storePhoneNumbers.storeId, storeId),
        inArray(storePhoneNumbers.status, [...HELD_STATUSES]),
      ),
      columns: { id: true },
    });
    if (held) throw aiErrors.voiceNumberAlreadyBound();

    const owner = await tx.query.storePhoneNumbers.findFirst({
      where: eq(storePhoneNumbers.e164, phoneNumber),
      columns: { id: true },
    });
    if (owner) throw aiErrors.voiceNumberInUse();

    const [row] = await tx
      .insert(storePhoneNumbers)
      .values({
        storeId,
        e164: phoneNumber,
        provider: env.VOICE_PROVIDER ?? "twilio",
        status: "pending",
      })
      .$returningId();
    return row.id;
  });
}

/** Search numbers available to provision (read-only, no spend). */
export async function searchVoiceNumbers(input: {
  storeId: string;
  country: string;
  /** Digit filter: area code for US/CA, "contains" pattern everywhere else. */
  numberFilter?: string;
}): Promise<SearchVoiceNumbersOutput> {
  await requireVoiceAgent(input.storeId);

  const country = (input.country || "FR").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw aiErrors.voiceNumberCountryInvalid();

  const numberFilter = input.numberFilter?.trim() || undefined;

  try {
    const numbers = await getVoiceProvider().searchAvailableNumbers({
      country,
      // Twilio only honours AreaCode for NANP numbers; elsewhere the same
      // digits are matched anywhere in the number via Contains.
      areaCode: supportsAreaCodeFilter(country) ? numberFilter : undefined,
      contains: supportsAreaCodeFilter(country) ? undefined : numberFilter,
      limit: 12,
    });
    return { numbers };
  } catch (error) {
    log.error(
      "phone",
      `number search failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    throw aiErrors.voiceNumberSearchFailed();
  }
}

/** Provision (buy) a number, point it at the app webhooks, and bind it. */
export async function provisionVoiceNumber(input: {
  storeId: string;
  phoneNumber: string;
}): Promise<{ e164: string }> {
  const { storeId } = input;
  const plan = await requireVoiceAgent(storeId);

  const phoneNumber = input.phoneNumber.trim();
  if (!phoneNumber || !isPossibleE164PhoneNumber(phoneNumber)) {
    throw aiErrors.voiceNumberInvalid();
  }

  // The rental (first cycle) is paid in credits at activation: refuse upfront
  // when the balance can't cover it, before any money is spent provider-side.
  if (isNumberRentalEnabled() && !(await hasNumberRentalFunds(storeId, plan))) {
    throw aiErrors.creditsInsufficient();
  }

  // Reserve the slot BEFORE spending money, so the purchase is guarded by the
  // one-number invariant and a failure can't leave the store double-booked.
  const reservedRowId = await reserveNumberSlot(storeId, phoneNumber);

  let provisioned: { e164: string; providerNumberId: string };
  try {
    provisioned = await getVoiceProvider().provisionNumber({
      phoneNumber,
      voiceUrl: `${env.NEXT_PUBLIC_APP_URL}/api/voice/incoming`,
      statusCallbackUrl: `${env.NEXT_PUBLIC_APP_URL}/api/voice/status`,
    });
  } catch (error) {
    // Purchase failed: drop the reservation so the slot is free again.
    await db
      .delete(storePhoneNumbers)
      .where(eq(storePhoneNumbers.id, reservedRowId))
      .catch(() => {});
    log.error(
      "phone",
      `provisioning failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    throw aiErrors.voiceNumberProvisioningFailed();
  }

  // Activation and first rental debit commit atomically: either the number is
  // active with its cycle paid and anchored, or nothing happened.
  const activatedAt = new Date();
  try {
    await db.transaction(async (tx) => {
      // Re-take the reservation under lock: a concurrent release (manual, or
      // disable-the-agent) may have deleted it while the provider purchase was
      // in flight — charging the rental for a vanished binding is never OK.
      const [reservedRow] = await tx
        .select({ id: storePhoneNumbers.id })
        .from(storePhoneNumbers)
        .where(eq(storePhoneNumbers.id, reservedRowId))
        .for("update");
      if (!reservedRow) throw new Error("reservation_lost");

      await tx
        .update(storePhoneNumbers)
        .set({
          e164: provisioned.e164,
          providerNumberId: provisioned.providerNumberId,
          status: "active",
          nextRenewalAt: isNumberRentalEnabled() ? addOneMonthClamped(activatedAt) : null,
          updatedAt: activatedAt,
        })
        .where(eq(storePhoneNumbers.id, reservedRowId));

      if (isNumberRentalEnabled()) {
        const debit = await applyNumberRentalDebit(tx, {
          storeId,
          numberId: reservedRowId,
          cycleDate: activatedAt,
          plan,
        });
        if (debit !== "debited" && debit !== "already" && debit !== "disabled") {
          // Balance drained between the precheck and here — abort everything.
          throw new Error("insufficient_rental_credits");
        }
      }
    });
  } catch (error) {
    // We already paid the provider: hand the number back, then drop the
    // reservation. If the hand-back FAILS, keep the row (still 'pending',
    // invisible to call routing) with the provider id stamped on it — deleting
    // it would erase the only record of a number we still own provider-side.
    try {
      await getVoiceProvider().releaseNumber(provisioned.providerNumberId);
      await db.delete(storePhoneNumbers).where(eq(storePhoneNumbers.id, reservedRowId));
    } catch (releaseError) {
      await db
        .update(storePhoneNumbers)
        .set({
          e164: provisioned.e164,
          providerNumberId: provisioned.providerNumberId,
          updatedAt: new Date(),
        })
        .where(eq(storePhoneNumbers.id, reservedRowId))
        .catch(() => {});
      log.error(
        "phone",
        `provisioning compensation could not hand the number back (row kept for manual cleanup): ${
          releaseError instanceof Error ? releaseError.message : String(releaseError)
        }`,
      );
    }
    const insufficient = error instanceof Error && error.message === "insufficient_rental_credits";
    if (!insufficient) {
      log.error(
        "phone",
        `provisioning finalize failed (number released): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    throw insufficient ? aiErrors.creditsInsufficient() : aiErrors.voiceNumberProvisioningFailed();
  }

  revalidatePath("/dashboard/ai-assistant/voice");
  return { e164: provisioned.e164 };
}

/**
 * Bind a number the merchant already owns (no purchase, no provider config).
 * They point its voice webhook at the app themselves — the advanced path next to
 * auto-provisioning. Serialized per store, and rejects a number already bound.
 */
export async function linkVoiceNumber(input: {
  storeId: string;
  phoneNumber: string;
}): Promise<{ e164: string }> {
  const { storeId } = input;
  await requireVoiceAgent(storeId);

  const phoneNumber = input.phoneNumber.trim();
  if (!phoneNumber || !isPossibleE164PhoneNumber(phoneNumber)) {
    throw aiErrors.voiceNumberInvalid();
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM ${stores} WHERE id = ${storeId} FOR UPDATE`);

    const held = await tx.query.storePhoneNumbers.findFirst({
      where: and(
        eq(storePhoneNumbers.storeId, storeId),
        inArray(storePhoneNumbers.status, [...HELD_STATUSES]),
      ),
      columns: { id: true },
    });
    if (held) throw aiErrors.voiceNumberAlreadyBound();

    const owner = await tx.query.storePhoneNumbers.findFirst({
      where: eq(storePhoneNumbers.e164, phoneNumber),
      columns: { id: true },
    });
    if (owner) throw aiErrors.voiceNumberInUse();

    // No providerNumberId: a linked number is not provider-managed, so release()
    // never tries to hand back a number we don't own.
    await tx.insert(storePhoneNumbers).values({
      storeId,
      e164: phoneNumber,
      provider: env.VOICE_PROVIDER ?? "twilio",
      status: "active",
    });
  });

  revalidatePath("/dashboard/ai-assistant/voice");
  return { e164: phoneNumber };
}

/** Release the store's active number and remove the binding entirely. */
export async function releaseVoiceNumber({ storeId }: { storeId: string }): Promise<void> {
  await requireVoiceAgent(storeId);

  const binding = await db.query.storePhoneNumbers.findFirst({
    where: and(
      eq(storePhoneNumbers.storeId, storeId),
      inArray(storePhoneNumbers.status, [...HELD_STATUSES]),
    ),
    columns: { id: true, providerNumberId: true },
  });
  if (!binding) throw aiErrors.noActiveVoiceNumber();

  const released = await releaseNumberBinding(binding);
  if (!released.ok) throw aiErrors.voiceNumberReleaseFailed();
  // No number, nothing answers: the agent reads as off everywhere.
  await switchVoiceAgentOffWithoutNumber(storeId);

  revalidatePath("/dashboard/ai-assistant/voice");
}
