"use client";

import { useTranslations } from "next-intl";

import type { AiDataFeature, AiDataProvider } from "@louez/api/contracts/ai-data-consent";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
} from "@louez/ui";

import { AiDataConsentText } from "./ai-data-consent-text";
import { AI_DATA_FEATURE_KEYS } from "./util.ai-data-consent";

/** The question before an action sends data to an AI provider: answered, never dismissed. */
export const AiDataConsentDialog = ({
  feature,
  provider,
  pending,
  onAgree,
  onDecline,
}: {
  feature: AiDataFeature;
  provider: AiDataProvider;
  pending: boolean;
  onAgree: () => void;
  onDecline: () => void;
}) => {
  const t = useTranslations("dashboard.aiDataConsent");
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onDecline();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`${AI_DATA_FEATURE_KEYS[feature]}.title`)}</AlertDialogTitle>
          <AlertDialogDescription className="space-y-m" render={<div />}>
            <AiDataConsentText feature={feature} provider={provider} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onDecline} disabled={pending}>
            {t("notNow")}
          </Button>
          <Button isPending={pending} onClick={onAgree}>
            {t("agree")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
};
