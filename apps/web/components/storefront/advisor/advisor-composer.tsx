"use client";

import { useTranslations } from "next-intl";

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
    <div className="flex flex-col gap-2 border-t px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(2))]">
      {errorMessage ? (
        <p role="alert" className="rounded-lg bg-destructive/8 px-3 py-2 text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}
      <AdvisorInput onSend={onSend} isLoading={isLoading} className="mx-0" />
      <p className="text-center text-xs text-muted-foreground">{t("disclaimer")}</p>
    </div>
  );
};
