import { eq } from "drizzle-orm";

import { dashboardPath } from "@louez/api/platform/links";
import type {
  ApiEffectPayloads,
  ApiEffectSenders,
  EffectSendContext,
} from "@louez/api/platform/effects";
import { db, stores, users } from "@louez/db";
import { isEmailConfigured } from "@louez/email";

import { NO_EMAIL } from "@/lib/api/effect-outcomes";
import { withEffectSignal } from "@/lib/api/effect-signal";
import { apiUrls } from "@/lib/api/urls";
import { getLocaleFromCountry } from "@/lib/email/i18n";
import { isEmailDelivered, sendStripeAccountMigratedEmail } from "@/lib/email/send";

// The sender of the owner's e-mail once the store moved to a Stripe account of its own
// (packages/api services/stripe-connect.ts `completeConnectAccountMigration`). It reads
// the owner when it goes out, throws when nothing went out (the row is retried) and
// answers `skipped` when there is no one to send to. A demo store's row is never sent
// (lib/demo/outbox-policy.ts).

type Payload = ApiEffectPayloads["store.stripeAccountMigratedEmail"];

/** The store's owner, who gets the e-mail, in the store's country's language. */
async function readRecipient(storeId: string) {
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, storeId),
    columns: { name: true, userId: true, email: true, settings: true, theme: true },
  });
  if (!store) return null;
  const owner = await db.query.users.findFirst({
    where: eq(users.id, store.userId),
    columns: { email: true },
  });
  return {
    to: owner?.email ?? store.email,
    storeName: store.name,
    country: store.settings?.country ?? null,
    primaryColor: store.theme?.primaryColor ?? undefined,
  };
}

/** What the sender calls. A test replaces them, so nothing leaves the machine. */
export interface StripeAccountMigrationEffectDeps {
  isEmailConfigured: typeof isEmailConfigured;
  isEmailDelivered: typeof isEmailDelivered;
  readRecipient: typeof readRecipient;
  sendStripeAccountMigratedEmail: typeof sendStripeAccountMigratedEmail;
}

const defaultDeps: StripeAccountMigrationEffectDeps = {
  isEmailConfigured,
  isEmailDelivered,
  readRecipient,
  sendStripeAccountMigratedEmail,
};

export function createStripeAccountMigrationEffectSenders(
  overrides: Partial<StripeAccountMigrationEffectDeps> = {},
): Pick<ApiEffectSenders, "store.stripeAccountMigratedEmail"> {
  const deps: StripeAccountMigrationEffectDeps = { ...defaultDeps, ...overrides };

  return {
    "store.stripeAccountMigratedEmail": (payload: Payload, context: EffectSendContext) =>
      withEffectSignal(context, async () => {
        // A run after a lost outcome finds the e-mail it sent (its log row has this id).
        if (await deps.isEmailDelivered(context.effectId)) return;
        const recipient = await deps.readRecipient(context.row.storeId);
        if (!recipient) return { skipped: "store_gone" };
        if (!recipient.to) return { skipped: "no_address" };
        if (!deps.isEmailConfigured()) return NO_EMAIL;

        await context.assertClaim();
        await deps.sendStripeAccountMigratedEmail({
          id: context.effectId,
          to: recipient.to,
          storeId: context.row.storeId,
          storeName: recipient.storeName,
          primaryColor: recipient.primaryColor,
          payoutsEnabled: payload.payoutsEnabled,
          ctaUrl: apiUrls.dashboard(
            dashboardPath({ id: context.row.storeId }, "/dashboard/settings/payments"),
          ),
          locale: getLocaleFromCountry(recipient.country),
        });
      }),
  };
}
