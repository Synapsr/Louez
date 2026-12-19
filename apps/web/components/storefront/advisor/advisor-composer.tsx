"use client";

import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";

import { AdvisorInput } from "./advisor-input";

interface AdvisorComposerProps {
  errorMessage: string | null;
  onSend: (text: string) => void;
  isLoading: boolean;
}

/** Foot of the floating panel: the error, the field and the AI disclaimer. */
export const AdvisorComposer = ({ errorMessage, onSend, isLoading }: AdvisorComposerProps) => {
  const t = useTranslations("storefront.advisor");

  return (
    <div className="flex flex-col gap-m edge-t-s px-l pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(2))]">
      {errorMessage ? (
        <Alert variant="error">
          <AlertCircleIcon />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <AdvisorInput onSend={onSend} isLoading={isLoading} className="mx-zero" />
      <p className="text-center text-body-s text-muted-foreground">{t("disclaimer")}</p>
    </div>
  );
};
