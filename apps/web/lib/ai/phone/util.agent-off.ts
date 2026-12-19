import type { AiPhoneSettings } from "@louez/types";

/**
 * The voice agent's settings once its number is gone (released by the owner,
 * or at the end of an unpaid rental's grace): switched off, the rest kept.
 * Without a number nothing answers, so the dashboard must not say it is on.
 * `null` when there is nothing to change (no settings, or already off).
 */
export const agentSettingsWithoutNumber = (
  settings: AiPhoneSettings | null | undefined,
): AiPhoneSettings | null =>
  settings && settings.enabled !== false ? { ...settings, enabled: false } : null;
