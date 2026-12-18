import { notFound } from "next/navigation";

import { DEV_STATES_ENABLED } from "@/components/dashboard/shared/util.dev-states";

import { SKELETON_SCREENS } from "../skeleton-screens";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * Development only: one loading screen, alone in the dashboard's frame, as it
 * shows while its page loads. Never served in production.
 */
export default async function DevSkeletonPage({ params }: { params: Promise<{ screen: string }> }) {
  if (!DEV_STATES_ENABLED) notFound();
  const { screen } = await params;
  const entry = SKELETON_SCREENS[screen];
  if (!entry) notFound();
  return <entry.Loading />;
}
