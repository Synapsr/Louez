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
      "focus-visible:ring-ring flex items-start gap-2.5 px-3 py-2.5 text-left text-sm transition-colors duration-200 focus-visible:ring-2 focus-visible:outline-none",
      variant === "card" ? "rounded-xl border" : "w-full focus-visible:ring-inset",
      onClick
        ? "hover:bg-muted/60"
        : cn(
            "text-muted-foreground cursor-default",
            variant === "card" ? "bg-muted/30 opacity-70" : "opacity-80",
          ),
    )}
  >
    <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
    <span className="leading-snug">{label}</span>
  </button>
);
