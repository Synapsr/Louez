import { notFound } from "next/navigation";

import { DEV_STATES_ENABLED } from "@/components/dashboard/shared/util.dev-states";

import { UpsellGallery } from "./upsell-gallery";

/**
 * Development only: every plan upsell of the dashboard in one page, with the
 * dashboard's theme, so each can be seen without putting a store at a limit
 * (`#blur`, `#advisor`, …). Never served in production.
 */
export default function DevUpsellsPage() {
  if (!DEV_STATES_ENABLED) notFound();
  return <UpsellGallery />;
}
