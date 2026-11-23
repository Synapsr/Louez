"use client";

import type { AiAdvisorLauncherStyle } from "@louez/types";
import { cn } from "@louez/utils";

import { AdvisorLauncherButton } from "./advisor-launcher-button";
import { useAdvisorLauncherExpanded } from "./use-advisor-launcher-expanded";

interface AdvisorLauncherProps {
  isOpen: boolean;
  onClick: () => void;
  launcherStyle: AiAdvisorLauncherStyle;
}

/**
 * The one floating element of the storefront: bottom-right, above the home
 * indicator, lifted over a sticky action bar when a page has one.
 */
export const AdvisorLauncher = ({ isOpen, onClick, launcherStyle }: AdvisorLauncherProps) => {
  const expanded = useAdvisorLauncherExpanded(launcherStyle === "label");

  return (
    <AdvisorLauncherButton
      launcherStyle={launcherStyle}
      expanded={expanded}
      onClick={onClick}
      className={cn(
        "fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))] z-40",
        "[body:has([data-slot=sticky-action-bar])_&]:bottom-[calc(env(safe-area-inset-bottom,0px)+--spacing(24))] lg:[body:has([data-slot=sticky-action-bar])_&]:bottom-4",
        isOpen && "pointer-events-none scale-90 opacity-0",
      )}
    />
  );
};
