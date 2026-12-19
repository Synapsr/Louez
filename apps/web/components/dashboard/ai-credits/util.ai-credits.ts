/** Display rules shared by every surface that shows the AI-credit balance. */

/** Total balance under which the UI switches to its low-credit state. */
export const LOW_BALANCE_CREDITS = 5;

/** Credits with at most one decimal, in the reader's locale ("0,7" in French). */
export const formatCredits = (credits: number, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(credits);

/** Billed call time, rounded up to the started minute (how it is charged). */
export const secondsToMinutes = (seconds: number): number =>
  seconds > 0 ? Math.ceil(seconds / 60) : 0;

/** Where the balance stands: what every credit surface colors itself by. */
export type AiCreditsLevel = "unlimited" | "ok" | "low" | "empty";

/** `null` = the plan's monthly allowance is unlimited. */
export const aiCreditsLevel = (totalCredits: number | null): AiCreditsLevel => {
  if (totalCredits === null) return "unlimited";
  if (totalCredits <= 0) return "empty";
  return totalCredits < LOW_BALANCE_CREDITS ? "low" : "ok";
};

/**
 * How many units of one usage the balance still pays for (conversations,
 * photos, call minutes), or null when that usage is not billed per unit.
 * Rounded down: a started photo or minute must be fully covered.
 */
export const creditsEquivalent = (totalCredits: number, creditsPerUnit: number): number | null => {
  if (creditsPerUnit <= 0) return null;
  // The epsilon keeps 6 / 0.2 from landing on 29.999….
  return Math.max(0, Math.floor(totalCredits / creditsPerUnit + 1e-9));
};

/** The part of the balance endpoint the alerts read. */
export interface AiCreditsBalanceRead {
  enabled: boolean;
  totalCredits: number | null;
  hasUsedCredits: boolean;
}

/**
 * The alert relayed outside the credits page (bell, sidebar dot, tab bar
 * dot): only for a merchant who has already spent credits, so a newcomer's
 * empty wallet is never presented as a problem.
 */
export const aiCreditsAlert = (
  balance: AiCreditsBalanceRead | undefined,
): "low" | "empty" | null => {
  if (!balance?.enabled || !balance.hasUsedCredits) return null;
  const level = aiCreditsLevel(balance.totalCredits);
  return level === "low" || level === "empty" ? level : null;
};
