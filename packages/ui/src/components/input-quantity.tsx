"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { useEffect, useRef, useState } from "react";
import type * as React from "react";

import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";

import { cn } from "@louez/utils";

import { buttonVariants } from "./button";

interface InputQuantityProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  /** The highest quantity; `null` or left out for no cap. */
  max?: number | null;
  /**
   * Called with the typed figure when it goes over `max` (the value is
   * brought back to `max`), e.g. to say how many are left.
   */
  onOverMax?: (typed: number) => void;
  /** The most figures the input takes. */
  maxDigits?: number;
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
  /** The number input's id, for a label's `htmlFor`. */
  id?: string;
  /**
   * "split": one outlined control cut in three, − | number | + (the
   * storefront's look; `bare` drops the outline). "field": one field, the
   * buttons inside it, as tall as the other inputs of a form.
   */
  variant?: "split" | "field";
  /**
   * On a touch screen, grows the buttons (and the field) to a 44px target.
   * Defaults to true for "field", false for "split". No change with a mouse.
   */
  touch?: boolean;
}

function InputQuantity({
  value,
  onChange,
  min = 1,
  max,
  onOverMax,
  maxDigits = 4,
  editable = true,
  bare = false,
  disabled,
  ariaLabel,
  className,
  id,
  variant = "split",
  touch = variant === "field",
}: InputQuantityProps) {
  const controlsDisabled = useControlsDisabled();
  const isDisabled = controlsDisabled || disabled;
  const cap = max ?? undefined;

  // What the input shows while the user types; null shows `value`. An empty
  // draft is allowed while focused, leaving the field (or Enter) brings the
  // kept value back.
  const [draft, setDraft] = useState<string | null>(null);
  // The last figure typing handed to `onChange`: a `value` that differs came
  // from elsewhere (the buttons, the parent) and replaces the draft.
  const typedValueRef = useRef<number | null>(null);

  useEffect(() => {
    if (value !== typedValueRef.current) {
      setDraft(null);
    }
  }, [value]);

  const settle = () => {
    typedValueRef.current = null;
    setDraft(null);
  };

  // The input takes `id` from the root (which also points the buttons'
  // `aria-controls` at it).
  const inputProps = {
    readOnly: !editable,
    "aria-label": ariaLabel,
    "data-slot": "input-quantity-input",
    inputMode: "numeric" as const,
    value: draft ?? String(value),
    onChange(event: React.ChangeEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) {
      event.preventBaseUIHandler();
      if (!editable) {
        return;
      }
      const digits = event.currentTarget.value.replace(/\D/g, "").slice(0, maxDigits);
      if (digits === "") {
        setDraft("");
        return;
      }
      const typed = Number.parseInt(digits, 10);
      const overMax = cap !== undefined && typed > cap;
      const kept = overMax ? cap : Math.max(typed, min);
      // Over the cap, more figures cannot help: show the cap. Under the
      // floor, keep what is typed, the next figure may reach it.
      setDraft(overMax ? String(cap) : digits);
      typedValueRef.current = kept;
      if (kept !== value) {
        onChange(kept);
      }
      if (overMax) {
        onOverMax?.(typed);
      }
    },
    onPaste(event: React.ClipboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) {
      // The pasted text goes through `onChange` like typed figures.
      event.preventBaseUIHandler();
    },
    onBlur(event: React.FocusEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) {
      event.preventBaseUIHandler();
      settle();
    },
    // Enter settles a typed figure as leaving the field does.
    onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
      if (event.key === "Enter" && editable) {
        settle();
      }
    },
  };

  const root = (children: React.ReactNode) => (
    <NumberField.Root
      id={id}
      value={value}
      onValueChange={(next) => {
        if (next !== null) {
          settle();
          onChange(next);
        }
      }}
      min={min}
      max={cap}
      disabled={isDisabled}
      className={className}
      data-slot="input-quantity"
      data-variant={variant}
      data-touch={touch || undefined}
    >
      {children}
    </NumberField.Root>
  );

  if (variant === "field") {
    const stepperClassName = cn(
      buttonVariants({ variant: "ghost", size: "icon-sm" }),
      "text-muted-foreground hover:text-foreground size-7.5 corner-s",
      touch && "pointer-coarse:size-9.5",
    );

    return root(
      // The input's frame (border, radius, soft shadow, focus ring) around
      // the whole group: one field, its buttons inside.
      <NumberField.Group
        data-slot="input-quantity-group"
        className={cn(
          "inline-flex h-9 items-center gap-xs",
          "corner-m edge-s p-xxs",
          "border-input bg-background ring-ring/24 shadow-[0_1px_--theme(--color-black/4%)] in-[.theme-lagon]:shadow-none",
          "has-focus-visible:border-ring dark:bg-input/32 has-disabled:opacity-64 has-focus-visible:ring-[3px]",
          touch && "pointer-coarse:h-11",
        )}
      >
        <NumberField.Decrement
          render={
            <button
              type="button"
              data-slot="input-quantity-decrement"
              data-variant="ghost"
              className={stepperClassName}
              aria-label={`${ariaLabel} −1`}
            />
          }
        >
          <Minus data-slot="icon" className="size-3.5" />
        </NumberField.Decrement>
        <NumberField.Input
          {...inputProps}
          className={cn(
            "h-full w-10 min-w-0",
            "text-center text-body-l font-medium",
            "text-foreground bg-transparent outline-none",
            "sm:text-body-m",
          )}
        />
        <NumberField.Increment
          render={
            <button
              type="button"
              data-slot="input-quantity-increment"
              data-variant="ghost"
              className={stepperClassName}
              aria-label={`${ariaLabel} +1`}
            />
          }
        >
          <Plus data-slot="icon" className="size-3.5" />
        </NumberField.Increment>
      </NumberField.Group>,
    );
  }

  // "split" with a typable box: one outlined control cut in three, the
  // field's own shape (a pill in the back office) drawn once by the group,
  // hairlines between the parts. No part has corners of its own to poke out.
  if (editable && !bare) {
    const segmentClassName = cn(
      "inline-flex h-full w-9 shrink-0 cursor-pointer items-center justify-center outline-none",
      "text-foreground transition-colors hover:bg-muted active:bg-well-hover",
      "disabled:pointer-events-none disabled:text-muted-foreground/64",
      touch && "pointer-coarse:w-11",
    );

    return root(
      <NumberField.Group
        data-slot="input-quantity-group"
        className={cn(
          "inline-flex h-9 items-stretch overflow-hidden",
          "corner-m edge-s border-input bg-background in-[.theme-lagon]:corner-full",
          "ring-ring/24 shadow-[0_1px_--theme(--color-black/4%)] in-[.theme-lagon]:shadow-none",
          "has-focus-visible:border-ring has-focus-visible:ring-[3px] dark:bg-input/32 has-disabled:opacity-64",
          touch && "pointer-coarse:h-11",
        )}
      >
        <NumberField.Decrement
          render={
            <button
              type="button"
              data-slot="input-quantity-decrement"
              className={segmentClassName}
              aria-label={`${ariaLabel} −1`}
            />
          }
        >
          <Minus data-slot="icon" className="size-3.5" />
        </NumberField.Decrement>
        <NumberField.Input
          {...inputProps}
          className={cn(
            "h-full w-12 min-w-0 border-x border-input bg-transparent text-center",
            "text-body-l tabular-nums text-foreground outline-none sm:text-body-m",
          )}
        />
        <NumberField.Increment
          render={
            <button
              type="button"
              data-slot="input-quantity-increment"
              className={segmentClassName}
              aria-label={`${ariaLabel} +1`}
            />
          }
        >
          <Plus data-slot="icon" className="size-3.5" />
        </NumberField.Increment>
      </NumberField.Group>,
    );
  }

  // "split" bare or read-only: two round buttons, the number between them.
  const stepperClassName = cn(
    buttonVariants({ variant: "outline", size: "icon" }),
    "size-9",
    touch && "pointer-coarse:size-11",
  );

  return root(
    <NumberField.Group
      data-slot="input-quantity-group"
      className={cn("flex items-center h-9", touch && "pointer-coarse:h-11")}
    >
      <NumberField.Decrement
        render={
          <button
            type="button"
            data-slot="input-quantity-decrement"
            data-variant="outline"
            className={cn(stepperClassName, "corner-r-zero")}
            aria-label={`${ariaLabel} −1`}
          />
        }
      >
        <Minus data-slot="icon" className="size-3" />
      </NumberField.Decrement>
      <NumberField.Input
        {...inputProps}
        className={cn(
          "relative h-full w-8 edge-none bg-transparent text-center font-medium text-body-l tabular-nums outline-none sm:text-body-m",
          touch && "pointer-coarse:h-11",
          // Bare yet typable: the caret shows it, and a ring when focused.
          editable && "focus-visible:ring-ring corner-s focus-visible:z-10 focus-visible:ring-2",
        )}
      />
      <NumberField.Increment
        render={
          <button
            type="button"
            data-slot="input-quantity-increment"
            data-variant="outline"
            className={cn(stepperClassName, "corner-l-zero")}
            aria-label={`${ariaLabel} +1`}
          />
        }
      >
        <Plus data-slot="icon" className="size-3" />
      </NumberField.Increment>
    </NumberField.Group>,
  );
}

export { InputQuantity, type InputQuantityProps };
