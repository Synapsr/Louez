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
    <div className="space-y-l">
      <div className="bg-muted space-y-xs corner-l p-l text-body-m">
        <p className="font-heavy">{t("keptTitle")}</p>
        <p className="text-muted-foreground">
          {t("keptBody")}
          {isProvisioned && <> {t("rentalStops")}</>}
        </p>
      </div>
      <p className="text-muted-foreground text-body-s">{t("immediate")}</p>
    </div>
  );
};
