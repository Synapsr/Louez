"use client";

import type * as React from "react";

import { Check, Copy } from "lucide-react";

import { AnimatedIconSwap } from "@louez/ui/components/animated-icon-swap";
import { Button } from "@louez/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@louez/ui/components/input-group";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/ui/lib/utils";

type CopyFieldButtonProps = Omit<React.ComponentProps<typeof Button>, "children" | "aria-label"> & {
  copied: boolean;
  /** Accessible name of the button, the same in both states. */
  copyLabel: string;
  /** Announced politely once the copy succeeded. */
  copiedLabel?: string;
};

/**
 * The copy button CopyField and CodeBlock share: a ghost icon button whose
 * Copy icon turns into a green Check while `copied`, and a polite live region
 * that says so to screen readers.
 */
function CopyFieldButton({
  copied,
  copyLabel,
  copiedLabel,
  className,
  ...props
}: CopyFieldButtonProps) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={copyLabel}
        className={cn("shrink-0", className)}
        {...props}
      >
        <AnimatedIconSwap activeKey={copied ? "copied" : "copy"} className="size-4">
          {copied ? <Check className="text-success" /> : <Copy />}
        </AnimatedIconSwap>
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : null}
      </span>
    </>
  );
}

type CopyFieldProps = Omit<
  React.ComponentProps<typeof InputGroupInput>,
  "value" | "defaultValue" | "readOnly" | "className" | "onCopy" | "onFocus"
> & {
  /** The text shown in the field and copied by the button. */
  value: string;
  /** Accessible name of the copy button. */
  copyLabel: string;
  /** Announced to screen readers once the value is copied. */
  copiedLabel?: string;
  /** Called after the value reached the clipboard. */
  onCopy?: () => void;
  /** See `useCopyToClipboard`: the textarea + execCommand fallback. */
  legacyFallback?: boolean;
  className?: string;
  inputClassName?: string;
};

/**
 * A read-only value with a copy button at its end (an address, a key, a
 * link). The field is a plain InputGroup inside the `copy-field` slot, so the
 * back office's pill shape still comes from the `.theme-lagon
 * [data-slot="input-group"]` rule. `className` dresses the slot; extra props
 * (`id`, `aria-label`, `aria-describedby`…) go to the input.
 */
function CopyField({
  value,
  copyLabel,
  copiedLabel,
  onCopy,
  legacyFallback = false,
  className,
  inputClassName,
  ...inputProps
}: CopyFieldProps) {
  const { copy, copied } = useCopyToClipboard({
    legacyFallback,
    onCopy: onCopy ? () => onCopy() : undefined,
  });

  return (
    <div data-slot="copy-field" className={cn("flex w-full min-w-0", className)}>
      <InputGroup>
        <InputGroupInput
          {...inputProps}
          value={value}
          readOnly
          className={cn("font-data", inputClassName)}
          onFocus={(event) => event.currentTarget.select()}
        />
        {/* No vertical padding: the button is taller than the field's text and
            would otherwise grow the field. */}
        <InputGroupAddon align="inline-end" className="py-zero">
          <CopyFieldButton
            copied={copied}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            onClick={() => void copy(value)}
          />
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}

export { CopyField, CopyFieldButton, type CopyFieldButtonProps, type CopyFieldProps };
