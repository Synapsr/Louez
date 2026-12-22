import type { MemberRole } from "@louez/utils";

import type { BillingDetails } from "../../contracts/billing";

/** Who changes the billing of the active store. */
export interface BillingSettingsViewer {
  store: { id: string; role: MemberRole };
  isPlatformAdmin: boolean;
  userId: string;
}

/**
 * The billing settings' two changes, made by Louez's billing service (apps/web
 * lib/api/billing-settings-port.ts). Each is refused (`billingSettingsErrors.ownerOnly`)
 * to anyone but the owner of a store the service bills.
 */
export interface BillingSettingsPort {
  /** Puts the details on the store's platform customer; the service checks each field. */
  saveDetails: (viewer: BillingSettingsViewer, details: BillingDetails) => Promise<void>;
  /** Stripe Checkout in setup mode for the store's card, back to the billing settings. */
  openCardSetup: (viewer: BillingSettingsViewer) => Promise<{ url: string }>;
}
