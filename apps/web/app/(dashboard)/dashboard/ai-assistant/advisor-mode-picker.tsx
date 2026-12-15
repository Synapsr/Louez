"use client";

import { useTranslations } from "next-intl";

import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import type { AiAdvisorMode } from "@louez/types";
import { cn } from "@louez/utils";

const MODES = ["optional", "recommended", "required"] as const;
const MODE_KEY = {
  optional: "modeOptional",
  recommended: "modeRecommended",
  required: "modeRequired",
} as const;

/** A line of text in the sketch. */
const Line = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("h-1.5 corner-full bg-muted-foreground/25", className)} />
);

/**
 * The checkout step in a few strokes, with what the mode adds to it:
 * the advisor's bubble in a corner, a suggestion card above the button,
 * or the conversation standing between the customer and a locked button.
 */
const CheckoutSketch = ({ mode }: { mode: AiAdvisorMode }) => (
  <div
    aria-hidden
    className="relative flex h-24 w-full flex-col justify-end gap-s overflow-hidden corner-s bg-background p-m"
  >
    <Line className="w-1/2" />
    <Line className="w-1/3" />

    {mode === "recommended" && (
      <span className="mt-xs flex items-center gap-s corner-s border border-dashed border-primary/50 bg-primary/5 px-s py-xs">
        <span className="size-2 shrink-0 corner-full bg-primary/60" />
        <Line className="w-2/3 bg-primary/30" />
      </span>
    )}

    {mode === "required" && (
      <span className="mt-xs flex flex-col gap-xs corner-s border border-primary/40 bg-primary/5 p-s">
        <span className="flex items-center gap-xs">
          <span className="size-2 shrink-0 corner-full bg-primary/60" />
          <Line className="w-3/5 bg-primary/30" />
        </span>
        <Line className="ms-auto w-2/5 bg-muted-foreground/35" />
      </span>
    )}

    <span
      className={cn(
        "mt-xs h-3 w-full corner-s bg-primary",
        mode === "required" && "bg-muted-foreground/25",
      )}
    />

    {mode === "optional" && (
      <span className="absolute end-m top-m size-4 corner-full bg-primary shadow-card" />
    )}
  </div>
);

interface AdvisorModePickerProps {
  value: AiAdvisorMode;
  onChange: (mode: AiAdvisorMode) => void;
  labelledBy: string;
}

/**
 * How the advisor takes part in the booking, shown rather than told: each
 * choice draws the checkout as the customer will meet it, then says it in
 * one line.
 */
export const AdvisorModePicker = ({ value, onChange, labelledBy }: AdvisorModePickerProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor");

  return (
    <RadioCardGroup
      aria-labelledby={labelledBy}
      value={value}
      onValueChange={(next) => onChange(next as AiAdvisorMode)}
      density="card"
      columns={3}
      className="gap-m"
    >
      {MODES.map((mode) => (
        <RadioCard key={mode} value={mode} className="flex-wrap items-start gap-y-l bg-muted/40">
          <span className="order-first w-full">
            <CheckoutSketch mode={mode} />
          </span>
          <RadioCardContent>
            <RadioCardTitle>{t(MODE_KEY[mode])}</RadioCardTitle>
            <RadioCardDescription>{t(`${MODE_KEY[mode]}Description`)}</RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
      ))}
    </RadioCardGroup>
  );
};
