"use client";

import { useTranslations } from "next-intl";
import { PhoneForwarded } from "lucide-react";

import { Button, toastManager } from "@louez/ui";
import { CopyIcon } from "@louez/ui/icons";

import { VoiceTariffChip } from "./voice-tariff-chip";
import { SettingsSection } from "@/components/dashboard/settings-section";

interface VoiceNumberDetailsProps {
  /** E.164, what gets copied (pastes as-is in a carrier's forwarding settings). */
  number: string;
  /** The same number formatted for reading. */
  displayNumber: string;
  /** "20 crédits IA / mois, débités automatiquement", only for a rented number. */
  rentalTariff: string | null;
  /** "3 crédits / minute d'appel", null when calls are not metered. */
  perMinuteTariff: string | null;
}

/**
 * The agent's line once it has one: the number to give out (copyable), what it
 * costs, and how to forward the store's usual number to it — set apart, since
 * forwarding is the step that makes calls actually reach the agent.
 */
export const VoiceNumberDetails = ({
  number,
  displayNumber,
  rentalTariff,
  perMinuteTariff,
}: VoiceNumberDetailsProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const tNumber = useTranslations("dashboard.settings.aiVoiceAgent.number");
  const tIntro = useTranslations("dashboard.aiAssistant.intro.voice");
  const tPhone = useTranslations("dashboard.phoneContact");

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(number);
      toastManager.add({ title: tPhone("copySuccess"), type: "success" });
    } catch {
      toastManager.add({ title: tPhone("copyError"), type: "error" });
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-xl border p-3 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xl leading-tight font-bold tracking-tight tabular-nums sm:text-2xl">
                {displayNumber}
              </span>
            </p>
            <p className="text-muted-foreground text-sm">{tNumber("activeHint")}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 max-sm:h-11"
            onClick={copyNumber}
          >
            <CopyIcon data-slot="icon" />
            {tNumber("copy")}
          </Button>
        </div>
        {(rentalTariff || perMinuteTariff) && (
          <div className="flex flex-wrap gap-1.5">
            {rentalTariff && <VoiceTariffChip>{rentalTariff}</VoiceTariffChip>}
            {perMinuteTariff && <VoiceTariffChip>{perMinuteTariff}</VoiceTariffChip>}
          </div>
        )}
      </div>

      <div className="bg-accent/60 flex items-start gap-3 rounded-xl p-3 text-sm sm:p-4">
        <PhoneForwarded className="text-primary-ink mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="text-primary-ink font-semibold">{tIntro("steps.forward.title")}</p>
          <p className="text-foreground/80">{t("forwardBody", { number: displayNumber })}</p>
        </div>
      </div>
    </div>
  );
};

/** The number on the management page: its own section, titled like the setup's choice. */
export const VoiceNumberSection = (props: VoiceNumberDetailsProps) => {
  const tNumber = useTranslations("dashboard.settings.aiVoiceAgent.number");

  return (
    <SettingsSection title={tNumber("title")}>
      <div>
        <VoiceNumberDetails {...props} />
      </div>
    </SettingsSection>
  );
};
