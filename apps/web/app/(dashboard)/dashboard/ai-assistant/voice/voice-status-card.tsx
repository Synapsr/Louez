"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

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
  /** The on/off switch (owned by the form), shown with its visible label. */
  control: ReactNode;
  /** Framed while the agent is not online yet: switching it on is what is left to do. */
  emphasis?: boolean;
  /** The agent's line (number, tariffs, forwarding), shown in the same block. */
  line?: ReactNode;
}

/**
 * "Is it answering?": the voice mascot, the agent's state and number, the
 * switch that turns it on or off, its line, and the balance its calls are
 * paid from. The first block of the agent's page.
 */
export const VoiceStatusCard = ({
  online,
  displayNumber,
  control,
  emphasis = false,
  line,
}: VoiceStatusCardProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const { data: balance } = useQuery(aiCreditsQueries.balance());

  return (
    <SettingsSection className={cn(emphasis && "ring-primary/45 ring-2")}>
      <div className="flex flex-wrap items-center gap-x-l gap-y-l sm:flex-nowrap sm:gap-x-xl">
        <AiMascot
          role="voice"
          state={getVoiceAgentMascotState({ online, balance })}
          size={44}
        />
        <div className="min-w-0 flex-1 space-y-xxs">
          <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
            <h3 className="text-body-l font-heavy">
              {online ? t("status.online") : t("status.offline")}
            </h3>
            {online && <Badge variant="success">{t("number.active")}</Badge>}
          </div>
          <p className="text-muted-foreground text-body-m">
            {online ? t("status.answers", { number: displayNumber }) : t("enabledDescription")}
          </p>
        </div>
        {/* The switch's name stays readable beside it; on a phone it takes
            its own line, under a hairline, so the status text keeps the width. */}
        <label className={cn(
          "flex shrink-0 items-center justify-between gap-l",
          "cursor-pointer",
          "max-sm:min-h-11 max-sm:w-full max-sm:edge-t-s max-sm:pt-l",
        )}>
          <span className="text-body-m font-medium">{t("enabled")}</span>
          {control}
        </label>
      </div>
      {line}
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
