import { getLocale } from "next-intl/server";

import { billingSettingsErrors } from "@louez/api/contracts/billing";
import type { ApiPorts } from "@louez/api/platform/ports";

import { env } from "@/env";
import { getBillingAccess } from "@/lib/billing/billing-access";
import { BILLING_SETTINGS_PATH } from "@/lib/billing/billing-routes";
import { saveBillingDetails, startCardSetup } from "@/lib/billing-sync/pages";

type BillingSettingsPort = NonNullable<ApiPorts["billingSettings"]>;
type BillingSettingsViewer = Parameters<BillingSettingsPort["saveDetails"]>[0];

/** Only the owner of the active store, when the service bills it; platform staff only read. */
const assertOwner = async ({ store, isPlatformAdmin }: BillingSettingsViewer) => {
  const access = await getBillingAccess(store, isPlatformAdmin);
  if (access?.role !== "owner") throw billingSettingsErrors.ownerOnly();
};

/**
 * The billing pages' two changes (louez-billing docs/api, README §10): the billing details,
 * and Stripe Checkout for the card, which comes back to the billing settings, where it is
 * saved (lib/billing/card-return.ts).
 */
export const billingSettingsPort: BillingSettingsPort = {
  saveDetails: async (viewer, details) => {
    await assertOwner(viewer);
    const saved = await saveBillingDetails(viewer.store.id, viewer.userId, details);
    if (saved.ok) return;
    if (saved.reason === "invalid") throw billingSettingsErrors.detailsInvalid(saved.fields);
    throw saved.reason === "failed"
      ? billingSettingsErrors.failed()
      : billingSettingsErrors.unavailable();
  },
  openCardSetup: async (viewer) => {
    await assertOwner(viewer);
    const started = await startCardSetup(viewer.store.id, {
      userId: viewer.userId,
      locale: await getLocale(),
      returnUrl: `${env.NEXT_PUBLIC_APP_URL}${BILLING_SETTINGS_PATH}`,
    });
    if (started.ok) return { url: started.value.url };
    throw started.reason === "failed"
      ? billingSettingsErrors.failed()
      : billingSettingsErrors.unavailable();
  },
};
