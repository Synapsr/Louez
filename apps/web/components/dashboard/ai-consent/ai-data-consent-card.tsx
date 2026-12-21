"use client";

import { useTranslations } from "next-intl";

import type { AiDataFeature } from "@louez/api/contracts/ai-data-consent";
import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { useAiDataConsent } from "./ai-data-consent-provider";
import { AiDataConsentText } from "./ai-data-consent-text";
import { AI_DATA_FEATURE_KEYS } from "./util.ai-data-consent";

/**
 * The question in place of a chat that would send what the user writes to an
 * AI provider: the chat shows once they agree. « Not now » leaves it off; the
 * question comes back at the next visit, and the Menu holds the choice too.
 */
export const AiDataConsentCard = ({
  feature,
  onDecline,
  className,
}: {
  feature: AiDataFeature;
  onDecline: () => void;
  className?: string;
}) => {
  const t = useTranslations("dashboard.aiDataConsent");
  const { features, decide, saving } = useAiDataConsent();
  const provider = features[feature]?.provider;
  if (!provider) return null;

  return (
    <section
      aria-labelledby={`ai-data-consent-${feature}`}
      className={cn("m-auto w-full max-w-md space-y-l text-body-m", className)}
    >
      <h3 id={`ai-data-consent-${feature}`} className="text-body-l font-heavy">
        {t(`${AI_DATA_FEATURE_KEYS[feature]}.title`)}
      </h3>
      <div className="text-muted-foreground space-y-m">
        <AiDataConsentText feature={feature} provider={provider} />
      </div>
      <div className="flex flex-wrap justify-end gap-m">
        <Button variant="outline" onClick={onDecline} disabled={saving}>
          {t("notNow")}
        </Button>
        <Button isPending={saving} onClick={() => void decide(feature, true)}>
          {t("agree")}
        </Button>
      </div>
    </section>
  );
};
