"use client";

import type { ComponentType } from "react";

import { cn } from "@louez/utils";

interface ChatSuggestionChipProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  /** Without it the chip is an example only: shown greyed, never sent. */
  onClick?: () => void;
  /**
   * `row`: one line of a grouped list (the side panel's single column), the
   * frame drawn once around the group instead of around every chip.
   */
  variant?: "card" | "row";
}

/**
 * One tap-to-ask action in the chat's empty state, shared by the full page and
 * the modal so the copilot reads as one product across both surfaces. A flat
 * bordered row: the accent belongs to the answer, not to the invitation.
 */
export const ChatSuggestionChip = ({
  icon: Icon,
  label,
  onClick,
  variant = "card",
}: ChatSuggestionChipProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={cn(
      "flex items-start gap-l",
      "px-l py-l",
      "text-left text-body-m",
      "transition-colors duration-200",
      "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
      variant === "card" ? "corner-l edge-s" : "w-full focus-visible:ring-inset",
      onClick
        ? "hover:bg-muted/60"
        : cn(
            "text-muted-foreground cursor-default",
            variant === "card" ? "bg-muted opacity-70" : "opacity-80",
          ),
    )}
  >
    <Icon className="text-muted-foreground mt-xxs size-4 shrink-0" />
    <span>{label}</span>
  </button>
);
