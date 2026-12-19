/** Pure rules behind the credits page's month recap: where the credits went, and the runway. */

/** This calendar month's spend per use, in credits, as the billed ledger reads it. */
export interface AiCreditsSpendByUse {
  /** Storefront advisor conversations (text). */
  conversations: number;
  /** Voice agent calls (billed per minute). */
  calls: number;
  /** The voice agent's dedicated number (monthly rental). */
  numberRental: number;
  /** Enhanced product photos. */
  photos: number;
}

/** One part of the month's spend: the voice agent's calls and number count as one use. */
export type AiCreditsSpendUse = "conversations" | "voice" | "photos";

export interface AiCreditsSpendPart {
  use: AiCreditsSpendUse;
  credits: number;
  /** Whole percent of the month's spend; the parts always add up to 100. */
  share: number;
}

/** Fixed order: a use keeps its place (and its color) whatever the others spend. */
const SPEND_USES: AiCreditsSpendUse[] = ["conversations", "voice", "photos"];

/**
 * The month's spend split by use, in a fixed order, without the uses that
 * spent nothing. Shares are rounded by largest remainder so they add up to
 * exactly 100. Empty when nothing was spent.
 */
export const aiCreditsSpendParts = (spend: AiCreditsSpendByUse): AiCreditsSpendPart[] => {
  const credits: Record<AiCreditsSpendUse, number> = {
    conversations: spend.conversations,
    voice: spend.calls + spend.numberRental,
    photos: spend.photos,
  };
  const uses = SPEND_USES.filter((use) => credits[use] > 0);
  const total = uses.reduce((sum, use) => sum + credits[use], 0);
  if (total <= 0) return [];

  const exact = uses.map((use) => (credits[use] / total) * 100);
  const shares = exact.map(Math.floor);
  const missing = 100 - shares.reduce((sum, share) => sum + share, 0);
  exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, missing)
    .forEach(({ index }) => {
      shares[index] += 1;
    });

  return uses.map((use, index) => ({ use, credits: credits[use], share: shares[index] }));
};

/** How long the balance lasts at this month's pace, rounded down. */
export type AiCreditsRunway =
  | { unit: "lessThanDay" }
  | { unit: "days"; count: number }
  | { unit: "months"; count: number }
  | { unit: "overYear" };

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

/**
 * Splits a translated sentence around the first occurrence of `part` (the
 * formatted number it carries) and the word right after it (its unit: « 9
 * jours »), so the duration can be set apart without touching the message
 * itself. `null` when the sentence does not contain it.
 */
export const splitAroundFirst = (
  text: string,
  part: string,
): { before: string; match: string; after: string } | null => {
  const index = part ? text.indexOf(part) : -1;
  if (index < 0) return null;
  const rest = text.slice(index + part.length);
  const unit = /^[ \u00a0\u202f]\p{L}+/u.exec(rest)?.[0] ?? "";
  return {
    before: text.slice(0, index),
    match: part + unit,
    after: rest.slice(unit.length),
  };
};
