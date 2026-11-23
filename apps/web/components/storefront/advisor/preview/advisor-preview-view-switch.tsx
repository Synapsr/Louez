"use client";

import { Radio, RadioGroup } from "@louez/ui";

export type AdvisorPreviewView = "chat" | "checkout";

interface AdvisorPreviewViewSwitchProps {
  value: AdvisorPreviewView;
  onChange: (view: AdvisorPreviewView) => void;
  label: string;
  options: ReadonlyArray<{ value: AdvisorPreviewView; label: string }>;
}

/**
 * Two segments, a radio group underneath (arrow keys, announced choice).
 * The segmented strip of the online-store panel, 44 px tall on phones.
 */
export const AdvisorPreviewViewSwitch = ({
  value,
  onChange,
  label,
  options,
}: AdvisorPreviewViewSwitchProps) => (
  <RadioGroup
    value={value}
    onValueChange={(next) => {
      const option = options.find((candidate) => candidate.value === next);
      if (option) onChange(option.value);
    }}
    aria-label={label}
    className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-lg bg-muted p-0.5"
  >
    {options.map((option) => (
      <label
        key={option.value}
        className="flex h-11 min-w-0 cursor-pointer items-center justify-center rounded-md px-2.5 text-center text-xs leading-tight font-medium text-muted-foreground transition-colors hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-data-checked:bg-background has-data-checked:text-foreground has-data-checked:shadow-xs sm:h-8"
      >
        <span className="sr-only">
          <Radio value={option.value} />
        </span>
        <span className="line-clamp-2">{option.label}</span>
      </label>
    ))}
  </RadioGroup>
);
