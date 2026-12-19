"use client";

import { X } from "lucide-react";

import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

/**
 * Closes an offer for good: a small square button in the card's top corner,
 * its corner concentric with the card's (16 − 8px), its label in a tooltip.
 */
export const HomeOfferDismiss = ({
  label,
  onDismiss,
  disabled = false,
}: {
  label: string;
  onDismiss: () => void;
  disabled?: boolean;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onDismiss}
          disabled={disabled}
          aria-label={label}
          className="text-muted-foreground corner-m in-[.theme-lagon]:corner-m"
        >
          <X />
        </Button>
      }
    />
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>
);
