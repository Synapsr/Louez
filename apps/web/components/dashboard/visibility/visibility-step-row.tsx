"use client";

import { Check, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import type { VisibilityStep } from "@louez/api/contracts/visibility";
import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

/** Stretches the row's one button over the whole row: a click anywhere opens the step. */
const STRETCHED = "after:absolute after:inset-0 after:content-['']";

interface VisibilityStepRowProps {
  step: VisibilityStep;
  index: number;
  /** The first step still to do: its button is the filled one, the path reads in order. */
  isNext: boolean;
  onOpen: () => void;
}

/**
 * One step of the guide, a row of the framed list: its number (a check once
 * done), what it is and why, then « Commencer » or its status. The whole row
 * opens the step's tool.
 */
export const VisibilityStepRow = ({ step, index, isNext, onOpen }: VisibilityStepRowProps) => {
  const t = useTranslations("dashboard.visibility");
  const title = t(`steps.${step.key}.title`);
  const done = step.status === "done";
  const decided = step.status !== "todo";

  return (
    <li className="hover:bg-accent/50 relative flex items-center gap-l px-xl py-l transition-colors">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center self-start rounded-full text-body-s font-medium tabular-nums",
          done ? "bg-success text-success-foreground" : "text-muted-foreground edge-s",
        )}
      >
        {done ? <Check className="size-3.5" /> : index + 1}
      </span>
      <div className="min-w-0 flex-1 space-y-xxs">
        <p className={cn("text-body-m font-medium", decided && "text-muted-foreground")}>
          <span className="sr-only">{`${index + 1}. `}</span>
          {title}
        </p>
        <p className="text-muted-foreground text-body-m text-pretty">
          {t(`steps.${step.key}.description`)}
        </p>
      </div>
      {decided ? (
        <div className="flex shrink-0 items-center gap-xs">
          <Badge variant={done ? "success" : "tertiary"}>{t(`status.${step.status}`)}</Badge>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={`${t("actions.open")} : ${title}`}
                  className={STRETCHED}
                  onClick={onOpen}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <ChevronRight />
            </TooltipTrigger>
            <TooltipContent>{t("actions.open")}</TooltipContent>
          </Tooltip>
        </div>
      ) : (
        <Button
          className={cn("shrink-0", STRETCHED)}
          onClick={onOpen}
          size="sm"
          variant={isNext ? "default" : "outline"}
        >
          {t("actions.start")}
        </Button>
      )}
    </li>
  );
};
