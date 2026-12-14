"use client";

import { useState } from "react";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  useControlsDisabled,
} from "@louez/ui";

interface CustomerFieldOptionsInputProps {
  id: string;
  value: string[];
  placeholder: string;
  invalid: boolean;
  onChange: (options: string[]) => void;
}

/** Choices of a list field, typed one at a time and shown as removable chips. */
export const CustomerFieldOptionsInput = ({
  id,
  value,
  placeholder,
  invalid,
  onChange,
}: CustomerFieldOptionsInputProps) => {
  const tCommon = useTranslations("common");
  const [draft, setDraft] = useState("");
  // The chips' remove buttons are plain buttons: read-only settings must hide them too.
  const readOnly = useControlsDisabled();

  const commit = () => {
    const option = draft.trim();
    if (option && !value.includes(option)) onChange([...value, option]);
    setDraft("");
  };

  return (
    <div className="space-y-m">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-s">
          {value.map((option) => (
            <li key={option}>
              {/* A long choice wraps inside its chip instead of running off a phone screen. */}
              <Badge
                variant="secondary"
                className="h-auto max-w-full gap-xs pr-xs text-left whitespace-normal"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{option}</span>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`${tCommon("remove")} ${option}`}
                    className="hover:bg-background/60 focus-visible:ring-ring shrink-0 corner-m p-xxs outline-none focus-visible:ring-2"
                    onClick={() => onChange(value.filter((entry) => entry !== option))}
                  >
                    <X className="size-3" />
                  </button>
                )}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {/* Enter adds the choice; the button inside the field does the same for
          whoever does not think of it. */}
      <InputGroup>
        <InputGroupInput
          id={id}
          value={draft}
          placeholder={placeholder}
          aria-invalid={invalid}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              commit();
            }
          }}
        />
        {!readOnly && (
          <InputGroupAddon align="inline-end">
            <Button
              type="button"
              size="xs"
              variant="secondary"
              disabled={!draft.trim()}
              // Kept from blurring the field first: the click adds what is typed.
              onMouseDown={(event) => event.preventDefault()}
              onClick={commit}
            >
              <Plus aria-hidden />
              {tCommon("add")}
            </Button>
          </InputGroupAddon>
        )}
      </InputGroup>
    </div>
  );
};
