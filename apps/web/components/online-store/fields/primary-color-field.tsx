"use client";

import { useControlsDisabled } from "@louez/ui";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { CheckIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { DEFAULT_PRIMARY_COLOR, isHexColor, parseHexInput } from "../util.online-store-form";

const HEX_INPUT_ID = "primary-color-hex";
const HEX_ERROR_ID = `${HEX_INPUT_ID}-error`;

interface PrimaryColorFieldProps {
  value: string;
  onChange: (next: string) => void;
  /** The form's error for the colour, already translated. */
  error?: string;
}

const PRESET_COLORS = [
  { key: "blue", value: "#2563eb" },
  { key: "green", value: "#16a34a" },
  { key: "purple", value: "#9333ea" },
  { key: "red", value: "#dc2626" },
  { key: "orange", value: "#ea580c" },
  { key: "pink", value: "#db2777" },
  { key: "teal", value: "#0d9488" },
  { key: "indigo", value: "#4f46e5" },
] as const;

const toHexDigits = (color: string): string => color.replace("#", "").toUpperCase();

/**
 * The hex value on the label's line (with the native picker), eight presets
 * under it. A hex that is not a colour reaches the form as typed, so the
 * form refuses to save it and says why, instead of keeping the last colour.
 */
export const PrimaryColorField = ({ value, onChange, error }: PrimaryColorFieldProps) => {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings.appearanceSettings");
  const [hexInput, setHexInput] = useState(() => toHexDigits(value));
  const [lastValue, setLastValue] = useState(value);

  // The colour changed from outside (preset, picker, reset): mirror it.
  if (value !== lastValue) {
    setLastValue(value);
    if (parseHexInput(hexInput) !== value) setHexInput(toHexDigits(value));
  }

  const handleHexChange = (raw: string) => {
    const next = raw.toUpperCase();
    setHexInput(next);
    onChange(parseHexInput(next) ?? `#${next.replace(/^#/, "")}`);
  };

  return (
    <div className="flex flex-col gap-l">
      <div className="flex items-center justify-between gap-xl">
        <Label
          htmlFor={HEX_INPUT_ID}
          data-error={error ? true : undefined}
          className="font-regular"
        >
          {t("primaryColor")}
        </Label>
        <div
          className={cn(
            "flex h-8 w-28 shrink-0 items-center gap-s",
            "corner-m edge-s pr-m pl-xs",
            "bg-background",
            "has-aria-invalid:border-destructive/36",
          )}
        >
          <input
            disabled={controlsDisabled}
            type="color"
            value={isHexColor(value) ? value : DEFAULT_PRIMARY_COLOR}
            onChange={(event) => onChange(event.target.value)}
            aria-label={t("customColor")}
            className={cn(
              "size-6 shrink-0 overflow-hidden",
              "corner-s edge-none p-zero",
              "cursor-pointer bg-transparent",
              "[&::-webkit-color-swatch-wrapper]:p-zero [&::-webkit-color-swatch]:corner-s [&::-webkit-color-swatch]:edge-none [&::-moz-color-swatch]:corner-s [&::-moz-color-swatch]:edge-none",
            )}
          />
          <span aria-hidden className="text-muted-foreground text-body-s">
            #
          </span>
          <input
            disabled={controlsDisabled}
            id={HEX_INPUT_ID}
            type="text"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? HEX_ERROR_ID : undefined}
            value={hexInput}
            onChange={(event) => handleHexChange(event.target.value)}
            onPaste={(event) => {
              event.preventDefault();
              handleHexChange(event.clipboardData.getData("text"));
            }}
            placeholder="2563EB"
            maxLength={7}
            spellCheck={false}
            className="w-full min-w-0 bg-transparent font-data text-body-s uppercase outline-none"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-m">
        {PRESET_COLORS.map((color) => {
          const selected = value === color.value;
          return (
            <button
              disabled={controlsDisabled}
              key={color.value}
              type="button"
              onClick={() => onChange(color.value)}
              aria-label={t(`colors.${color.key}`)}
              aria-pressed={selected}
              className={cn(
                "flex size-7 items-center justify-center",
                "corner-full",
                "transition-transform",
                "hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                selected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
              )}
              style={{ backgroundColor: color.value }}
            >
              {selected ? <CheckIcon aria-hidden className="size-3.5 text-white" /> : null}
            </button>
          );
        })}
      </div>
      <FieldError id={HEX_ERROR_ID}>{error}</FieldError>
    </div>
  );
};
