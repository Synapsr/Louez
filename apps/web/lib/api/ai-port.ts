import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";

import { aiErrors } from "@louez/api/contracts/ai";
import type { AiPort } from "@louez/api/platform/ports/ai";
import { db, storePhoneNumbers, stores } from "@louez/db";
import type { AiAdvisorSettings, AiPhoneSettings } from "@louez/types";
import { aiPhoneSettingsSchema } from "@louez/validations";

import { createCreditTopupCheckout, updateCreditsAutoTopup } from "@/lib/ai/advisor/credit-topup";
import {
  linkVoiceNumber,
  provisionVoiceNumber,
  releaseVoiceNumber,
  searchVoiceNumbers,
} from "@/lib/ai/phone/number-provisioning";
import { releaseNumberBinding } from "@/lib/ai/phone/number-release";
import { log } from "@/lib/evlog";
import { getStorePlan } from "@/lib/plan-limits";

const updateAdvisorSettings: AiPort["updateAdvisorSettings"] = async ({ store, settings }) => {
  const plan = await getStorePlan(store.id);
  if (!plan.features.aiAdvisor) throw aiErrors.featureNotInPlan();

  const aiAdvisorSettings: AiAdvisorSettings = {
    enabled: settings.enabled,
    mode: settings.mode,
    storeContext: settings.storeContext,
    welcomeMessage: settings.welcomeMessage || undefined,
    displayName: settings.displayName || undefined,
    launcherStyle: settings.launcherStyle,
  };

  await db
    .update(stores)
    .set({ aiAdvisorSettings, updatedAt: new Date() })
    .where(eq(stores.id, store.id));

  revalidatePath("/dashboard/ai-assistant/advisor");
  revalidatePath(`/${store.slug}`); // The storefront shows the advisor.
};

/**
 * The voice agent's behaviour. Its number is bought, linked and released on
 * its own (lib/ai/phone/number-provisioning.ts), EXCEPT that turning the agent
 * OFF also releases it (the UI warns first): a provisioned number keeps
 * costing rental money, so it is never left attached to a disabled agent.
 */
const updatePhoneSettings: AiPort["updatePhoneSettings"] = async ({ storeId, settings }) => {
  const plan = await getStorePlan(storeId);
  if (!plan.features.aiPhone) throw aiErrors.featureNotInPlan();

  // The contract takes any transfer number: this is where it must be a real one.
  const validated = aiPhoneSettingsSchema.safeParse(settings);
  if (!validated.success) throw aiErrors.phoneSettingsInvalid();

  const aiPhoneSettings: AiPhoneSettings = {
    enabled: validated.data.enabled,
    language: validated.data.language,
    canTakeReservations: validated.data.canTakeReservations,
    answerMode: validated.data.answerMode,
    greeting: validated.data.greeting || undefined,
    transferNumber: validated.data.transferNumber || undefined,
    voice: validated.data.voice || undefined,
    recordCalls: validated.data.recordCalls,
  };

  await db
    .update(stores)
    .set({ aiPhoneSettings, updatedAt: new Date() })
    .where(eq(stores.id, storeId));

  // Turning the agent off detaches the number (provisioned ones are handed
  // back to the provider). Best-effort: a provider hiccup must not block the
  // settings save — the failure is surfaced as a warning so the owner knows
  // the number is still attached (the renewal job also retries the cleanup).
  let warning: "numberReleaseFailed" | null = null;
  if (!aiPhoneSettings.enabled) {
    const binding = await db.query.storePhoneNumbers.findFirst({
      where: and(
        eq(storePhoneNumbers.storeId, storeId),
        inArray(storePhoneNumbers.status, ["active", "pending"]),
      ),
      columns: { id: true, providerNumberId: true },
    });
    if (binding) {
      const released = await releaseNumberBinding(binding);
      if (!released.ok) {
        warning = "numberReleaseFailed";
        log.error(
          "phone",
          `release-on-disable failed for store ${storeId} (number kept, cron will retry)`,
        );
      }
    }
  }

  revalidatePath("/dashboard/ai-assistant/voice");
  return { warning };
};

/** The AI features' side of the API (packages/api platform/ports/ai.ts). */
export const aiPort: AiPort = {
  updateAdvisorSettings,
  updatePhoneSettings,
  createCreditTopupCheckout,
  updateCreditsAutoTopup,
  searchVoiceNumbers,
  provisionVoiceNumber,
  linkVoiceNumber,
  releaseVoiceNumber,
};
