"use client";

import { useState } from "react";

import { ChevronsUpDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  ColorArea,
  ColorField,
  ColorPicker,
  type ColorSpace,
  ColorSlider,
  ColorThumb,
  I18nProvider,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  SliderOutput,
  SliderTrack,
  getColorChannels,
  parseColor,
} from "react-aria-components";

import { cn } from "@louez/utils";

/** "0af", "#00aaff" or "00AAFF" → "#00AAFF"; anything else → null. */
export const parseHexColor = (raw: string): string | null => {
  const value = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return `#${value
      .split("")
      .map((c) => c + c)
      .join("")
      .toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) return `#${value.toUpperCase()}`;
  return null;
};

const FALLBACK_COLOR = "#3B82F6";

/** HEX first: one field to type or paste a code; the others show three channels. */
type ColorFormat = "hex" | ColorSpace;

const COLOR_FORMATS: { id: ColorFormat; label: string }[] = [
  { id: "hex", label: "HEX" },
  { id: "rgb", label: "RGB" },
  { id: "hsl", label: "HSL" },
  { id: "hsb", label: "HSB" },
];

/** A round thumb with a white ring, as React Aria's own ColorPicker draws it. */
const thumbClassName = cn(
  "size-5 corner-full edge-m border-white shadow-raised ring-1 ring-black/30",
  "transition-[width,height] duration-100 data-dragging:size-6 data-focus-visible:size-6",
);

/** A one-line field in the back office's shape: a pill with a hairline. */
const fieldClassName = cn(
  "h-8 w-full min-w-0 corner-full edge-s border-input bg-background px-m",
  "font-data text-body-s tabular-nums outline-none",
  "data-focused:border-ring data-focused:ring-3 data-focused:ring-ring/24 data-invalid:border-destructive/64",
);

interface ColorAreaPickerProps {
  /** A full `#RRGGBB` code. */
  value: string;
  /** Called with an uppercase `#RRGGBB` code. */
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Any colour, picked by eye or typed, built on React Aria's ColorPicker (its
 * « channel fields » example): the saturation and brightness area, the hue
 * slider, then the code in the format picked beside it: HEX by default (one
 * field to type or paste a code), or the three channels of RGB, HSL or HSB. React Aria names and localises every
 * control. Shared by the variant colours and the store colour.
 */
export const ColorAreaPicker = ({
  value,
  onChange,
  disabled = false,
  className,
}: ColorAreaPickerProps) => {
  const locale = useLocale();
  const tCommon = useTranslations("common");
  const [format, setFormat] = useState<ColorFormat>("hex");
  // The colour-space list opens inside this picker, not at the document's end:
  // a host popover (ours, Base UI) would read a click in it as a click outside.
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const color = parseColor(parseHexColor(value) ?? FALLBACK_COLOR);

  return (
    <I18nProvider locale={locale}>
      <ColorPicker value={color} onChange={(next) => onChange(next.toString("hex").toUpperCase())}>
        <div className={cn("relative space-y-l", className)}>
          {/* Where the list opens: out of the flow, so opening it never grows the picker. */}
          <div ref={setPortal} className="absolute inset-x-0 top-0 mt-0!" />
          <ColorArea
            colorSpace="hsb"
            xChannel="saturation"
            yChannel="brightness"
            isDisabled={disabled}
            className="h-40 w-full shrink-0 corner-s shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] data-disabled:opacity-50"
          >
            <ColorThumb className={thumbClassName} />
          </ColorArea>

          <ColorSlider colorSpace="hsb" channel="hue" isDisabled={disabled} className="space-y-s">
            <div className="flex items-center justify-between gap-l">
              <Label className="text-body-s font-medium" />
              <SliderOutput className="text-muted-foreground font-data text-body-s">
                {Math.round(color.toFormat("hsb").getChannelValue("hue"))}°
              </SliderOutput>
            </div>
            <SliderTrack className="h-6 w-full corner-s shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]">
              <ColorThumb className={cn(thumbClassName, "top-1/2")} />
            </SliderTrack>
          </ColorSlider>

          <div className="flex gap-s">
            <Select
              aria-label={tCommon("colorFormat")}
              selectedKey={format}
              onSelectionChange={(key) => setFormat(key as ColorFormat)}
              isDisabled={disabled}
              className="shrink-0"
            >
              <Button
                className={cn(
                  fieldClassName,
                  "flex w-22 cursor-pointer items-center justify-between gap-xs font-medium",
                  "data-hovered:bg-accent data-focus-visible:border-ring data-focus-visible:ring-3 data-focus-visible:ring-ring/24",
                )}
              >
                <SelectValue />
                <ChevronsUpDown aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
              </Button>
              <Popover
                UNSTABLE_portalContainer={portal ?? undefined}
                // Above the field: below it, the host popover's edge would cut the list.
                placement="top start"
                offset={4}
                className="bg-card shadow-raised z-10 min-w-(--trigger-width) corner-l p-xs outline-none"
              >
                <ListBox items={COLOR_FORMATS} className="outline-none">
                  {(item) => (
                    <ListBoxItem
                      id={item.id}
                      className={cn(
                        "flex cursor-pointer items-center corner-s px-m py-xs text-body-s outline-none",
                        "data-focused:bg-accent data-selected:font-heavy",
                      )}
                    >
                      {item.label}
                    </ListBoxItem>
                  )}
                </ListBox>
              </Popover>
            </Select>

            {format === "hex" ? (
              // The hex code: type it or paste it.
              <ColorField aria-label="HEX" isDisabled={disabled} className="min-w-0 flex-1">
                <Input className={cn(fieldClassName, "uppercase")} />
              </ColorField>
            ) : (
              <div className="grid min-w-0 flex-1 grid-cols-3 gap-s">
                {getColorChannels(format).map((channel) => (
                  <ColorField
                    key={`${format}-${channel}`}
                    colorSpace={format}
                    channel={channel}
                    isDisabled={disabled}
                    className="min-w-0"
                  >
                    <Input className={cn(fieldClassName, "px-xs text-center")} />
                  </ColorField>
                ))}
              </div>
            )}
          </div>
        </div>
      </ColorPicker>
    </I18nProvider>
  );
};
