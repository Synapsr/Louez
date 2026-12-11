'use client';

import { useEffect, useRef, useState } from 'react';

import { cn } from '@louez/utils';

import { InputGroup, InputGroupInput } from './input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';

interface DurationUnitOption<TUnit extends string = string> {
  value: TUnit;
  label: string;
}

interface InputDurationProps<TUnit extends string = string> {
  value: number;
  /**
   * Called with the parsed amount when the user commits (blur or Enter).
   * Edits in progress stay local — the parent never sees intermediate values —
   * unless `commitOn` is "change".
   */
  onValueCommitted: (value: number) => void;
  /**
   * "blur": the amount is committed on blur or Enter. "change": every
   * keystroke that leaves a valid figure commits it at once (empty → 0), the
   * draft staying as typed; blur and Enter still tidy it.
   */
  commitOn?: 'blur' | 'change';
  unit: TUnit;
  onUnitChange: (unit: TUnit) => void;
  units: DurationUnitOption<TUnit>[];
  ariaLabel: string;
  unitAriaLabel?: string;
  'aria-invalid'?: boolean;
  disabled?: boolean;
  /** Called when the user cancels with Escape (the draft is discarded) */
  onCancel?: () => void;
  className?: string;
  /** The amount input's id, for a label's `htmlFor`. */
  id?: string;
}

/** An amount of 0 renders as an empty field */
function formatAmount(value: number) {
  return value === 0 ? '' : String(value);
}

/** An empty field is an amount of 0 */
function parseAmount(raw: string) {
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function InputDuration<TUnit extends string = string>({
  value,
  onValueCommitted,
  unit,
  onUnitChange,
  units,
  ariaLabel,
  unitAriaLabel,
  'aria-invalid': ariaInvalid,
  disabled,
  onCancel,
  className,
  id,
  commitOn = 'blur',
}: InputDurationProps<TUnit>) {
  const [localValue, setLocalValue] = useState(formatAmount(value));
  // True once the user has typed since the last commit. Only a real edit may be
  // committed: a list that re-sorts on commit can hand this field another row's
  // value, and blurring must not write the old text back over it.
  const isEditingRef = useRef(false);
  // With commitOn "change": the amount last handed to `onValueCommitted`, so
  // blur does not commit it a second time.
  const lastCommittedRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isEditingRef.current) {
      setLocalValue(formatAmount(value));
    }
  }, [value]);

  const selectedUnit = units.find((option) => option.value === unit);

  function commit() {
    if (!isEditingRef.current) {
      setLocalValue(formatAmount(value));
      return;
    }
    isEditingRef.current = false;
    const final = parseAmount(localValue);
    setLocalValue(formatAmount(final));
    if (commitOn === 'change' && lastCommittedRef.current === final) {
      lastCommittedRef.current = null;
      return;
    }
    lastCommittedRef.current = null;
    onValueCommitted(final);
  }

  return (
    <InputGroup className={cn('w-40', className)}>
      <InputGroupInput
        id={id}
        inputMode="numeric"
        value={localValue}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === '' || /^\d+$/.test(raw)) {
            isEditingRef.current = true;
            setLocalValue(raw);
            if (commitOn === 'change') {
              const amount = parseAmount(raw);
              lastCommittedRef.current = amount;
              onValueCommitted(amount);
            }
          }
        }}
        // Typing replaces the amount instead of appending to it
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            isEditingRef.current = false;
            lastCommittedRef.current = null;
            setLocalValue(formatAmount(value));
            onCancel?.();
            return;
          }

          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        // Long unit labels ("semaines") must never squeeze the amount out of view
        className="min-w-12 tabular-nums"
      />
      <Select
        value={unit}
        onValueChange={(next) => {
          if (next !== null) {
            onUnitChange(next as TUnit);
          }
        }}
        disabled={disabled}
      >
        <SelectTrigger
          data-slot="input-group-control"
          aria-label={unitAriaLabel}
          className="bg-muted/50 text-muted-foreground min-h-0 w-auto min-w-0 shrink gap-s self-stretch corner-zero rounded-r-[calc(var(--radius-lg)-1px)] edge-none edge-l-s px-l text-body-m before:hidden focus-visible:ring-0 sm:text-body-m [&_svg]:me-zero [&_svg]:size-3.5"
        >
          <SelectValue>{selectedUnit?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {units.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              label={option.label}
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </InputGroup>
  );
}

export { InputDuration, type InputDurationProps, type DurationUnitOption };
