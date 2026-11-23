"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import { getVoiceAgentMascotState } from "./util.voice-agent";
import { AiCreditsMeter } from "@/components/dashboard/ai-credits/ai-credits-meter";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

interface VoiceStatusCardProps {
  /** Saved as enabled with a number bound: calls are being answered. */
  online: boolean;
  /** The agent's number, formatted for reading. */
  displayNumber: string;
  /** The on/off switch (owned by the form). */
  control: ReactNode;
}

/**
 * The first question on the page, "is it answering?": the voice mascot, the
 * agent's state and number, the switch that turns it off, and the balance its
 * calls are paid from.
 */
export const VoiceStatusCard = ({ online, displayNumber, control }: VoiceStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const { data: balance } = useQuery(aiCreditsQueries.balance());

  return (
    <SettingsSection>
      <div className="flex items-center gap-3 sm:gap-4">
        <AiMascot
          role="voice"
          state={getVoiceAgentMascotState({ online, balance })}
          size={44}
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-base leading-snug font-semibold">
              {online ? t("status.online") : t("status.offline")}
            </h3>
            {online && <Badge variant="success">{t("number.active")}</Badge>}
          </div>
          <p className="text-muted-foreground text-sm">
            {online ? t("status.answers", { number: displayNumber }) : t("enabledDescription")}
          </p>
        </div>
        <div className="shrink-0">{control}</div>
      </div>
      {/* Only where calls are metered (the meter hides itself otherwise, and
          an empty row would still draw its hairline). */}
      {balance?.enabled && (
        <div>
          <AiCreditsMeter usage="voice" />
        </div>
      )}
    </SettingsSection>
  );
};
