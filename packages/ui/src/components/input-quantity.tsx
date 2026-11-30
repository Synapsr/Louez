"use client";

import type * as React from "react";

import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";

import { cn } from "@louez/utils";

import { Button } from "./button";

interface InputQuantityProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Editable number input between the buttons; a read-only value otherwise */
  editable?: boolean;
  /**
   * "split" only: the number sits bare between the buttons, without a box of
   * its own (as a read-only value does), and can still be typed.
   */
  bare?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  /**
   * "split": three outlined boxes (the storefront's look). "field": one field,
   * the buttons inside it, as tall as the other inputs of a form.
   */
  variant?: "split" | "field";
}

function InputQuantity({
  value,
  onChange,
  min = 1,
  max,
  editable = true,
  bare = false,
  disabled,
  ariaLabel,
  className,
  variant = "split",
}: InputQuantityProps) {
  // Enter settles a typed figure as leaving the field does: an empty field
  // gets its value back, one out of range is brought within min…max.
  const settleOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || !editable) {
      return;
    }
    const input = event.currentTarget;
    input.blur();
    input.focus();
  };

  if (variant === "field") {
    return (
      <NumberField.Root
        value={value}
        onValueChange={(next) => {
          if (next !== null) {
            onChange(next);
          }
        }}
        min={min}
        max={max}
        disabled={disabled}
        className={className}
      >
        {/* The input's frame (border, radius, soft shadow, focus ring) around
            the whole group: one field, its buttons inside. */}
        <NumberField.Group className="border-input bg-background ring-ring/24 has-focus-visible:border-ring dark:bg-input/32 has-disabled:opacity-64 inline-flex h-9 items-center gap-1 rounded-lg border p-0.5 shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:ring-[3px] max-sm:h-11">
          <NumberField.Decrement
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground size-7.5 rounded-md max-sm:size-9.5"
                aria-label={`${ariaLabel} −1`}
              />
            }
          >
            <Minus data-slot="icon" className="size-3.5" />
          </NumberField.Decrement>
          <NumberField.Input
            readOnly={!editable}
            aria-label={ariaLabel}
            className="text-foreground h-full w-10 min-w-0 bg-transparent text-center text-base font-medium outline-none sm:text-sm"
          />
          <NumberField.Increment
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground size-7.5 rounded-md max-sm:size-9.5"
                aria-label={`${ariaLabel} +1`}
              />
            }
          >
            <Plus data-slot="icon" className="size-3.5" />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
    );
  }

  return (
    <NumberField.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null) {
          onChange(next);
        }
      }}
      min={min}
      max={max}
      disabled={disabled}
      className={className}
    >
      <NumberField.Group className="flex items-center h-9">
        <NumberField.Decrement
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 rounded-r-none"
              aria-label={`${ariaLabel} −1`}
            />
          }
        >
          <Minus data-slot="icon" className="size-3" />
        </NumberField.Decrement>
        <NumberField.Input
          readOnly={!editable}
          aria-label={ariaLabel}
          onKeyDown={settleOnEnter}
          className={cn(
            "relative h-full text-center text-base tabular-nums outline-none sm:text-sm",
            !editable || bare
              ? "w-8 border-0 bg-transparent font-medium"
              : "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/24 -mx-px w-14 border focus-visible:z-10 focus-visible:ring-[3px]",
            // Bare yet typable: the caret shows it, and a ring when focused.
            editable && bare && "focus-visible:ring-ring rounded-md focus-visible:z-10 focus-visible:ring-2",
          )}
        />
        <NumberField.Increment
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 rounded-l-none"
              aria-label={`${ariaLabel} +1`}
            />
          }
        >
          <Plus data-slot="icon" className="size-3" />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}

export { InputQuantity, type InputQuantityProps };
