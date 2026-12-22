import type { ApiPorts } from "@louez/api/platform/ports";

import {
  sanitizeStripeNextPath,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "@/app/(dashboard)/dashboard/settings/payments/stripe-return";
import { env } from "@/env";
import { stripeKeyMode } from "@/lib/stripe/client";

/** Where Stripe's pages come back in the dashboard, and the mode of the instance's key. */
export const stripeAccountPort: NonNullable<ApiPorts["stripeAccount"]> = {
  onboardingReturnUrls: ({ next, nativeApp }) =>
    stripeReturnUrls(sanitizeStripeNextPath(next), { nativeApp }),
  migrationReturnUrls: ({ storeId, accountId, nativeApp }) =>
    stripeMigrationReturnUrls({ storeId, accountId }, { nativeApp }),
  livemode: () => stripeKeyMode(env.STRIPE_SECRET_KEY ?? "") === "live",
};
