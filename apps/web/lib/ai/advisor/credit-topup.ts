import { revalidatePath } from "next/cache";

import {
  aiErrors,
  type CreateCreditTopupCheckoutInput,
  type UpdateCreditsAutoTopupInput,
} from "@louez/api/contracts/ai";

import { env } from "@/env";
import { updateAutoTopupConfig } from "@/lib/ai/advisor/credits";
import { supplementalMessages } from "@/lib/i18n/supplemental-messages";
import { areAiCreditsEnabled, getAiCreditPackages } from "@/lib/plans";
import { createAiCreditTopupCheckoutSession } from "@/lib/stripe/ai-credit-topup";

/**
 * The purchase of AI credits, behind the `ai` procedures (`ports.ai`,
 * lib/api/ai-port.ts), which refuse it on a demo store and in the Louez app.
 */

// Stripe line-item labels per locale (hardcoded to avoid i18n caching issues,
// mirroring the SMS top-up). `{credits}` is substituted at checkout.
const STRIPE_TRANSLATIONS: Record<string, { productName: string; productDescription: string }> = {
  fr: {
    productName: "Crédits IA — {credits} crédits",
    productDescription: "Recharge de {credits} crédits pour le conseiller IA",
  },
  en: {
    productName: "AI credits — {credits} credits",
    productDescription: "Top-up of {credits} credits for the AI advisor",
  },
  de: {
    productName: "KI-Guthaben — {credits} Credits",
    productDescription: "Aufladung von {credits} Credits für den KI-Berater",
  },
  es: {
    productName: "Créditos IA — {credits} créditos",
    productDescription: "Recarga de {credits} créditos para el asesor IA",
  },
  it: {
    productName: "Crediti IA — {credits} crediti",
    productDescription: "Ricarica di {credits} crediti per il consulente IA",
  },
  nl: {
    productName: "AI-tegoed — {credits} credits",
    productDescription: "Opwaardering van {credits} credits voor de AI-adviseur",
  },
  pl: {
    productName: "Kredyty AI — {credits} kredytów",
    productDescription: "Doładowanie {credits} kredytów dla doradcy AI",
  },
  pt: {
    productName: "Créditos IA — {credits} créditos",
    productDescription: "Recarga de {credits} créditos para o consultor de IA",
  },

  zh: {
    productName: supplementalMessages.zh.credit_actions_STRIPE_TRANSLATIONS_productName,
    productDescription:
      supplementalMessages.zh.credit_actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ja: {
    productName: supplementalMessages.ja.credit_actions_STRIPE_TRANSLATIONS_productName,
    productDescription:
      supplementalMessages.ja.credit_actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ru: {
    productName: supplementalMessages.ru.credit_actions_STRIPE_TRANSLATIONS_productName,
    productDescription:
      supplementalMessages.ru.credit_actions_STRIPE_TRANSLATIONS_productDescription,
  },
  id: {
    productName: supplementalMessages.id.credit_actions_STRIPE_TRANSLATIONS_productName,
    productDescription:
      supplementalMessages.id.credit_actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ko: {
    productName: supplementalMessages.ko.credit_actions_STRIPE_TRANSLATIONS_productName,
    productDescription:
      supplementalMessages.ko.credit_actions_STRIPE_TRANSLATIONS_productDescription,
  },
};

/** Start a Stripe Checkout to buy a credit pack (by index into the env packages). */
export async function createCreditTopupCheckout({
  storeId,
  packIndex,
  locale,
  returnPath,
}: { storeId: string } & CreateCreditTopupCheckoutInput): Promise<{ url: string | null }> {
  if (!areAiCreditsEnabled()) throw aiErrors.creditsDisabled();

  const pack = getAiCreditPackages()[packIndex];
  if (!pack) throw aiErrors.creditPackUnknown();

  const translations = STRIPE_TRANSLATIONS[locale] || STRIPE_TRANSLATIONS.fr;

  // Return to the page the recharge was launched from. Restricted to internal
  // dashboard paths so the checkout redirect can never be pointed off-site.
  const safeReturn =
    returnPath && returnPath.startsWith("/dashboard/")
      ? returnPath
      : "/dashboard/ai-assistant/advisor";

  // Build the return URLs safely so an existing query string in the path can't
  // produce a malformed `?a=b?topup=…`.
  const successUrl = new URL(`${env.NEXT_PUBLIC_APP_URL}${safeReturn}`);
  successUrl.searchParams.set("topup", "success");
  const cancelUrl = new URL(`${env.NEXT_PUBLIC_APP_URL}${safeReturn}`);
  cancelUrl.searchParams.set("topup", "cancelled");

  try {
    const result = await createAiCreditTopupCheckoutSession({
      storeId,
      pack,
      successUrl: successUrl.toString(),
      cancelUrl: cancelUrl.toString(),
      translations,
    });
    return { url: result.url || null };
  } catch (error) {
    console.error("Failed to create AI credit top-up checkout:", error);
    throw aiErrors.creditCheckoutFailed();
  }
}

/** Enable/disable and configure the store's off-session auto-top-up. */
export async function updateCreditsAutoTopup({
  storeId,
  enabled,
  thresholdCredits,
  packIndex,
}: { storeId: string } & UpdateCreditsAutoTopupInput): Promise<void> {
  if (!areAiCreditsEnabled()) throw aiErrors.creditsDisabled();

  const pack = getAiCreditPackages()[packIndex];
  if (enabled && !pack) throw aiErrors.creditPackUnknown();

  await updateAutoTopupConfig(storeId, {
    enabled,
    thresholdCredits: Math.max(0, Math.trunc(thresholdCredits)),
    credits: pack?.credits ?? 0,
    priceCents: pack?.priceCents ?? 0,
  });

  // Every assistant section carries the credit header, and the dedicated
  // credits page carries the config itself — refresh the whole subtree.
  revalidatePath("/dashboard/ai-assistant", "layout");
  revalidatePath("/dashboard/ai-credits");
}
