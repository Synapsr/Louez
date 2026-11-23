"use client";

import { useTranslations } from "next-intl";

import { AdvisorAssistantAvatar } from "./advisor-assistant-avatar";

/** Three dots and "Le conseiller écrit", up until the first sentence of a reply. */
export const AdvisorTypingIndicator = () => {
  const t = useTranslations("storefront.advisor");

  return (
    <div className="flex items-start">
      <AdvisorAssistantAvatar />
      <span className="flex items-center gap-2 pt-1">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-1.5 animate-bounce rounded-full bg-primary/40 [animation-delay:0ms]" />
          <span className="size-1.5 animate-bounce rounded-full bg-primary/40 [animation-delay:150ms]" />
          <span className="size-1.5 animate-bounce rounded-full bg-primary/40 [animation-delay:300ms]" />
        </span>
        <span className="text-xs text-muted-foreground">{t("typing")}</span>
      </span>
    </div>
  );
};
