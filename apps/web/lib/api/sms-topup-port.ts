import { smsErrors } from "@louez/api/contracts/sms";
import type { SmsTopupPort } from "@louez/api/platform/ports/sms-topup";

import { env } from "@/env";
import { supplementalMessages } from "@/lib/i18n/supplemental-messages";
import { SMS_TOPUP_PACKAGES } from "@/lib/sms/sms-topup.constants";
import { createSmsTopupCheckoutSession, getSmsTopupPrice } from "@/lib/stripe/sms-topup";

// Stripe translations for SMS top-up (hardcoded to avoid i18n caching issues)
const STRIPE_TRANSLATIONS: Record<string, { productName: string; productDescription: string }> = {
  fr: {
    productName: "Recharge SMS - {quantity} crédits",
    productDescription: "Pack de {quantity} SMS à {price}€/SMS (Plan {plan})",
  },
  en: {
    productName: "SMS Top-up - {quantity} credits",
    productDescription: "Pack of {quantity} SMS at {price}€/SMS ({plan} Plan)",
  },
  de: {
    productName: "SMS-Aufladung - {quantity} Guthaben",
    productDescription: "{quantity} SMS-Paket zu {price}€/SMS ({plan}-Plan)",
  },
  es: {
    productName: "Recarga SMS - {quantity} créditos",
    productDescription: "Pack de {quantity} SMS a {price}€/SMS (Plan {plan})",
  },
  it: {
    productName: "Ricarica SMS - {quantity} crediti",
    productDescription: "Pack di {quantity} SMS a {price}€/SMS (Piano {plan})",
  },
  nl: {
    productName: "SMS-opwaardering - {quantity} tegoed",
    productDescription: "Pakket van {quantity} SMS voor {price}€/SMS ({plan}-plan)",
  },
  pl: {
    productName: "Doładowanie SMS - {quantity} kredytów",
    productDescription: "Pakiet {quantity} SMS po {price}€/SMS (Plan {plan})",
  },
  pt: {
    productName: "Recarga SMS - {quantity} créditos",
    productDescription: "Pack de {quantity} SMS a {price}€/SMS (Plano {plan})",
  },

  zh: {
    productName: supplementalMessages.zh.actions_STRIPE_TRANSLATIONS_productName,
    productDescription: supplementalMessages.zh.actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ja: {
    productName: supplementalMessages.ja.actions_STRIPE_TRANSLATIONS_productName,
    productDescription: supplementalMessages.ja.actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ru: {
    productName: supplementalMessages.ru.actions_STRIPE_TRANSLATIONS_productName,
    productDescription: supplementalMessages.ru.actions_STRIPE_TRANSLATIONS_productDescription,
  },
  id: {
    productName: supplementalMessages.id.actions_STRIPE_TRANSLATIONS_productName,
    productDescription: supplementalMessages.id.actions_STRIPE_TRANSLATIONS_productDescription,
  },
  ko: {
    productName: supplementalMessages.ko.actions_STRIPE_TRANSLATIONS_productName,
    productDescription: supplementalMessages.ko.actions_STRIPE_TRANSLATIONS_productDescription,
  },
};

/** The sale of SMS credits on Stripe's page (`ApiPorts.smsTopup`). */
export const smsTopupPort: SmsTopupPort = {
  createCheckout: async ({ storeId, quantity, locale }) => {
    const pack = SMS_TOPUP_PACKAGES.find((size) => size === quantity);
    if (!pack) throw smsErrors.invalidPackage(quantity);
    const { canTopup } = await getSmsTopupPrice(storeId);
    if (!canTopup) throw smsErrors.topupNotAvailable();

    const { url } = await createSmsTopupCheckoutSession({
      storeId,
      quantity: pack,
      successUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/sms?topup=success`,
      cancelUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/sms?topup=cancelled`,
      // French when the language has no wording of its own.
      translations: STRIPE_TRANSLATIONS[locale] ?? STRIPE_TRANSLATIONS.fr,
    });
    if (!url) throw smsErrors.checkoutFailed();
    return { url };
  },
};
