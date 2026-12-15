import type { AiAdvisorLauncherStyle, AiAdvisorMode, AiAdvisorSettings } from "@louez/types";

/** The advisor settings as the form edits them (optional texts as ""). */
export interface AdvisorFormValues {
  enabled: boolean;
  mode: AiAdvisorMode;
  storeContext: string;
  welcomeMessage: string;
  displayName: string;
  launcherStyle: AiAdvisorLauncherStyle;
}

export const toAdvisorFormValues = (settings: AiAdvisorSettings): AdvisorFormValues => ({
  enabled: settings.enabled,
  mode: settings.mode,
  storeContext: settings.storeContext,
  welcomeMessage: settings.welcomeMessage || "",
  displayName: settings.displayName || "",
  launcherStyle: settings.launcherStyle ?? "label",
});

/**
 * What the storefront shows right now, read against the form:
 * - `live`: saved on, and still on in the form;
 * - `pending`: switched on in the form, not saved yet (nothing on the storefront);
 * - `paused`: switched off (the settings stay).
 */
export type AdvisorStatus = "live" | "pending" | "paused";

export const resolveAdvisorStatus = ({
  enabled,
  savedEnabled,
}: {
  enabled: boolean;
  savedEnabled: boolean;
}): AdvisorStatus => {
  if (!enabled) return "paused";
  return savedEnabled ? "live" : "pending";
};
