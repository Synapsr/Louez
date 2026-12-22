import { DEFAULT_NOTIFICATION_SETTINGS, withCustomerNotificationDefaults } from "@louez/types";

import { localeNames } from "@/i18n/config";
import { getLocaleFromCountry } from "@/lib/email/i18n";
import { getSmsQuotaStatus } from "@/lib/plan-limits";
import type { StoreWithFullData } from "@/lib/store-context";

/** What the notifications page shows of the store: its own channels, and what its customers get. */
export async function getNotificationSettings(store: StoreWithFullData) {
  const smsQuota = await getSmsQuotaStatus(store.id);

  // Determine locale from store country
  const locale = getLocaleFromCountry(store.settings?.country);

  return {
    // Admin notification settings — merge over defaults so stores saved before
    // newer event types (e.g. admin reminders) still expose every key.
    settings: { ...DEFAULT_NOTIFICATION_SETTINGS, ...store.notificationSettings },
    discordWebhookUrl: store.discordWebhookUrl,
    ownerPhone: store.ownerPhone,
    smsQuota: {
      planUsed: smsQuota.planUsed,
      limit: smsQuota.planLimit,
      prepaidBalance: smsQuota.prepaidBalance,
      allowed: smsQuota.allowed,
      remaining: smsQuota.remaining,
      totalAvailable: smsQuota.totalAvailable,
    },
    // Customer notification settings
    customerSettings: withCustomerNotificationDefaults(store.customerNotificationSettings),
    storeLocale: locale,
    storeLanguageName: localeNames[locale],
  };
}
