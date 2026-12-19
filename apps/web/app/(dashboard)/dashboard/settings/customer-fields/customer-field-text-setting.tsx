"use client";

import { useState } from "react";

import { Input, Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

interface CustomerFieldTextSettingProps {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  maxLength: number;
  error?: string;
  /** Returns false when the value is refused: the saved one comes back. */
  onChange: (value: string) => boolean | void;
}

/**
 * A text setting of the Sheet, sent on blur or Enter (one save per edit).
 * Escape puts the edited text back as it was, without closing the Sheet;
 * with nothing to undo it leaves the key to the Sheet, which closes.
 */
export const CustomerFieldTextSetting = ({
  id,
  label,
  value,
  placeholder,
  maxLength,
  error,
  onChange,
}: CustomerFieldTextSettingProps) => {
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(value);
  // A new value from outside (the save answered, a revert) replaces the text.
  if (value !== saved) {
    setSaved(value);
    setText(value);
  }

  const commit = () => {
    if (text === value) return;
    if (onChange(text) === false) setText(value);
  };

  return (
    <div className="flex min-w-0 flex-col gap-m">
      <Label htmlFor={id} data-error={Boolean(error)}>
        {label}
      </Label>
      <Input
        id={id}
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
          if (event.key === "Escape" && text !== value) {
            event.stopPropagation();
            setText(value);
          }
        }}
      />
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
};
