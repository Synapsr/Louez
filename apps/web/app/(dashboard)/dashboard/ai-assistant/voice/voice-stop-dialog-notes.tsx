"use client";

import { useTranslations } from "next-intl";

interface VoiceStopDialogNotesProps {
  /** A provisioned number is rented: say the rental stops with it. */
  isProvisioned: boolean;
}

/**
 * What the two "stop the agent's line" dialogs (disable the agent, release the
 * number) share under their description: what is kept, and that the action
 * takes effect at once, outside the page's save bar.
 */
export const VoiceStopDialogNotes = ({ isProvisioned }: VoiceStopDialogNotesProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent.stopDialog");

  return (
    <div className="space-y-3">
      <div className="bg-well space-y-1 rounded-xl p-3 text-sm">
        <p className="font-semibold">{t("keptTitle")}</p>
        <p className="text-muted-foreground">
          {t("keptBody")}
          {isProvisioned && <> {t("rentalStops")}</>}
        </p>
      </div>
      <p className="text-muted-foreground text-xs">{t("immediate")}</p>
    </div>
  );
};
