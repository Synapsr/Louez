import { notFound, redirect } from "next/navigation";

import { isDemoVerticalKey } from "@/lib/demo/verticals/types";
import { isStandaloneMode } from "@/lib/deployment";

export const instant = false;

// Keep old campaign links working without opening a store or changing the session.
export default async function DemoEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ vertical: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { vertical } = await params;
  if (isStandaloneMode() || !isDemoVerticalKey(vertical)) notFound();

  const query = new URLSearchParams({ trade: vertical });
  for (const [key, value] of Object.entries(await searchParams)) {
    if (key === "trade" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  redirect(`/demo?${query}`);
}
