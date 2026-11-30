"use client";

import type { ComponentType } from "react";

import { Check, ChevronRight, MapPin, QrCode, Send } from "lucide-react";
import { useTranslations } from "next-intl";

import type { VisibilityStep, VisibilityStepKey } from "@louez/api/contracts/visibility";
import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

const STEP_ICONS: Record<VisibilityStepKey, ComponentType<{ className?: string }>> = {
  share_contacts: Send,
  qr_poster: QrCode,
  google_business: MapPin,
};

interface VisibilityStepRowProps {
  step: VisibilityStep;
  index: number;
  /** The steps read as one path: a rule links each tile to the next. */
  isFirst: boolean;
  isLast: boolean;
  onOpen: () => void;
}

/** One step of the guide: what it is, why, and its status or the button that opens its tool. */
export const VisibilityStepRow = ({
  step,
  index,
  isFirst,
  isLast,
  onOpen,
}: VisibilityStepRowProps) => {
  const t = useTranslations("dashboard.visibility");
  const Icon = STEP_ICONS[step.key];
  const decided = step.status !== "todo";

  return (
    <div className="relative flex items-start gap-3 px-4 py-3.5 sm:items-center sm:gap-4 sm:px-5">
      {/* The path between the tiles: from this tile's centre to the next. */}
      <span
        aria-hidden
        className={cn(
          "bg-border absolute left-[calc(1rem+1.25rem-0.5px)] w-px sm:left-[calc(1.25rem+1.25rem-0.5px)]",
          isFirst ? "top-[2.125rem] sm:top-1/2" : "top-0",
          isLast ? "bottom-[calc(100%-2.125rem)] sm:bottom-1/2" : "bottom-0",
          isFirst && isLast && "hidden",
        )}
      />
      <span
        className={cn(
          // Opaque tints, so the path stops at the tile.
          "relative flex size-10 shrink-0 items-center justify-center rounded-xl ring-4 ring-card",
          step.status === "done"
            ? "bg-badge-success-background text-badge-success-foreground"
            : step.status === "skipped"
              ? "bg-muted text-muted-foreground/60"
              : "bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))] text-primary",
        )}
        aria-hidden
      >
        {step.status === "done" ? <Check className="size-5" /> : <Icon className="size-5" />}
      </span>
      {/* On a phone the action goes under the text, which keeps the full width. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className={cn("font-medium", decided && "text-muted-foreground")}>
            <span className="sr-only">{index + 1}. </span>
            {t(`steps.${step.key}.title`)}
          </p>
          <p className="text-muted-foreground text-sm">{t(`steps.${step.key}.description`)}</p>
        </div>
        {decided ? (
          <div className="flex shrink-0 items-center gap-1">
            <Badge variant={step.status === "done" ? "success" : "tertiary"}>
              {t(`status.${step.status}`)}
            </Badge>
            <Button variant="ghost" size="icon-sm" aria-label={t("actions.open")} onClick={onOpen}>
              <ChevronRight />
            </Button>
          </div>
        ) : (
          <Button size="sm" className="shrink-0 self-start sm:self-center" onClick={onOpen}>
            {t("actions.start")}
          </Button>
        )}
      </div>
    </div>
  );
};
