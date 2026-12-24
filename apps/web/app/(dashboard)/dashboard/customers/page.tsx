import { getCurrentStore } from "@/lib/store-context";
import { redirect } from "next/navigation";

import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { getStoreLimits } from "@/lib/plan-limits";
import { CustomersPageContent } from "./customers-page-content";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function CustomersPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const limits = await getStoreLimits(store.id);

  return (
    <CustomersPageContent
      limits={limits.customers}
      initialTotalCount={limits.customers.current}
      timezone={resolveStoreTimezone(store.settings?.timezone)}
    />
  );
}
