"use client";

import type { ElementType } from "react";

import { RotateCcwIcon, SparklesIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, SheetClose, SheetDescription, SheetTitle } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";

interface AdvisorPanelHeaderProps {
  title: string;
  /** In the live Sheet, the title, description and close button are the dialog's. */
  inSheet?: boolean;
  /** Shown once the conversation has messages. */
  onRestart?: () => void;
  /** Outside the live Sheet, the close button shows only with somewhere to go. */
  onClose?: () => void;
}

/** Avatar, name, "Répond instantanément", restart and close. */
export const AdvisorPanelHeader = ({
  title,
  inSheet = false,
  onRestart,
  onClose,
}: AdvisorPanelHeaderProps) => {
  const t = useTranslations("storefront.advisor");
  const Title: ElementType = inSheet ? SheetTitle : "p";
  const Description: ElementType = inSheet ? SheetDescription : "p";
  const closeButton = (
    <Button variant="ghost" size="icon-lg" className="text-muted-foreground sm:size-9" />
  );

  return (
    <div className="flex items-center justify-between gap-l edge-b-s px-xl py-l">
      <div className="flex min-w-0 items-center gap-l">
        <IconTile size="md" shape="round" tone="primary">
          <SparklesIcon />
        </IconTile>
        <div className="min-w-0">
          <Title className="truncate font-display text-body-l font-heavy">{title}</Title>
          <Description className="text-body-s text-muted-foreground">{t("subtitle")}</Description>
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
        ) : onClose ? (
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-muted-foreground sm:size-9"
            aria-label={t("close")}
            onClick={onClose}
          >
            <XIcon className="size-5" />
          </Button>
        ) : null}
      </div>
    </div>
  );
};
