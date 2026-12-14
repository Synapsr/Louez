"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import * as React from "react";

import { cn } from "@louez/utils";

function Slider({
  className,
  children,
  defaultValue,
  value,
  min = 0,
  max = 100,
  getAriaLabel,
  getAriaValueText,
  ...props
}: SliderPrimitive.Root.Props &
  Pick<SliderPrimitive.Thumb.Props, "getAriaLabel" | "getAriaValueText">) {
  const controlsDisabled = useControlsDisabled();
  const _values = React.useMemo(() => {
    if (value !== undefined) {
      return Array.isArray(value) ? value : [value];
    }
    if (defaultValue !== undefined) {
      return Array.isArray(defaultValue) ? defaultValue : [defaultValue];
    }
    return [min];
  }, [value, defaultValue, min]);

  return (
    <SliderPrimitive.Root
      className={cn("data-[orientation=horizontal]:w-full", className)}
      defaultValue={defaultValue}
      max={max}
      min={min}
      thumbAlignment="edge"
      value={value}
      {...props}
      disabled={controlsDisabled || props.disabled}
    >
      {children}
      <SliderPrimitive.Control
        className="flex touch-none select-none data-disabled:pointer-events-none data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=horizontal]:w-full data-[orientation=horizontal]:min-w-44 data-[orientation=vertical]:flex-col data-disabled:opacity-64"
        data-slot="slider-control"
      >
        <SliderPrimitive.Track
          className={cn(
            "relative grow",
            "select-none",
            "before:absolute before:corner-full before:bg-input",
            "data-[orientation=horizontal]:h-1",
            "data-[orientation=vertical]:h-full",
            "data-[orientation=horizontal]:w-full",
            "data-[orientation=vertical]:w-1",
            "data-[orientation=horizontal]:before:inset-x-0.5",
            "data-[orientation=vertical]:before:inset-x-0",
            "data-[orientation=horizontal]:before:inset-y-0",
            "data-[orientation=vertical]:before:inset-y-0.5",
          )}
          data-slot="slider-track"
        >
          <SliderPrimitive.Indicator
            className="select-none corner-full bg-primary data-[orientation=horizontal]:ms-xxs data-[orientation=vertical]:mb-xxs"
            data-slot="slider-indicator"
          />
          {Array.from({ length: _values.length }, (_, index) => (
            <SliderPrimitive.Thumb
              className="block size-5 shrink-0 select-none corner-full edge-s border-input bg-white not-dark:bg-clip-padding shadow-none outline-none transition-[box-shadow,scale] before:absolute before:inset-0 before:corner-full before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/24 data-dragging:scale-120 sm:size-4 dark:border-background dark:has-focus-visible:ring-ring/48 [:has(*:focus-visible),[data-dragging]]:shadow-none in-[.theme-lagon]:edge-none in-[.theme-lagon]:shadow-hairline in-[.theme-lagon]:before:hidden in-[.theme-lagon]:has-focus-visible:ring-2 in-[.theme-lagon]:has-focus-visible:ring-ring"
              data-slot="slider-thumb"
              getAriaLabel={getAriaLabel}
              getAriaValueText={getAriaValueText}
              index={index}
              key={String(index)}
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

function SliderValue({ className, ...props }: SliderPrimitive.Value.Props) {
  return (
    <SliderPrimitive.Value
      className={cn("flex justify-end text-body-m", className)}
      data-slot="slider-value"
      {...props}
    />
  );
}

export { Slider, SliderValue };
