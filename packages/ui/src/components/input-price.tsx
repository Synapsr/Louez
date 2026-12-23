"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@louez/utils";

import { Input } from "./input";

interface InputPriceProps {
  value: number;
  /**
   * Called with the parsed value when the user commits (blur or Enter).
   * Edits in progress stay local — the parent never sees intermediate values.
   */
  onValueCommitted: (value: number) => void;
  /** Unit hint rendered inside the field (e.g. "€", "€/day"); a longer one widens its room. */
  suffix: string;
  ariaLabel: string;
  placeholder?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Keeps an intentionally empty price visually empty instead of formatting it as zero. */
  displayEmpty?: boolean;
  /** Called when an empty value is committed. Without it, empty values still commit as zero. */
  onEmptyCommitted?: () => void;
  /** Called when the user cancels with Escape (the draft is discarded) */
  onCancel?: () => void;
  className?: string;
  /** Sizes the field's box in its row (e.g. `w-full`); `className` styles the input. */
  wrapperClassName?: string;
}

function InputPrice({
  value,
  onValueCommitted,
  suffix,
  ariaLabel,
  placeholder,
  "aria-invalid": ariaInvalid,
  disabled,
  autoFocus,
  displayEmpty = false,
  onEmptyCommitted,
  onCancel,
  className,
  wrapperClassName,
}: InputPriceProps) {
  const [localValue, setLocalValue] = useState(displayEmpty ? "" : value.toFixed(2));
  const inputRef = useRef<HTMLInputElement>(null);
  const suffixRef = useRef<HTMLSpanElement>(null);
  // The field's padding leaves room for a short suffix ("€", "%"); a longer
  // one ("€/semaine", "€/時間") moves the figure away so they never overlap.
  const [suffixWidth, setSuffixWidth] = useState(0);

  // Measured again whenever it resizes: a webfont loading late, a new suffix.
  useLayoutEffect(() => {
    const suffixElement = suffixRef.current;
    if (!suffixElement) return;
    const measure = () => setSuffixWidth(suffixElement.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(suffixElement);
    return () => observer.disconnect();
  }, [suffix]);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setLocalValue(displayEmpty ? "" : value.toFixed(2));
    }
  }, [displayEmpty, value]);

  function commit() {
    if (localValue.trim() === "" && onEmptyCommitted) {
      setLocalValue("");
      onEmptyCommitted();
      return;
    }

    const parsed = parseFloat(localValue.replace(",", "."));
    const final = Number.isNaN(parsed) ? 0 : parsed;
    setLocalValue(final.toFixed(2));
    onValueCommitted(final);
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className={cn("relative cursor-text w-fit", wrapperClassName)}
      // Focus the input when the padding or suffix area is clicked
      onMouseDown={(event) => {
        if (event.target !== inputRef.current) {
          event.preventDefault();
          inputRef.current?.focus();
        }
      }}
    >
      <Input
        ref={inputRef}
        inputMode="decimal"
        value={localValue}
        placeholder={placeholder}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "" || /^\d*[.,]?\d{0,2}$/.test(raw)) {
            setLocalValue(raw);
          }
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setLocalValue(displayEmpty ? "" : value.toFixed(2));
            onCancel?.();
            return;
          }

          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        autoFocus={autoFocus}
        style={
          suffixWidth > 0
            ? {
                paddingInlineEnd: `max(0px, calc(${suffixWidth}px + var(--spacing) * 3 + var(--space-xs) - var(--space-xxl) * 4 / 3))`,
              }
            : undefined
        }
        className={cn(
          "h-auto w-28 *:pe-zero *:min-w-0 pe-[calc(var(--space-xxl)*4/3)] text-end tabular-nums",
          className,
        )}
      />
      <span
        ref={suffixRef}
        className={cn(
          "absolute top-1/2 end-3",
          "text-body-s",
          "text-muted-foreground pointer-events-none -translate-y-1/2 select-none",
        )}
        aria-hidden="true"
      >
        {suffix}
      </span>
    </div>
  );
}

export { InputPrice, type InputPriceProps };
