import { and, eq, isNull } from "drizzle-orm";

import { db, users } from "@louez/db";

import { type FirstTouch, firstTouchRecord } from "@/lib/acquisition/first-touch";
import type { SiteRef } from "@/lib/acquisition/site-ref";
import { log } from "@/lib/evlog";

/**
 * Keeps a new account's first touch on its user row (`users.first_touch_attribution`),
 * for a later server-side ad conversion, with the site page and button it was created
 * from, for the onboarding's completion event: once, never over an earlier one. Never
 * throws: a sign-up does not fail on its attribution.
 */
export async function persistFirstTouch(
  userId: string,
  touch: FirstTouch | null,
  siteRef: SiteRef | null = null,
): Promise<void> {
  const record = {
    ...firstTouchRecord(touch),
    ...(siteRef?.ref_page ? { site_ref_page: siteRef.ref_page } : {}),
    ...(siteRef?.ref_cta ? { site_ref_cta: siteRef.ref_cta } : {}),
  };
  try {
    await db
      .update(users)
      .set({ firstTouchAttribution: record, updatedAt: new Date() })
      .where(and(eq(users.id, userId), isNull(users.firstTouchAttribution)));
  } catch (error) {
    log.warn(
      "acquisition",
      `first touch of user ${userId} not kept: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * The site page and button an account was created from (`site_ref_page`,
 * `site_ref_cta`), for the events that come later without the sign-up's request.
 * Empty when there were none, or when the row cannot be read: an event does not
 * fail on its attribution.
 */
export async function readSignupSiteRef(userId: string): Promise<Record<string, string>> {
  try {
    const row = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { firstTouchAttribution: true },
    });
    const record = row?.firstTouchAttribution;
    return {
      ...(record?.site_ref_page ? { site_ref_page: record.site_ref_page } : {}),
      ...(record?.site_ref_cta ? { site_ref_cta: record.site_ref_cta } : {}),
    };
  } catch {
    return {};
  }
}
