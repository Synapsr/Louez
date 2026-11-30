"use client";

import { Input, type InputProps, Label } from "@louez/ui";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

export function FormInput({
  label,
  labelHelper,
  description,
  suffix,
  className,
  ...props
}: {
  label?: string;
  /** Extra detail shown in a tooltip beside the label. */
  labelHelper?: string;
  description?: string;
  suffix?: React.ReactNode;
} & InputProps) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;
  const error = errors[0];
  // The hint and the error are read with the field, not only shown under it (audit AA 2026-11-30).
  const descriptionId = description ? `${field.name}-description` : undefined;
  const errorId = error ? `${field.name}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  const inputElement = (
    <Input
      id={field.name}
      name={field.name}
      value={field.state.value}
      onChange={(e) => field.handleChange(e.target.value)}
      onBlur={field.handleBlur}
      aria-invalid={errors.length > 0}
      aria-describedby={describedBy}
      {...props}
      className={suffix ? `pr-8 ${className ?? ""}`.trim() : className}
    />
  );

  return (
    <div className="flex flex-col gap-2 min-w-0">
      {label && (
        <Label htmlFor={field.name} helper={labelHelper} data-error={errors.length > 0}>
          {label}
        </Label>
      )}
      {suffix ? (
        <div className="relative">
          {inputElement}
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center">
            {suffix}
          </span>
        </div>
      ) : (
        inputElement
      )}
      {description && (
        <p id={descriptionId} className="text-muted-foreground text-sm">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-destructive text-sm">
          {getFieldError(error)}
        </p>
      )}
    </div>
  );
}
