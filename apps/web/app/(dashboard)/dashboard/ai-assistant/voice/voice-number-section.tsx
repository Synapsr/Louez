"use client";

import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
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

  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: tPhone("copySuccess"), type: "success" }),
    onError: () => toastManager.add({ title: tPhone("copyError"), type: "error" }),
  });

  return (
    <div className="space-y-l corner-l edge-s p-l sm:p-xl">
      <div className="flex items-start justify-between gap-l">
        <div className="min-w-0 space-y-xxs">
          <p className="flex flex-wrap items-center gap-x-m gap-y-xs">
            <span className="text-body-xl font-heavy tabular-nums sm:text-body-xxl">
              {displayNumber}
            </span>
          </p>
          <p className="text-muted-foreground text-body-m">{tNumber("activeHint")}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          touch
          className="shrink-0"
          onClick={() => void copy(number)}
        >
          <CopyIcon data-slot="icon" />
          {tNumber("copy")}
        </Button>
      </div>
      {(rentalTariff || perMinuteTariff) && (
        <div className="flex flex-wrap gap-s">
          {rentalTariff && <VoiceTariffChip>{rentalTariff}</VoiceTariffChip>}
          {perMinuteTariff && <VoiceTariffChip>{perMinuteTariff}</VoiceTariffChip>}
        </div>
      )}
    </div>
  );
};
