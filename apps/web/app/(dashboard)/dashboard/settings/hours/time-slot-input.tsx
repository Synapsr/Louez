"use client";

import { useEffect, useState } from "react";

import {
  Autocomplete,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@louez/ui";
import { cn } from "@louez/utils";

/**
 * A time read the way people type it: "8", "830", "8h30", "8:30", "18h".
 * Returns "HH:mm", or null when it is not a time of day.
 */
export const parseTypedTime = (raw: string): string | null => {
  const value = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!value) return null;

  let hours: number;
  let minutes: number;
  if (/^\d{3,4}$/.test(value)) {
    hours = Number(value.slice(0, -2));
    minutes = Number(value.slice(-2));
  } else {
    const match = value.match(/^(\d{1,2})(?:[:h.](\d{1,2})?)?$/);
    if (!match) return null;
    hours = Number(match[1]);
    minutes = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  }

  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
};

// "8h3" finds 08:30 and 18:30: the slots are matched on their digits, so any
// separator (or none) works.
const digitsOf = (value: string) => value.replace(/\D/g, "");
const matchesSlot = (slot: string, query: string) => {
  const typed = digitsOf(query);
  if (!typed) return true;
  const slotDigits = digitsOf(slot);
  return slotDigits.includes(typed) || slotDigits.replace(/^0/, "").startsWith(typed);
};

type TimeSlotInputProps = {
  value: string;
  onChange: (value: string) => void;
  /** The suggested times, every 30 minutes. Any other time can still be typed. */
  slots: string[];
  "aria-label": string;
  className?: string;
};

/**
 * A time field one can type in or pick from: the half-hours are suggested and
 * filtered as one types, and any other time ("08:45") is kept on Enter or on
 * leaving the field. Something that is not a time goes back to the last value.
 */
export const TimeSlotInput = ({
  value,
  onChange,
  slots,
  "aria-label": ariaLabel,
  className,
}: TimeSlotInputProps) => {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  // While a suggestion is highlighted, Enter picks it (Base UI); otherwise
  // Enter keeps what was typed.
  const [highlighted, setHighlighted] = useState<string | undefined>();

  // A reset or a change made elsewhere shows up, unless the field is being typed in.
  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = parseTypedTime(raw);
    if (parsed) {
      setDraft(parsed);
      if (parsed !== value) onChange(parsed);
    } else {
      setDraft(value);
    }
  };

  return (
    // The caller sizes this box; the field fills it.
    <div className={cn("min-w-0", className)}>
      <Autocomplete
        items={slots}
        value={draft}
        autoHighlight
        openOnInputClick
        filter={matchesSlot}
        onItemHighlighted={(slot) => setHighlighted(slot)}
        onValueChange={(next, details) => {
          setDraft(next);
          if (details.reason === "item-press") commit(next);
        }}
      >
        <AutocompleteInput
          aria-label={ariaLabel}
          inputMode="numeric"
          autoComplete="off"
          className="w-full tabular-nums"
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            commit(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            // Never submits the settings form from a time field.
            event.preventDefault();
            if (!highlighted) commit(event.currentTarget.value);
          }}
        />
        <AutocompletePopup>
          <AutocompleteList>
            {(slot: string) => (
              <AutocompleteItem key={slot} value={slot} className="tabular-nums">
                {slot}
              </AutocompleteItem>
            )}
          </AutocompleteList>
        </AutocompletePopup>
      </Autocomplete>
    </div>
  );
};
