"use client";

import type { ElementType } from "react";

import { RotateCcwIcon, SparklesIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, SheetClose, SheetDescription, SheetTitle } from "@louez/ui";

interface AdvisorPanelHeaderProps {
  title: string;
  /** In the live Sheet, the title, description and close button are the dialog's. */
  inSheet?: boolean;
  /** Shown once the conversation has messages. */
  onRestart?: () => void;
}

/** Avatar, name, "Répond instantanément", restart and close. */
export const AdvisorPanelHeader = ({
  title,
  inSheet = false,
  onRestart,
}: AdvisorPanelHeaderProps) => {
  const t = useTranslations("storefront.advisor");
  const Title: ElementType = inSheet ? SheetTitle : "p";
  const Description: ElementType = inSheet ? SheetDescription : "p";
  const closeButton = (
    <Button variant="ghost" size="icon-lg" className="text-muted-foreground sm:size-9" />
  );

  return (
    <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10"
        >
          <SparklesIcon className="size-4 text-primary" />
        </div>
        <div className="min-w-0">
          <Title className="truncate font-heading text-base leading-tight font-semibold">
            {title}
          </Title>
          <Description className="text-xs text-muted-foreground">{t("subtitle")}</Description>
        </div>
      </div>
      <div className="flex shrink-0 items-center">
        {onRestart ? (
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-muted-foreground sm:size-9"
            onClick={onRestart}
            aria-label={t("restart")}
          >
            <RotateCcwIcon className="size-4" />
          </Button>
        ) : null}
        {inSheet ? (
          <SheetClose aria-label={t("close")} render={closeButton}>
            <XIcon className="size-5" />
          </SheetClose>
        ) : (
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-muted-foreground sm:size-9"
            aria-label={t("close")}
          >
            <XIcon className="size-5" />
          </Button>
        )}
      </div>
    </div>
  );
};
