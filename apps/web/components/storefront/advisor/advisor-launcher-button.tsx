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
      // Icon alone: the floating action button, a 56px circle.
      size={withLabel ? undefined : "fab"}
      className={cn(
        "transition-[opacity,scale,padding,gap] duration-200 motion-safe:hover:scale-105 motion-safe:active:scale-95",
        // `in-[.theme-lagon]` keeps the bubble round inside the dashboard preview.
        withLabel && [
          "h-14 min-w-14 gap-zero",
          "corner-full px-zero",
          "text-body-m font-heavy",
          "shadow-raised",
          "in-[.theme-lagon]:corner-full",
          "sm:h-12 sm:gap-m sm:ps-xl sm:pe-xxl",
        ],
        withLabel && expanded && "gap-m ps-xl pe-xxl",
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
