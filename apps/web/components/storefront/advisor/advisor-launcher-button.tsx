"use client";

import type { ComponentProps } from "react";

import { MessageCircleQuestionIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiAdvisorLauncherStyle } from "@louez/types";
import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

interface AdvisorLauncherButtonProps extends Omit<ComponentProps<typeof Button>, "children"> {
  launcherStyle: AiAdvisorLauncherStyle;
  /**
   * Phones only: the label shows next to the icon while true, the button
   * folds to a round bubble otherwise. From `sm` the label always shows.
   */
  expanded: boolean;
}

/**
 * The launcher itself: "Demander conseil" with its icon, or the icon alone.
 * Positioning is the caller's (fixed on the storefront, inside the frame of
 * the dashboard preview).
 */
export const AdvisorLauncherButton = ({
  launcherStyle,
  expanded,
  className,
  ...props
}: AdvisorLauncherButtonProps) => {
  const t = useTranslations("storefront.advisor");
  const withLabel = launcherStyle === "label";

  return (
    <Button
      type="button"
      aria-label={t("open")}
      className={cn(
        // `in-[.theme-lagon]` keeps the bubble round inside the dashboard preview.
        "h-14 min-w-14 gap-0 rounded-full px-0 text-sm font-semibold shadow-raised in-[.theme-lagon]:rounded-full",
        "transition-[opacity,scale,padding,gap] duration-200 motion-safe:hover:scale-105 motion-safe:active:scale-95",
        // Icon alone: always a circle, whatever size or radius the theme gives buttons.
        !withLabel && "size-14! rounded-full! p-0!",
        withLabel && "sm:h-12 sm:gap-2 sm:ps-4 sm:pe-5",
        withLabel && expanded && "gap-2 ps-4 pe-5",
        className,
      )}
      {...props}
    >
      <MessageCircleQuestionIcon className={cn("size-6", withLabel && "sm:size-5")} />
      {withLabel ? (
        <span
          aria-hidden
          className={cn(
            "grid transition-[grid-template-columns] duration-300 ease-out motion-reduce:transition-none sm:grid-cols-[1fr]",
            expanded ? "grid-cols-[1fr]" : "grid-cols-[0fr]",
          )}
        >
          <span className="overflow-hidden whitespace-nowrap">{t("open")}</span>
        </span>
      ) : null}
    </Button>
  );
};
