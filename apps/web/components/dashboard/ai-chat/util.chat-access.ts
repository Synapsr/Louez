/**
 * Whether the store may use the dashboard copilot, read the way the chat's
 * API reads it (`resolveChatLimits`, lib/ai/rate-limit.ts): an instance that
 * does not bill its stores lets every store chat; with billing, only the
 * plans that have chat limits do. Pure, for the browser: the header and the
 * modal know the plan's slug, not the limits.
 */

/** The plans with chat limits (`LIMITS_BY_PLAN` in lib/ai/rate-limit.ts), lowest first. */
export const CHAT_PLANS = ["pro", "ultra"] as const;

export interface ChatAccess {
  /** The API answers this store's messages (else `upgrade_required`). */
  available: boolean;
  /** A plan with more of the chat exists above this one. */
  canUpgrade: boolean;
}

export function chatAccessOf({
  planSlug,
  billingEnabled,
}: {
  planSlug: string;
  billingEnabled: boolean;
}): ChatAccess {
  if (!billingEnabled) return { available: true, canUpgrade: false };
  const rank = (CHAT_PLANS as readonly string[]).indexOf(planSlug);
  return { available: rank >= 0, canUpgrade: rank < CHAT_PLANS.length - 1 };
}
