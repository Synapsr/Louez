/** Pure rules behind the credits page's month recap: its lead, runway and suggestions. */

import { aiCreditsLevel } from "./util.ai-credits";

/** This calendar month's spend, as the recap reads it. */
export interface AiCreditsMonthSummary {
  conversations: number;
  /** Of those conversations, the ones that ended in a reservation. */
  convertedConversations: number;
  calls: number;
  images: number;
  credits: number;
}

export type AiCreditsRecapUse = "conversations" | "calls" | "images";

/**
 * What the lead sentence says: nothing spent, credits spent on nothing the
 * recap counts (a number's rental), or the uses it paid for, in this order.
 */
export type AiCreditsRecapLead =
  | { kind: "quiet" }
  | { kind: "creditsOnly" }
  | { kind: "uses"; uses: AiCreditsRecapUse[] };

export const aiCreditsRecapLead = (summary: AiCreditsMonthSummary): AiCreditsRecapLead => {
  const uses = (["conversations", "calls", "images"] as const).filter((use) => summary[use] > 0);
  if (uses.length > 0) return { kind: "uses", uses };
  return summary.credits > 0 ? { kind: "creditsOnly" } : { kind: "quiet" };
};

/** How long the balance lasts at this month's pace, rounded down. */
export type AiCreditsRunway =
  | { unit: "lessThanDay" }
  | { unit: "days"; count: number }
  | { unit: "months"; count: number }
  | { unit: "overYear" };

/** Under this many days, a runway counts as short, whatever the balance. */
export const SHORT_RUNWAY_DAYS = 7;

/**
 * Balance ÷ average spend per day elapsed this month (today included). Null
 * when there is nothing to project: an unlimited or used-up balance, or no
 * spend yet this month. Days up to two months, then months, then "over a year".
 */
export const aiCreditsRunway = ({
  balance,
  spentThisMonth,
  now,
}: {
  balance: number | null;
  spentThisMonth: number;
  now: Date;
}): AiCreditsRunway | null => {
  if (balance === null || balance <= 0 || spentThisMonth <= 0) return null;
  const days = balance / (spentThisMonth / now.getDate());
  if (days < 1) return { unit: "lessThanDay" };
  if (days < 60) return { unit: "days", count: Math.floor(days) };
  if (days < 365) return { unit: "months", count: Math.floor(days / 30) };
  return { unit: "overYear" };
};

export type AiCreditsSuggestion = "recharge" | "autoTopup" | "advisor" | "photos" | "voice";

export const MAX_RECAP_SUGGESTIONS = 2;

/**
 * At most two next steps, from the shop's real state. A balance that runs out
 * (low, used up, or a short runway) asks for money first: automatic recharge
 * when it is off, a recharge when nothing is left. Only a comfortable balance
 * suggests a use the shop does not make yet: the advisor, a product photo,
 * then the voice agent.
 */
export const aiCreditsSuggestions = ({
  balance,
  runway,
  canTopup,
  autoTopupEnabled,
  advisorEnabled,
  voiceEnabled,
  imagesThisMonth,
}: {
  balance: number | null;
  runway: AiCreditsRunway | null;
  canTopup: boolean;
  autoTopupEnabled: boolean;
  advisorEnabled: boolean;
  voiceEnabled: boolean;
  imagesThisMonth: number;
}): AiCreditsSuggestion[] => {
  const level = aiCreditsLevel(balance);
  const shortRunway =
    runway !== null &&
    (runway.unit === "lessThanDay" || (runway.unit === "days" && runway.count < SHORT_RUNWAY_DAYS));

  if (level === "empty") {
    if (!canTopup) return [];
    return autoTopupEnabled ? ["recharge"] : ["recharge", "autoTopup"];
  }
  if (level === "low") {
    // With automatic recharge on, a low balance refills itself.
    return canTopup && !autoTopupEnabled ? ["autoTopup", "recharge"] : [];
  }

  const suggestions: AiCreditsSuggestion[] = [];
  if (shortRunway && canTopup && !autoTopupEnabled) suggestions.push("autoTopup");
  if (!advisorEnabled) suggestions.push("advisor");
  if (imagesThisMonth === 0) suggestions.push("photos");
  if (!voiceEnabled) suggestions.push("voice");
  return suggestions.slice(0, MAX_RECAP_SUGGESTIONS);
};
