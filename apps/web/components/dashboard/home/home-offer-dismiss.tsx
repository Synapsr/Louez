"use client";

import { X } from "lucide-react";

import { Button } from "@louez/ui";

/** Closes an offer for good: a small round button in the tile's corner. */
export const HomeOfferDismiss = ({
  label,
  onDismiss,
  disabled = false,
}: {
  label: string;
  onDismiss: () => void;
  disabled?: boolean;
}) => (
  <Button
    variant="ghost"
    size="icon-xs"
    onClick={onDismiss}
    disabled={disabled}
    aria-label={label}
    title={label}
    className="text-muted-foreground rounded-full"
  >
    <X />
  </Button>
);
