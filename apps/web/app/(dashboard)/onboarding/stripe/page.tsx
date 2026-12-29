import { redirect } from "next/navigation";

import { eq } from "drizzle-orm";

import { db, users } from "@louez/db";

import { paymentServices } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";
import { isReeentLoueur } from "@/lib/acquisition/signup-origin";
import { serverApi } from "@/lib/api/server-api";
import { auth } from "@/lib/auth";
import { offersStripeConnect } from "@/lib/payments/offered-services";
import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { getStorefrontUrl } from "@/lib/storefront-url";

import { OnboardingPaymentClientPage } from "./payment-client-page";
import { ReeentStripeClientPage } from "./reeent-stripe-client-page";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function OnboardingPaymentPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const [user, store] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, session.user.id),
    }),
    getCurrentStore(),
  ]);
  if (!store) redirect("/onboarding");

  // reeent never publishes a store that cannot charge online, so the loueurs it
  // sends over get the Stripe-only variant instead of the mode choice. Both go on
  // to the next step of the layout's flow.
  if (await isReeentLoueur(user)) return <ReeentStripeClientPage />;

  // The country given at the first step decides what can take the store's payments.
  const processors =
    hasPermission(store.role, "manage_settings") && !store.demoVertical
      ? await serverApi().then((api) => api.paymentProcessors.list({}))
      : null;

  return (
    <OnboardingPaymentClientPage
      services={paymentServices(processors, { stripeOffered: offersStripeConnect(store) })}
      storeUrl={getStorefrontUrl(store.slug)}
      instructions={store.settings?.paymentInstructions?.text ?? ""}
    />
  );
}
