"use client";

import { createElement, isValidElement, useId } from "react";
import type { ComponentType, ReactElement } from "react";

import { cn } from "@louez/utils";

import { getFieldError } from "@/hooks/form/form-context";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardIcon,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";

type RadioCardOption<TValue extends string> = {
  value: TValue;
  label: string;
  description?: string;
  icon?: ComponentType<{ className?: string }> | ReactElement;
  /** Greys this card out on its own; the others stay choosable. */
  disabled?: boolean;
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
  disabled?: boolean;
  /**
   * "end": the text leads and the radio ends the card, centred on its height,
   * the cards and each card's title and text a little closer together.
   * "start" (the default): the radio leads.
   */
  indicatorPosition?: "start" | "end";
};

/**
 * A choice between a few options drawn as cards (RadioCard, density `card`).
 * A disabled group or option is a whole dimmed card with a not-allowed
 * cursor, built into RadioCard.
 */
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
  disabled,
  indicatorPosition = "start",
}: FormRadioCardGroupProps<TValue>) {
  const labelId = useId();

  return (
    <Field invalid={errors.length > 0} className="grid content-start gap-m">
      {/* A group is named by its label's id: `for` cannot point at it. */}
      {label && (
        <FieldLabel id={labelId} htmlFor={undefined}>
          {label}
        </FieldLabel>
      )}
      <FieldControl
        render={
          <RadioCardGroup
            aria-labelledby={label ? labelId : labelledBy}
            value={value}
            onValueChange={(nextValue) => onChange(nextValue as TValue)}
            disabled={disabled}
            density="card"
            columns={columns}
            className={cn(indicatorPosition === "end" && "gap-m", className)}
          >
            {options.map((option) => (
              <RadioCard
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={cn(
                  indicatorPosition === "end" && "[&>[data-slot=radio-card-indicator]]:order-last",
                )}
              >
                <RadioCardContent className={cn(indicatorPosition === "end" && "gap-xxs")}>
                  <div className="flex items-center gap-m">
                    {option.icon && (
                      <RadioCardIcon className="[&_svg]:size-4">
                        {isValidElement(option.icon)
                          ? option.icon
                          : createElement(option.icon, { className: "size-4" })}
                      </RadioCardIcon>
                    )}
                    <RadioCardTitle>{option.label}</RadioCardTitle>
                  </div>
                  {option.description && (
                    <RadioCardDescription>{option.description}</RadioCardDescription>
                  )}
                </RadioCardContent>
              </RadioCard>
            ))}
          </RadioCardGroup>
        }
      />
      {helpText && <FieldDescription>{helpText}</FieldDescription>}
      <FieldError>{errors.length > 0 ? getFieldError(errors[0]) : null}</FieldError>
    </Field>
  );
}
