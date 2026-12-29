import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { eq } from "drizzle-orm";

import { instanceStoreRegions } from "@louez/api/services/store-regions";
import { db, users } from "@louez/db";

import { auth } from "@/lib/auth";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { isOnboardingReplay } from "@/lib/onboarding/onboarding-replay";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { getCurrentStore, getUserStores } from "@/lib/store-context";
import { getCountryByCode } from "@louez/utils/countries";
import { ONBOARDING_FALLBACK_COUNTRY } from "@/lib/utils/util.browser-country-detection";
import { detectCountryFromRequestHeaders } from "@/lib/utils/util.request-country-detection";

import { StoreOnboardingClientPage } from "./store-onboarding-client-page";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function OnboardingStorePage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const { new: newStore } = await searchParams;
  const isCreatingNewStore = newStore === "true";

  const [user, currentStore, isPlatformAdmin, requestHeaders, replay] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, session.user.id),
    }),
    getCurrentStore(),
    isCurrentUserPlatformAdmin(),
    headers(),
    isOnboardingReplay(),
  ]);

  // A completed active store is not an onboarding draft. This also closes the
  // profile -> /onboarding loop for legacy users whose store was already ready.
  if (!isCreatingNewStore && !replay && currentStore?.onboardingCompleted) {
    redirect("/dashboard");
  }

  // Platform admins act on behalf of stores: their own user profile must never
  // become a prerequisite for inspecting or completing somebody else's draft.
  if (!user?.profileCompletedAt && !isPlatformAdmin) {
    redirect("/onboarding/profile");
  }

  const stores = isPlatformAdmin ? await getUserStores() : [];
  const currentStoreId = currentStore?.id ?? stores[0]?.id ?? null;
  const savedCountry = isCreatingNewStore
    ? null
    : (getCountryByCode(currentStore?.settings?.country ?? "")?.code ?? null);
  const regions = instanceStoreRegions();
  const requestCountry =
    detectCountryFromRequestHeaders(requestHeaders, regions.countries)?.country ?? null;
  const initialCountry = savedCountry ?? requestCountry ?? ONBOARDING_FALLBACK_COUNTRY;

  return (
    <StoreOnboardingClientPage
      stores={stores}
      currentStoreId={isPlatformAdmin ? currentStoreId : null}
      editingStoreId={isCreatingNewStore ? null : (currentStore?.id ?? null)}
      regions={regions}
      initialCountry={initialCountry}
      requestCountry={requestCountry}
      shouldDetectCountry={!savedCountry}
      accountEmail={session.user.email}
      mcpEndpoint={getMcpEndpoint()}
    />
  );
}
