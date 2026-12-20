import { aiCreditsLevel } from "@/components/dashboard/ai-credits/util.ai-credits";
import type { AiMascotState } from "@/components/dashboard/ai-mascot/ai-mascot";
import type { OpeningHoursRow } from "@/lib/utils/util.opening-hours";

/** The parts of the AI-credit balance the voice agent's status reads. */
export interface VoiceAgentBalance {
  enabled: boolean;
  /** null = unlimited allowance. */
  totalCredits: number | null;
}

/**
 * The voice mascot's mood on the agent's status card: asleep while the agent
 * is not answering, empty or tired when the balance cannot (or can barely) pay
 * for calls, at rest otherwise. Same thresholds as the credits meter beside it.
 */
export const getVoiceAgentMascotState = ({
  online,
  balance,
}: {
  online: boolean;
  balance?: VoiceAgentBalance;
}): AiMascotState => {
  if (!online) return "sleep";
  if (!balance?.enabled) return "idle";
  const level = aiCreditsLevel(balance.totalCredits);
  return level === "empty" ? "empty" : level === "low" ? "tired" : "idle";
};

/**
 * Whether any value differs from its saved counterpart. TanStack Form's
 * `isDirty` stays true once a field was touched, even when the value is put
 * back: the save bar must follow the values, not the history.
 */
// `object`, not `Record<string, unknown>`: form values are often interfaces,
// which have no index signature.
export const hasChangedValues = <T extends object>(
  values: T,
  savedValues: Partial<T> | undefined,
): boolean =>
  (Object.keys(values) as (keyof T)[]).some((key) => !Object.is(values[key], savedValues?.[key]));

/** Open days only, one line each: "lundi – vendredi 09:00 – 18:00". */
export const formatOpeningHoursLines = (rows: OpeningHoursRow[]): string[] =>
  rows.filter((row) => row.isOpen).map((row) => `${row.days} ${row.ranges.join(", ")}`);

/**
 * A phone number as typed for display ("+33 1 23 45 67 89") back to the
 * compact international form the server validates ("+33123456789").
 */
export const compactPhoneNumber = (value: string): string => value.replace(/[\s.()-]/g, "");

/** The two shapes of the voice agent page. */
export type VoicePageView = "setup" | "manage";

/**
 * Which page the owner lands on: the presentation and "choose your number"
 * until the agent has a line — the one delicate step — then the agent's own
 * page, online or not yet.
 */
export const voicePageView = ({ hasNumber }: { hasNumber: boolean }): VoicePageView =>
  hasNumber ? "manage" : "setup";
