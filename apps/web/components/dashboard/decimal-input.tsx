"use client";

import { useState } from "react";
import { useLocale } from "next-intl";

import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@louez/ui";

interface DecimalInputProps {
  id: string;
  value: number | null;
  onChange: (value: number | null) => void;
  onBlur?: () => void;
  invalid?: boolean;
  /** The unit after the figure: "EUR", "EUR/km", "mi". */
  suffix: string;
  /** Empty is "none" (null) instead of 0. */
  nullable?: boolean;
  /** Shown while empty; a dash by default when `nullable`. */
  placeholder?: string;
  demoTarget?: string;
}

/**
 * A figure with its unit, without the browser's up/down arrows: digits and
 * one decimal separator (a comma or a point), at most two decimals, kept as
 * typed until the field is left, then shown in the reader's own format.
 */
export const DecimalInput = ({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  suffix,
  nullable = false,
  placeholder = nullable ? "–" : undefined,
  demoTarget,
}: DecimalInputProps) => {
  const locale = useLocale();
  const [draft, setDraft] = useState<string | null>(null);
  const shown =
    value === null
      ? ""
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(
          value,
        );

  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        data-demo-target={demoTarget}
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
        placeholder={placeholder}
        value={draft ?? shown}
        onChange={(event) => {
          const typed = event.target.value.replace(/[^\d.,]/g, "");
          const draftValue = typed.match(/^\d{0,6}(?:[.,]\d{0,2})?/)?.[0] ?? "";
          setDraft(draftValue);
          const parsed = Number.parseFloat(draftValue.replace(",", "."));
          if (Number.isNaN(parsed)) onChange(nullable ? null : 0);
          else onChange(parsed);
        }}
        onBlur={() => {
          setDraft(null);
          onBlur?.();
        }}
        aria-invalid={invalid}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{suffix}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
};
