"use client";

import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { CopyIcon } from "@louez/ui/icons";

import { VoiceTariffChip } from "./voice-tariff-chip";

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
 * The agent's line once it has one: the number to give out (copyable) and what
 * it costs.
 */
export const VoiceNumberDetails = ({
  number,
  displayNumber,
  rentalTariff,
  perMinuteTariff,
}: VoiceNumberDetailsProps) => {
  const tNumber = useTranslations("dashboard.settings.aiVoiceAgent.number");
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
  );
};
