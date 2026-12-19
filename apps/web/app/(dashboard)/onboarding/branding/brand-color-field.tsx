"use client";

import { useState } from "react";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { Popover, PopoverContent, PopoverTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { ColorAreaPicker, parseHexColor } from "@/components/shared/color-area-picker";

import { ONBOARDING_DEFAULT_COLOR } from "../_lib/brand-colors";

/** The sober default first, then seven colours. */
const PRESET_COLORS = [
  ONBOARDING_DEFAULT_COLOR,
  "#2563EB",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
] as const;

interface BrandColorFieldProps {
  value: string;
  onChange: (color: string) => void;
  onBlur: () => void;
}

/**
 * The store colour: eight presets, then a hex field to type a code quickly
 * and a picker (saturation area and hue) for any other colour. The hex field keeps its own draft so a
 * half-typed code never reaches the form; it applies as soon as it is valid.
 */
export const BrandColorField = ({ value, onChange, onBlur }: BrandColorFieldProps) => {
  const t = useTranslations("onboarding.branding");
  // The code being typed; null while it simply mirrors the field.
  const [draft, setDraft] = useState<string | null>(null);
  const shownCode = draft ?? value.replace("#", "").toUpperCase();
  const isInvalid = draft !== null && draft.length > 0 && parseHexColor(draft) === null;
  const isCustom = !PRESET_COLORS.some((preset) => preset.toLowerCase() === value.toLowerCase());

  const handleCodeChange = (raw: string) => {
    const code = raw
      .replace(/[^0-9a-fA-F]/g, "")
      .slice(0, 6)
      .toUpperCase();
    setDraft(code);
    const color = parseHexColor(code);
    if (color) onChange(color);
  };

  return (
    <div className="space-y-l">
      <div className="grid grid-cols-8 gap-m">
        {PRESET_COLORS.map((color) => {
          const isSelected = value.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              aria-label={color}
              aria-pressed={isSelected}
              onClick={() => {
                setDraft(null);
                onChange(color);
              }}
              className={cn(
                "flex aspect-square max-w-11 items-center justify-center",
                "corner-l",
                "ease-lagon shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition-[translate,box-shadow] duration-200",
                "hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background",
                isSelected && "outline-(length:--border-m) outline-offset-2 outline-solid",
              )}
              style={{ backgroundColor: color, outlineColor: color }}
            >
              <Check
                strokeWidth={3}
                className={cn(
                  "ease-lagon size-4 text-white transition-[opacity,scale] duration-200",
                  isSelected ? "scale-100 opacity-100" : "scale-60 opacity-0",
                )}
              />
            </button>
          );
        })}
      </div>

      <div
        className={cn(
          "flex h-11 items-center gap-xs",
          "corner-m px-s",
          "bg-card shadow-[inset_0_0_0_1px_var(--color-input)] transition-shadow",
          "focus-within:shadow-[inset_0_0_0_1.5px_var(--color-ring),0_0_0_3px_color-mix(in_oklch,var(--color-ring)_18%,transparent)]",
          isInvalid && "shadow-[inset_0_0_0_1.5px_var(--color-destructive)]",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-8 shrink-0",
            "corner-s",
            "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] transition-colors duration-300",
          )}
          style={{ backgroundColor: value }}
        />
        <span className="text-muted-foreground ms-m font-data text-body-m">#</span>
        <input
          value={shownCode}
          onChange={(event) => handleCodeChange(event.target.value)}
          onBlur={() => {
            setDraft(null);
            onBlur();
          }}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-label={t("hexLabel")}
          aria-invalid={isInvalid}
          className={cn(
            "min-w-0 flex-1",
            // 16px on a phone: below it iOS zooms the page on focus.
            "font-data text-body-l tracking-xl uppercase sm:text-body-m",
            "bg-transparent outline-none",
          )}
        />
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-m",
                  "corner-s px-l",
                  "text-body-s font-heavy",
                  "bg-muted hover:bg-well-hover cursor-pointer transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isCustom && "shadow-[inset_0_0_0_1.5px_var(--color-foreground)]",
                )}
              />
            }
          >
            <span
              aria-hidden
              className="size-3.5 corner-full bg-[conic-gradient(#ef4444,#f59e0b,#84cc16,#10b981,#06b6d4,#2563eb,#8b5cf6,#ec4899,#ef4444)]"
            />
            {t("customColor")}
          </PopoverTrigger>
          <PopoverContent side="bottom" align="end" sideOffset={8} className="w-72 *:p-l!">
            <ColorAreaPicker
              value={value}
              onChange={(color) => {
                setDraft(null);
                onChange(color);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
};
