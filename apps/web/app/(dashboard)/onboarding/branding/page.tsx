import { redirect } from "next/navigation";

import { getCurrentStore, getCurrentUserId } from "@/lib/store-context";

import { brandingDraftKey } from "../_lib/util.step-draft";
import { BrandingClientPage } from "./branding-client-page";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function OnboardingBrandingPage() {
  const [userId, store] = await Promise.all([getCurrentUserId(), getCurrentStore()]);
  if (!userId) {
    redirect("/login");
  }
  // The look belongs to a store: the store step creates it first.
  if (!store) {
    redirect("/onboarding");
  }

  return (
    <BrandingClientPage
      storeId={store.id}
      storeSlug={store.slug}
      draftKey={brandingDraftKey(userId, store.id)}
    />
  );
}
