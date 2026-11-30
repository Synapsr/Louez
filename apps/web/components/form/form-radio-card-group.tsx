"use client";

import { createElement, isValidElement, useId } from "react";
import type { ComponentType, ReactElement } from "react";

import { getFieldError } from "@/hooks/form/form-context";
import { Label, Radio, RadioGroup } from "@louez/ui";
import { cn } from "@louez/utils";

type RadioCardOption<TValue extends string> = {
  value: TValue;
  label: string;
  description?: string;
  icon?: ComponentType<{ className?: string }> | ReactElement;
};

type FormRadioCardGroupProps<TValue extends string> = {
  value: TValue;
  onChange: (nextValue: TValue) => void;
  options: ReadonlyArray<RadioCardOption<TValue>>;
  label?: string;
  helpText?: string;
  errors?: unknown[];
  className?: string;
  columns?: 1 | 2 | 3;
  /** The id of a label shown elsewhere (a SettingsRow), when `label` is left out. */
  labelledBy?: string;
};

const COLUMN_CLASSES = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
} as const;

export function FormRadioCardGroup<TValue extends string>({
  value,
  onChange,
  options,
  label,
  helpText,
  errors = [],
  className,
  columns = 2,
  labelledBy,
}: FormRadioCardGroupProps<TValue>) {
  const labelId = useId();

  return (
    <div className="grid content-start gap-2">
      {label && <Label id={labelId}>{label}</Label>}
      <RadioGroup
        aria-labelledby={label ? labelId : labelledBy}
        value={value}
        onValueChange={(nextValue) => onChange(nextValue as TValue)}
        className={cn("grid gap-4", COLUMN_CLASSES[columns], className)}
      >
        {options.map((option) => (
          <Label
            key={option.value}
            className="flex items-start gap-2 rounded-lg border p-3 hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50"
          >
            {/* Named by its option's title (and described by its text): the wrapping
                label reaches Base UI's hidden input, not always the role="radio". */}
            <Radio
              value={option.value}
              aria-labelledby={`${labelId}-${option.value}`}
              aria-describedby={option.description ? `${labelId}-${option.value}-desc` : undefined}
            />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                {option.icon && (
                  <span className="text-muted-foreground shrink-0 [&_svg]:size-4">
                    {isValidElement(option.icon)
                      ? option.icon
                      : createElement(option.icon, { className: "size-4" })}
                  </span>
                )}
                <p id={`${labelId}-${option.value}`} className="text-sm font-semibold">
                  {option.label}
                </p>
              </div>
              {option.description && (
                <p
                  id={`${labelId}-${option.value}-desc`}
                  className="text-muted-foreground text-[13px] leading-snug"
                >
                  {option.description}
                </p>
              )}
            </div>
          </Label>
        ))}
      </RadioGroup>
      {helpText && <p className="text-muted-foreground text-sm">{helpText}</p>}
      {errors.length > 0 && <p className="text-destructive text-sm">{getFieldError(errors[0])}</p>}
    </div>
  );
}
