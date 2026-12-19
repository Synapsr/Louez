"use client";

import { ArrowRight, MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { LogoIcon } from "@louez/ui";
import { HelpLineIcon, MenuLineIcon } from "@louez/ui/icons";

/** A question and Louez's reply above the route to support on this device. */
export const V3WelcomeHelp = () => {
  const t = useTranslations("dashboard");
  return (
    <span className="flex w-60 max-w-full flex-col gap-m pb-s text-body-m font-heavy text-foreground">
      <span className="flex items-center gap-m self-end corner-xl corner-br-s bg-primary px-xl py-l text-primary-foreground shadow-key">
        <span className="flex flex-col items-end gap-s">
          <span className="h-1 w-20 corner-full bg-current/45" />
          <span className="h-1 w-12 corner-full bg-current/45" />
        </span>
        <span className="text-body-xl leading-none">?</span>
      </span>
      <span className="-mt-5 flex items-center gap-m self-start">
        <span className="grid size-9 place-items-center corner-full bg-card shadow-key">
          <LogoIcon size={22} />
        </span>
        <span className="flex items-center gap-xs corner-xl corner-bl-s bg-card px-l py-l shadow-key">
          <span className="size-2 corner-full bg-foreground/30" />
          <span className="size-2 corner-full bg-foreground/55" />
          <span className="size-2 corner-full bg-foreground/80" />
        </span>
      </span>
      <span className="relative mt-s flex max-w-full items-center gap-m self-center corner-l bg-card px-l py-m shadow-raised">
        <MenuLineIcon className="size-4 shrink-0 md:hidden" />
        <span className="truncate md:hidden">{t("navigation.menu")}</span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground md:hidden" />
        <HelpLineIcon className="size-5 shrink-0" />
        <span className="truncate">{t("sidebar.help")}</span>
        <MousePointer2 className="absolute -bottom-3 -right-2 size-7 fill-foreground text-card drop-shadow-sm" />
      </span>
    </span>
  );
};
