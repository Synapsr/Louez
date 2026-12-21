import Script from "next/script";

import { env } from "@/env";
import { isBillingEnabled } from "@/lib/billing/mode";
import { isNativeAppRequest } from "@/lib/native/app-context.server";
import { referralCookieDomain } from "@/lib/referral/link";

/**
 * The Klibon affiliate tag (lib/acquisition/klibon.ts), on the sign-in, onboarding and
 * dashboard pages only: storefronts belong to the stores, and their visitors are not
 * Louez's prospects. Louez Cloud only, once KLIBON_PROGRAM_ID is set. The cookie domain
 * is the one the store referral cookie uses (`.louez.io`), so the code an affiliate's
 * link left on louez.io is read on app.louez.io. Never in the Louez app: its
 * WebViews never hold that cookie, and the stores ask apps to declare every
 * third-party tracker.
 */
export const KlibonTag = async () => {
  const programId = env.KLIBON_PROGRAM_ID;
  if (!programId || !isBillingEnabled() || (await isNativeAppRequest())) return null;

  return (
    <Script
      async
      src={`https://go.klibon.com/klibon.js?p=${programId}`}
      data-cookie-domain={referralCookieDomain()}
    />
  );
};
