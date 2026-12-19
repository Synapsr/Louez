"use client";

import { useTranslations } from "next-intl";

import { AdvisorAssistantAvatar } from "./advisor-assistant-avatar";

/** Three dots and "Le conseiller écrit", up until the first sentence of a reply. */
export const AdvisorTypingIndicator = () => {
  const t = useTranslations("storefront.advisor");

  return (
    <div className="flex items-start">
      <AdvisorAssistantAvatar />
      <span className="flex items-center gap-m pt-xs">
        <span className="flex gap-s" aria-hidden="true">
          <span className="size-1.5 animate-bounce corner-full bg-primary/40 [animation-delay:0ms]" />
          <span className="size-1.5 animate-bounce corner-full bg-primary/40 [animation-delay:150ms]" />
          <span className="size-1.5 animate-bounce corner-full bg-primary/40 [animation-delay:300ms]" />
        </span>
        <span className="text-body-s text-muted-foreground">{t("typing")}</span>
      </span>
    </div>
  );
};
