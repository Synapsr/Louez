"use client";

import { useState } from "react";

import { cn } from "@louez/utils";

interface ReservationQuantityInputProps {
  value: number;
  /** The most the line can hold; null when nothing caps it. */
  max: number | null;
  /** A typed quantity, already brought within 1…max. */
  onChange: (quantity: number) => void;
  /** The typed figure went over the most the line can hold. */
  onOverMax?: () => void;
  ariaLabel: string;
  className?: string;
}

/**
 * A line's quantity between its − and +: the figure can be typed, 20 chairs
 * without 19 clicks. Each figure counts as it is typed, within 1…max; leaving
 * the field (or Enter) shows the quantity kept, never an empty field or a 0.
 */
export const ReservationQuantityInput = ({
  value,
  max,
  onChange,
  onOverMax,
  ariaLabel,
  className,
}: ReservationQuantityInputProps) => {
  // What is being typed; null shows the line's quantity.
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={ariaLabel}
      value={draft ?? String(value)}
      onChange={(event) => {
        const digits = event.currentTarget.value.replace(/\D/g, "").slice(0, 4);
        setDraft(digits);
        if (digits === "") {
          return;
        }
        const typed = Number(digits);
        const next = Math.max(1, max === null ? typed : Math.min(typed, Math.max(1, max)));
        if (next !== value) {
          onChange(next);
        }
        if (max !== null && typed > max) {
          onOverMax?.();
        }
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        // Enter settles the figure; it never sends the whole form.
        if (event.key === "Enter") {
          event.preventDefault();
          setDraft(null);
        }
      }}
      className={cn(
        // Bare between − and +, as the figure was; its ring above the buttons when focused.
        "relative h-8 w-10 rounded-md bg-transparent text-center text-base font-medium tabular-nums outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring sm:w-8 sm:text-sm",
        className,
      )}
    />
  );
};
